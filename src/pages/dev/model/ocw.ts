import type { DevTask, DevStatus, WorkerSnapshot } from './api';

export function ocwOrigin(value?: string) {
  if (!value) return null;
  const url = new URL(value);
  if (
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  )
    throw new Error('Для OCW нужен отдельный HTTPS-адрес без пути и ключей');
  return url.origin;
}

export const OCW = ocwOrigin(import.meta.env.VITE_OCW_API_URL);

export function newerSnapshot(current: WorkerSnapshot | null, incoming: WorkerSnapshot | null) {
  if (
    incoming !== null &&
    (!Number.isFinite(incoming?.publishedAt) ||
      !Number.isSafeInteger(incoming?.stateVersion) ||
      !Number.isSafeInteger(incoming.workerEpoch) ||
      incoming.workerEpoch! < 1)
  )
    return false;
  if (!current) return true;
  if (!incoming) return false;
  if ((current.workerEpoch ?? -1) !== (incoming.workerEpoch ?? -1))
    return (incoming.workerEpoch ?? -1) > (current.workerEpoch ?? -1);
  const a = current.stateVersion ?? -1,
    b = incoming.stateVersion ?? -1;
  return b > a || (b === a && incoming.publishedAt >= current.publishedAt);
}

interface Receipt {
  commandId: string;
  state: string;
  stateVersion?: number;
  result?: { workerEpoch?: number; paused: boolean; manualPaused?: boolean; executorId: string; stateVersion?: number };
}

export async function sendControl(
  request: (method: string, path: string, body?: object) => Promise<Receipt>,
  snapshot: WorkerSnapshot,
  pause: boolean,
  executorId = '',
) {
  const expectedWorkerEpoch = snapshot.workerEpoch;
  if (!Number.isSafeInteger(expectedWorkerEpoch) || expectedWorkerEpoch! < 1)
    throw new Error('Дождитесь снимка с эпохой воркера.');
  const expectedStateVersion = snapshot.stateVersion;
  if (!Number.isSafeInteger(expectedStateVersion) || expectedStateVersion! < 1)
    throw new Error('Дождитесь снимка с версией состояния.');
  const commandId = crypto.randomUUID();
  const target = executorId ? 'executors/' + encodeURIComponent(executorId) + '/' : '';
  const path = 'worker/' + target + (pause ? 'pause' : 'resume');
  const uncertain = 'Нет подтверждения от воркера. Проверьте состояние перед повтором.';
  let receipt = await request('POST', path, { commandId, expectedStateVersion, expectedWorkerEpoch }).catch((error) => {
    if (error.status && error.status < 500) throw error;
    return null;
  });
  const until = Date.now() + 12000;
  for (;;) {
    if (receipt) {
      if (receipt.commandId !== commandId) throw new Error(uncertain);
      if (receipt.state === 'applied') {
        const r = receipt.result;
        const version = receipt.stateVersion ?? r?.stateVersion;
        if (
          !r ||
          r.workerEpoch !== expectedWorkerEpoch ||
          (r.stateVersion !== undefined && r.stateVersion !== version) ||
          r.executorId !== executorId ||
          typeof r.paused !== 'boolean' ||
          (executorId ? r.paused : (r.manualPaused ?? r.paused)) !== pause ||
          !Number.isSafeInteger(version) ||
          version! < expectedStateVersion!
        )
          throw new Error(uncertain);
        return { ...r, stateVersion: version! };
      }
      if (!['accepted', 'running', 'reconciling'].includes(receipt.state))
        throw new Error('Воркер не применил команду. Проверьте состояние и права доступа.');
    }
    if (Date.now() > until) throw new Error(uncertain);
    await new Promise((resolve) => setTimeout(resolve, 400));
    receipt = await request('GET', 'worker/commands/' + commandId).catch((error) => {
      if (error.status && error.status < 500 && error.status !== 404) throw new Error(uncertain);
      return null;
    });
  }
}

export type ServiceTask = Omit<DevTask, 'id' | 'status' | 'notes' | 'docs'> & {
  id: string;
  state: string;
  project?: string | null;
  executor?: string | null;
  claimHolder?: string | null;
  dependsOn?: string[];
  _externalDevId?: number;
  _externalStatus?: string;
  _queueGeneration?: number;
};
const serviceStates = new Map<string, DevStatus>([
  ['queued', 'queued'],
  ['claimed', 'doing'],
  ['in-progress', 'doing'],
  ['done', 'done'],
  ['finished', 'done'],
  ['review', 'review'],
  ['dropped', 'dropped'],
]);
export function serviceNumber(t: ServiceTask) {
  const id = t._externalDevId ?? (/^[1-9]\d*$/.test(t.id) ? Number(t.id) : NaN);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
export function validServiceFields(task: ServiceTask) {
  return (
    typeof task?.title === 'string' &&
    typeof task.state === 'string' &&
    Number.isSafeInteger(task.rev) &&
    task.rev > 0 &&
    [task.executor, task.project, task.body, task.claimHolder].every(
      (value) => value == null || typeof value === 'string',
    ) &&
    (task.dependsOn == null || (Array.isArray(task.dependsOn) && task.dependsOn.every((id) => typeof id === 'string')))
  );
}
export function servicePath(id: string) {
  if (!id || id === '.' || id === '..' || id === 'capabilities') throw new Error('Недопустимый идентификатор задачи.');
  return 'tasks/' + encodeURIComponent(id);
}
export function projectTasks(data: { apiVersion: string; tasks: ServiceTask[] }) {
  if (data.apiVersion !== 'task-service/v1' || !Array.isArray(data.tasks)) throw new Error('Ожидается TaskService v1.');
  const ids = new Set<number>();
  const refs = new Set<string>();
  const native: ServiceTask[] = [];
  const tasks: DevTask[] = [];
  for (const t of data.tasks) {
    if (!t || typeof t.id !== 'string' || !t.id || refs.has(t.id))
      throw new Error('Ожидаются уникальные идентификаторы TaskService.');
    refs.add(t.id);
    const id = serviceNumber(t);
    if (id === null) {
      native.push(t);
      continue;
    }
    if (ids.has(id)) throw new Error('Для связи с сессиями нужны уникальные числовые номера задач.');
    ids.add(id);
    tasks.push({
      ...t,
      id,
      serviceRef: t.id,
      assignee: t.executor ?? null,
      queueGeneration: t.queueGeneration ?? t._queueGeneration ?? null,
      status: serviceStates.get(t.state) ?? 'todo',
    });
  }
  return { tasks, native };
}
export function workerTaskUrl(id: number) {
  return `/dev?${OCW ? 'section=queue&' : ''}task=${id}`;
}
