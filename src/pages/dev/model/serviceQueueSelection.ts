import type { DevTask } from './api';
import {
  canQueueAction,
  queueEntry,
  type QueueCapabilities,
  type QueueReceipt,
  type QueueRow,
} from './serviceQueueCommands';

export type CandidateFilter = {
  query: string;
  project: string;
  status: string;
  kind: string;
  priority: string;
  eligibility: string;
};
export type Candidate = {
  task: DevTask;
  status: string;
  action: 'enqueue' | 'requeue' | null;
  reason: string;
  position: number | null;
};
const kinds = new Set(['feature', 'fix', 'refactor', 'docs', 'infra', 'idea']);
const statuses = new Set(['todo', 'backlog', 'queued', 'doing', 'review', 'done', 'dropped']);
export function queueCandidate(task: DevTask, queued: Map<string, number>, cap: QueueCapabilities | null): Candidate {
  const position = task.serviceRef ? (queued.get(task.serviceRef) ?? null) : null;
  const status = statuses.has(task._externalStatus ?? '') ? task._externalStatus! : 'unknown';
  const base = { task, status, position, action: null };
  if (position !== null) return { ...base, reason: 'Уже в очереди · позиция ' + position };
  if (status === 'queued') return { ...base, reason: 'Помечена в очереди; точная позиция пока не подтверждена' };
  if (!['todo', 'backlog'].includes(status))
    return {
      ...base,
      reason: status === 'unknown' ? 'Исходный статус не подтверждён' : 'Статус не допускает постановку',
    };
  if (!task.serviceRef) return { ...base, reason: 'Нет адреса TaskService' };
  if (!task.project) return { ...base, reason: 'Проект не назначен' };
  if (task.assignee || task.queuedAt) return { ...base, reason: 'Есть назначение или прежняя позиция; нужна сверка' };
  try {
    queueEntry({ ...task, id: task.serviceRef });
  } catch {
    return { ...base, reason: 'Нет точной ревизии или поколения' };
  }
  const action = task.queueGeneration! > 0 ? 'requeue' : 'enqueue';
  if (!canQueueAction(cap, action, task.project))
    return { ...base, reason: 'Источник не разрешил команду для проекта' };
  if (task.workerMayTake !== true && !(action === 'requeue' && cap?.projects === null && task.workerMayTake === false))
    return { ...base, reason: 'Запуск воркером не разрешён' };
  return {
    ...base,
    action,
    reason:
      task.workerMayTake === false
        ? 'Повтор после снятия: сервер сверит квитанцию'
        : 'Доступна команда постановки; запуск решает воркер',
  };
}
export function candidateMatches(row: Candidate, filter: CandidateFilter) {
  const t = row.task;
  const hay = [String(t.id), '#' + t.id, t.title, t.body, t.project]
    .filter((v) => typeof v === 'string')
    .join(' ')
    .toLocaleLowerCase();
  const status =
    filter.status === 'active'
      ? !['done', 'dropped'].includes(row.status)
      : !filter.status || row.status === filter.status;
  const eligibility = row.action
    ? 'available'
    : row.position !== null || row.status === 'queued'
      ? 'queued'
      : 'blocked';
  return (
    status &&
    filter.query
      .trim()
      .toLocaleLowerCase()
      .split(/\s+/)
      .every((word) => hay.includes(word)) &&
    (!filter.project || (filter.project === '-' ? !t.project : t.project === filter.project.slice(1))) &&
    (!filter.kind || (filter.kind === '-' ? !kinds.has(t.kind) : t.kind === filter.kind)) &&
    (!filter.priority ||
      (filter.priority === '-' ? !validPriority(t.priority) : String(t.priority) === filter.priority)) &&
    (!filter.eligibility || filter.eligibility === eligibility)
  );
}
export function validPriority(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 3;
}

/** Placement is a separate CAS over a fresh, complete source queue; never recreate a task. */
export function placementOrder<T extends QueueRow>(rows: T[], receipts: QueueReceipt[], position: string): T[] {
  if (position === 'end') return rows;
  const inserted = receipts.flatMap((r) => {
    if (!['enqueue', 'requeue'].includes(r.action)) throw Error('Не квитанция постановки.');
    return r.tasks;
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  if (!inserted.length || new Set(inserted.map((t) => t.id)).size !== inserted.length || byId.size !== rows.length)
    throw Error('Нет однозначной постановки.');
  const newRows = inserted.map((r) => {
    const row = byId.get(r.id);
    if (
      !row ||
      row.rev !== r.rev ||
      (row.queueGeneration ?? row._queueGeneration) !== r.queueGeneration ||
      row.queuedAt !== r.queuedAt
    )
      throw Error('Поставленная задача уже изменилась.');
    return row;
  });
  const newIds = new Set(newRows.map((r) => r.id));
  const result = rows.filter((r) => !newIds.has(r.id));
  const target =
    position === 'start'
      ? 0
      : position.startsWith('before:')
        ? result.findIndex((r) => r.id === position.slice(7))
        : -1;
  if (target < 0) throw Error('Выбранная позиция исчезла.');
  result.splice(target, 0, ...newRows);
  return result.every((r, i) => r === rows[i]) ? rows : result;
}
