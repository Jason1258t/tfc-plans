import type {
  DevTask,
  QueueExecutorId,
  QueueExecutorTransferReceipt,
  QueueExecutorTransferRequest,
  WorkerSnapshot,
  WorkerWaiting,
} from './api';
import { executorProvider, PROVIDER_LABEL } from './executorProvider';

export const QUEUE_EXECUTOR_LABEL: Record<QueueExecutorId, string> = {
  shared: 'Общая очередь',
  main: 'Основной исполнитель',
  freellmapi: 'FreeLLMAPI',
};

export function queueExecutorLabel(snapshot: WorkerSnapshot | null, id: QueueExecutorId) {
  if (id !== 'freellmapi') return QUEUE_EXECUTOR_LABEL[id];
  const provider = executorProvider(snapshot, id);
  if (provider === 'freellmapi') return QUEUE_EXECUTOR_LABEL[id];
  return provider ? `Второй исполнитель · ${PROVIDER_LABEL[provider]}` : 'Второй исполнитель';
}

const isExecutor = (id: unknown): id is QueueExecutorId => id === 'shared' || id === 'main' || id === 'freellmapi';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
const revision = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

export function waitingIdentity(row: WorkerWaiting) {
  if (
    typeof row.queueId !== 'string' ||
    !uuid.test(row.queueId) ||
    !positive(row.devId) ||
    !positive(row.queueGeneration) ||
    !revision(row.queueAssignmentRev) ||
    !isExecutor(row.requestedExecutorId)
  )
    return null;
  return {
    queueId: row.queueId,
    devId: row.devId,
    queueGeneration: row.queueGeneration,
    expectedRevision: row.queueAssignmentRev,
    current: row.requestedExecutorId,
  };
}

function isRunning(snapshot: WorkerSnapshot, row: WorkerWaiting) {
  const running = [
    snapshot.current,
    ...Object.values(snapshot.currentByExecutor ?? {}),
    ...Object.values(snapshot.activeByExecutor ?? {}),
    ...Object.values(snapshot.activeByProvider ?? {}),
    ...(snapshot.instances ?? []).map((instance) => instance.current),
  ];
  return running.some((entry) => entry?.queueId === row.queueId || entry?.devId === row.devId);
}

function canMove(snapshot: WorkerSnapshot, row: WorkerWaiting) {
  return row.attempts === 0 && (row.status === 'pending' || row.status === 'blocked') && !isRunning(snapshot, row);
}

export function assignmentOf(row: WorkerWaiting) {
  if (row.requestedExecutorId === 'main' || row.requestedExecutorId === 'freellmapi') return row.requestedExecutorId;
  return row.executorId ?? null;
}

export function transferOptions(snapshot: WorkerSnapshot | null, task: DevTask | null, stale: boolean) {
  const rows = snapshot?.waiting?.filter((row) => row.devId === task?.id) ?? [];
  const row = rows.length === 1 ? rows[0] : null;
  const identity = row && waitingIdentity(row);
  const knownEligibility = Array.isArray(row?.eligibleExecutorIds);
  const allowed = (Array.isArray(row?.eligibleExecutorIds) ? row.eligibleExecutorIds : []).filter(
    (id) =>
      (id === 'main' || id === 'freellmapi') &&
      (!snapshot?.instances?.length || snapshot.instances.filter((instance) => instance.id === id).length === 1),
  );
  const eligible = [...new Set(allowed)] as QueueExecutorId[];
  let reason: string | null = null;
  if (!snapshot || stale) reason = 'Нужен свежий снимок очереди.';
  else if (!row || !identity || !knownEligibility) reason = 'Воркер ещё не подтвердил данные этой записи.';
  else if (!task || task.status !== 'queued' || task.workerMayTake !== true)
    reason = 'Трекер не разрешает запуск этой задачи.';
  else if (!canMove(snapshot, row)) reason = 'Перенос возможен только до первой попытки.';
  const targets: QueueExecutorId[] =
    reason || !identity
      ? []
      : [
          ...(identity.current !== 'shared' ? (['shared'] as const) : []),
          ...eligible.filter((id) => id !== identity.current),
        ];
  return {
    row,
    identity,
    eligible,
    targets,
    reason: reason ?? (targets.length ? null : 'Других совместимых очередей нет.'),
  };
}

export function matchesTransferReceipt(
  receipt: QueueExecutorTransferReceipt,
  queueId: string,
  request: QueueExecutorTransferRequest,
) {
  return (
    receipt?.ok === true &&
    receipt.queueId === queueId &&
    receipt.devId === request.devId &&
    receipt.queueGeneration === request.queueGeneration &&
    receipt.executorId === request.executorId &&
    receipt.requestId === request.requestId &&
    receipt.queueAssignmentRev === request.expectedRevision + 1 &&
    revision(receipt.queueAssignmentRev)
  );
}

export function overlayTransfer(snapshot: WorkerSnapshot, receipt: QueueExecutorTransferReceipt): WorkerSnapshot {
  const matching = snapshot.waiting?.filter((row) => row.queueId === receipt.queueId);
  const row = matching?.length === 1 ? matching[0] : null;
  if (
    !row ||
    row.devId !== receipt.devId ||
    row.queueGeneration !== receipt.queueGeneration ||
    row.queueAssignmentRev !== receipt.queueAssignmentRev - 1 ||
    !canMove(snapshot, row)
  )
    return snapshot;
  return {
    ...snapshot,
    waiting: snapshot.waiting?.map((entry) =>
      entry === row
        ? {
            ...row,
            requestedExecutorId: receipt.executorId,
            queueAssignmentRev: receipt.queueAssignmentRev,
            executorId: undefined,
            eligibleExecutorIds: undefined,
          }
        : entry,
    ),
  };
}
