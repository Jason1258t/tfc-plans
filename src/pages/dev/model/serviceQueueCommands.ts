import type { ServiceTask } from './ocw';

export type QueueAction = 'enqueue' | 'withdraw' | 'requeue' | 'reorder';
const actions: QueueAction[] = ['enqueue', 'withdraw', 'requeue', 'reorder'];
export interface QueueCapabilities {
  apiVersion: 'task-service/v1';
  actions: QueueAction[];
  projects: string[] | null;
  globalReorder: boolean;
  batchEnqueue: boolean;
}
export interface QueueEntry {
  id: string;
  expectedRev: number;
  expectedGeneration: number;
}
export interface QueueCommand {
  commandId: string;
  action: QueueAction;
  project: string;
  tasks: QueueEntry[];
}
export interface QueueReceipt {
  commandId: string;
  actor: string;
  action: QueueAction;
  project: string;
  replayed: boolean;
  tasks: {
    id: string;
    rev: number;
    queueGeneration: number;
    status: string;
    queuedAt: number | null;
    workerMayTake: boolean;
  }[];
}

export function parseQueueCapabilities(value: unknown): QueueCapabilities {
  const cap = value as QueueCapabilities;
  if (
    !cap ||
    cap.apiVersion !== 'task-service/v1' ||
    !Array.isArray(cap.actions) ||
    !cap.actions.every((a) => actions.includes(a)) ||
    !(
      cap.projects === null ||
      (Array.isArray(cap.projects) && cap.projects.every((p) => typeof p === 'string' && !!p))
    ) ||
    typeof cap.globalReorder !== 'boolean' ||
    typeof cap.batchEnqueue !== 'boolean'
  )
    throw Error('Не подтверждены возможности управления очередью.');
  return cap;
}

export type QueueRow = Pick<
  ServiceTask,
  'id' | 'rev' | 'project' | 'queueGeneration' | '_queueGeneration' | 'workerMayTake' | 'executor' | 'queuedAt'
>;
export function queueEntry(row: QueueRow): QueueEntry {
  const generation = row.queueGeneration ?? row._queueGeneration;
  if (
    !row.id ||
    !Number.isSafeInteger(row.rev) ||
    row.rev < 1 ||
    !Number.isSafeInteger(generation) ||
    generation! < 0 ||
    (row.queueGeneration != null && row._queueGeneration != null && row.queueGeneration !== row._queueGeneration)
  )
    throw Error('Нет точной ревизии или поколения задачи.');
  return { id: row.id, expectedRev: row.rev, expectedGeneration: generation! };
}
export function queueStamp(rows: QueueRow[]) {
  return JSON.stringify(rows.map((row) => [queueEntry(row), row.project ?? null, row.queuedAt ?? null]));
}
export function canQueueAction(cap: QueueCapabilities | null, action: QueueAction, project: string | null | undefined) {
  return (
    !!cap?.actions.includes(action) &&
    (cap.projects === null ? !!project || action === 'withdraw' : !!project && cap.projects.includes(project))
  );
}
export function commandProject(cap: QueueCapabilities, project: string | null | undefined) {
  if (cap.projects === null) return '*';
  if (!project || !cap.projects.includes(project)) throw Error('Проект не допущен к операции.');
  return project;
}
export function reorderProject(cap: QueueCapabilities | null, rows: QueueRow[]): string | null {
  if (!cap?.actions.includes('reorder') || rows.length < 2 || rows.length > 200) return null;
  try {
    rows.forEach(queueEntry);
  } catch {
    return null;
  }
  if (cap.globalReorder) return '*';
  const project = rows[0].project;
  return canQueueAction(cap, 'reorder', project) && rows.every((r) => r.project === project) ? project! : null;
}
export function moveQueue<T extends { id: string }>(rows: T[], id: string, target: string) {
  const from = rows.findIndex((r) => r.id === id),
    to = rows.findIndex((r) => r.id === target);
  if (from < 0 || to < 0 || from === to) return rows;
  const result = rows.slice();
  result.splice(to, 0, ...result.splice(from, 1));
  return result;
}
export function makeQueueCommand(action: QueueAction, project: string, rows: QueueRow[]): QueueCommand {
  const entries = rows.map(queueEntry);
  if (!entries.length || entries.length > 200 || new Set(entries.map((r) => r.id)).size !== entries.length)
    throw Error('Неверный список задач.');
  return { commandId: crypto.randomUUID(), action, project, tasks: entries };
}
/** A historical replay still proves the original effect; re-read actual queue before next action. */
export function validateQueueReceipt(command: QueueCommand, receipt: QueueReceipt) {
  if (
    !receipt ||
    receipt.commandId !== command.commandId ||
    receipt.action !== command.action ||
    receipt.project !== command.project ||
    typeof receipt.actor !== 'string' ||
    !receipt.actor ||
    typeof receipt.replayed !== 'boolean' ||
    !Array.isArray(receipt.tasks) ||
    receipt.tasks.length !== command.tasks.length ||
    !receipt.tasks.every((row, i) => {
      const input = command.tasks[i];
      return (
        row?.id === input.id &&
        row.rev === input.expectedRev + 1 &&
        row.queueGeneration === input.expectedGeneration + (['enqueue', 'requeue'].includes(command.action) ? 1 : 0) &&
        (command.action === 'withdraw'
          ? row.status === 'todo' && row.queuedAt === null
          : row.status === 'queued' && Number.isSafeInteger(row.queuedAt) && row.queuedAt! > 0) &&
        typeof row.workerMayTake === 'boolean'
      );
    })
  )
    throw Error('Квитанция не соответствует команде. Не повторяйте её с новым ID.');
  return receipt;
}
