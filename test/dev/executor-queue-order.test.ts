import { describe, expect, it } from 'vitest';
import type { DevTask, WorkerSnapshot, WorkerWaiting } from '../../src/pages/dev/model/api';
import {
  canonicalQueue,
  laneStamp,
  queueStamp,
  reorderableRows,
  scopedQueueOrder,
} from '../../src/pages/dev/model/executorQueueOrder';

const task = (id: number, patch: Partial<DevTask> = {}) =>
  ({ id, status: 'queued', rev: 1, queueGeneration: 3, workerMayTake: true, queuedAt: id * 10, ...patch }) as DevTask;
const row = (devId: number, patch: Partial<WorkerWaiting> = {}) =>
  ({
    devId,
    queueId: `12345678-1000-1000-1000-${String(devId).padStart(12, '0')}`,
    queueGeneration: 3,
    queueAssignmentRev: 4,
    attempts: 0,
    status: 'pending',
    requestedExecutorId: 'shared',
    eligibleExecutorIds: ['main'],
    ...patch,
  }) as WorkerWaiting;
const snapshot = (waiting: WorkerWaiting[]) => ({ waiting }) as WorkerSnapshot;

describe('executor queue order', () => {
  it('only permutes current lane seats, not unseen, shared multi-lane, or other executor rows', () => {
    expect(scopedQueueOrder([30, 11, 40, 12, 50, 13, 60], [11, 12, 13], 13, 11)).toEqual([30, 13, 40, 11, 50, 12, 60]);
    expect(scopedQueueOrder([11, 12, 13], [11, 13], 11, 12)).toBeNull();
    expect(scopedQueueOrder([11, 12, 13], [11, 11, 13], 11, 13)).toBeNull();
    expect(scopedQueueOrder([11, 12], [11, 13], 11, 13)).toBeNull();
  });

  it('only includes exact-assigned or exclusively eligible pending unattempted incarnations', () => {
    const tasks = Array.from({ length: 10 }, (_, i) => task(i + 1));
    const s = snapshot([
      row(1),
      row(2, { eligibleExecutorIds: ['main', 'freellmapi'] }),
      row(3, { requestedExecutorId: 'main' }),
      row(4, { requestedExecutorId: 'freellmapi' }),
      row(5, { attempts: 1 }),
      row(6, { queueGeneration: 2 }),
      row(7, { queueAssignmentRev: undefined }),
      row(8),
      row(8),
      row(9, { status: 'running' }),
      row(10, { eligibleExecutorIds: ['freellmapi'], status: 'blocked' }),
    ]);
    expect(reorderableRows(s, tasks, 'main', 'eligible').map((r) => r.devId)).toEqual([1]);
    expect(reorderableRows(s, tasks, 'main', 'assigned').map((r) => r.devId)).toEqual([3]);
    expect(reorderableRows(s, tasks, 'freellmapi', 'eligible').map((r) => r.devId)).toEqual([10]);
  });

  it('uses tracker tie-breaks and detects visible-set, generation, rev, and assignment changes', () => {
    const tasks = [task(3), task(2, { queuedAt: 10 }), task(1), task(4, { status: 'doing' })];
    expect(canonicalQueue(tasks).map((t) => t.id)).toEqual([1, 2, 3]);
    const original = queueStamp(tasks);
    expect(original).not.toBe(queueStamp(tasks.slice(1)));
    expect(original).not.toBe(queueStamp([task(3, { queueGeneration: 4 }), ...tasks.slice(1)]));
    expect(original).not.toBe(queueStamp([task(3, { rev: 2 }), ...tasks.slice(1)]));
    expect(laneStamp([row(1)])).not.toBe(laneStamp([row(1, { queueAssignmentRev: 5 })]));
  });
});
