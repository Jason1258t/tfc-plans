import type { WorkerInstance, WorkerSnapshot } from './api';
import { assignmentOf } from './queueExecutorTransfer';

export function executorScope(snapshot: WorkerSnapshot, instance: WorkerInstance) {
  const hasScopedCurrent =
    !!snapshot.currentByExecutor && Object.prototype.hasOwnProperty.call(snapshot.currentByExecutor, instance.id);
  const knownAssignment = instance.current;
  const legacyCurrent =
    knownAssignment?.queueId &&
    snapshot.current?.queueId === knownAssignment.queueId &&
    snapshot.current.devId === knownAssignment.devId
      ? snapshot.current
      : null;
  const candidate = hasScopedCurrent ? (snapshot.currentByExecutor?.[instance.id] ?? null) : legacyCurrent;
  const current =
    candidate &&
    knownAssignment?.queueId &&
    candidate.queueId === knownAssignment.queueId &&
    candidate.devId === knownAssignment.devId
      ? candidate
      : null;
  const waiting = snapshot.waiting;
  const history = snapshot.history;
  const waitingKnown =
    Array.isArray(waiting) &&
    (hasScopedCurrent ||
      waiting.some(
        (row) => row.executorId !== undefined || row.requestedExecutorId !== undefined || row.eligibleExecutorIds,
      ));
  const historyKnown =
    Array.isArray(history) && (hasScopedCurrent || history.some((row) => row.executorId !== undefined));
  return {
    current,
    taskId: current?.devId ?? knownAssignment?.devId,
    queueId: current?.queueId ?? knownAssignment?.queueId,
    assigned: waitingKnown ? waiting.filter((row) => assignmentOf(row) === instance.id) : null,
    eligible: waitingKnown
      ? waiting.filter((row) => assignmentOf(row) === null && row.eligibleExecutorIds?.includes(instance.id))
      : null,
    history: historyKnown ? history.filter((row) => row.executorId === instance.id) : null,
    historicalAttributionIncomplete: historyKnown && history.some((row) => row.executorId == null),
  };
}
