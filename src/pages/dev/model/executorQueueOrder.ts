import type { DevTask, WorkerSnapshot, WorkerWaiting } from './api';
import { assignmentOf, waitingIdentity } from './queueExecutorTransfer';

export type ExecutorLane = 'assigned' | 'eligible';
type QueueTask = Pick<DevTask, 'id' | 'status' | 'rev' | 'queuedAt' | 'queueGeneration' | 'workerMayTake'>;
export const canonicalQueue = <T extends QueueTask>(tasks: T[]) =>
  tasks
    .filter((task) => task.status === 'queued')
    .sort((a, b) => (a.queuedAt ?? Number.MAX_SAFE_INTEGER) - (b.queuedAt ?? Number.MAX_SAFE_INTEGER) || a.id - b.id);

export const queueStamp = (tasks: QueueTask[]) =>
  JSON.stringify(
    canonicalQueue(tasks).map((task) => [task.id, task.rev, task.queuedAt, task.queueGeneration, task.workerMayTake]),
  );

export function reorderableRows(snapshot: WorkerSnapshot, tasks: QueueTask[], executorId: string, lane: ExecutorLane) {
  const running = [
    snapshot.current,
    ...Object.values(snapshot.currentByExecutor ?? {}),
    ...Object.values(snapshot.activeByExecutor ?? {}),
    ...Object.values(snapshot.activeByProvider ?? {}),
    ...(snapshot.instances ?? []).map((instance) => instance.current),
  ].filter(Boolean);
  return canonicalQueue(tasks).flatMap((task) => {
    const matches = snapshot.waiting?.filter((row) => row.devId === task.id) ?? [];
    const row = matches.length === 1 ? matches[0] : null;
    const identity = row && waitingIdentity(row);
    if (
      !row ||
      !identity ||
      row.attempts !== 0 ||
      (row.status !== 'pending' && row.status !== 'blocked') ||
      task.workerMayTake !== true ||
      identity.queueGeneration !== task.queueGeneration ||
      running.some((entry) => entry?.devId === row.devId || entry?.queueId === row.queueId)
    )
      return [];
    const assigned = assignmentOf(row);
    const eligible = new Set(row.eligibleExecutorIds ?? []);
    const inLane =
      lane === 'assigned'
        ? assigned === executorId
        : assigned === null && eligible.size === 1 && eligible.has(executorId);
    return inLane ? [row] : [];
  });
}

export const laneStamp = (rows: WorkerWaiting[]) =>
  JSON.stringify(rows.map((row) => [row.devId, row.queueId, row.queueGeneration, row.queueAssignmentRev]));

export function scopedQueueOrder(fullIds: number[], laneIds: number[], from: number, to: number) {
  if (
    from === to ||
    fullIds.length > 200 ||
    new Set(fullIds).size !== fullIds.length ||
    new Set(laneIds).size !== laneIds.length ||
    laneIds.some((id) => !fullIds.includes(id)) ||
    !laneIds.includes(from) ||
    !laneIds.includes(to)
  )
    return null;
  const lane = new Set(laneIds);
  const local = fullIds.filter((id) => lane.has(id));
  const destination = local.indexOf(to);
  local.splice(local.indexOf(from), 1);
  local.splice(destination, 0, from);
  return fullIds.map((id) => (lane.has(id) ? local.shift()! : id));
}
