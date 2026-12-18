import { describe, expect, it } from 'vitest';
import type {
  DevTask,
  QueueExecutorTransferReceipt,
  QueueExecutorTransferRequest,
  WorkerSnapshot,
  WorkerWaiting,
} from '../../src/pages/dev/model/api';
import {
  matchesTransferReceipt,
  overlayTransfer,
  transferOptions,
} from '../../src/pages/dev/model/queueExecutorTransfer';

const queueId = '12345678-0000-0000-0000-123456789abc';
const requestId = '12345678-0000-0000-0000-123456789abd';
const task = { id: 401, status: 'queued', workerMayTake: true } as DevTask;
const pending = (patch: Partial<WorkerWaiting> = {}) =>
  ({
    queueId,
    devId: task.id,
    createdAt: 1,
    attempts: 0,
    queueGeneration: 2,
    queueAssignmentRev: 4,
    status: 'pending',
    requestedExecutorId: 'shared',
    eligibleExecutorIds: ['main'],
    ...patch,
  }) satisfies WorkerWaiting;
const snap = (row = pending(), patch: Partial<WorkerSnapshot> = {}) =>
  ({ publishedAt: Date.now(), waiting: [row], ...patch }) as WorkerSnapshot;
const request = {
  devId: task.id,
  queueGeneration: 2,
  expectedRevision: 4,
  executorId: 'main',
  requestId,
} satisfies QueueExecutorTransferRequest;
const ack = {
  ok: true,
  queueId,
  devId: task.id,
  queueGeneration: 2,
  executorId: 'main',
  queueAssignmentRev: 5,
  requestId,
} satisfies QueueExecutorTransferReceipt;

describe('queue executor assignment', () => {
  it('only offers concrete eligible executors; shared is available separately when pinned', () => {
    expect(transferOptions(snap(), task, false).targets).toEqual(['main']);
    expect(
      transferOptions(snap(pending({ eligibleExecutorIds: ['freellmapi', 'unknown'] })), task, false).targets,
    ).toEqual(['freellmapi']);
    expect(
      transferOptions(
        snap(pending({ requestedExecutorId: 'freellmapi', status: 'blocked', eligibleExecutorIds: [] })),
        task,
        false,
      ).targets,
    ).toEqual(['shared']);
  });

  it('fails closed on absent metadata, stale snapshot, tracker refusal, multiple rows, or any running/attempted row', () => {
    expect(transferOptions(snap(pending({ attempts: 1 })), task, false).targets).toEqual([]);
    expect(transferOptions(snap(pending({ queueGeneration: null })), task, false).targets).toEqual([]);
    expect(transferOptions(snap(pending({ eligibleExecutorIds: undefined })), task, false).targets).toEqual([]);
    expect(transferOptions(snap(), task, true).targets).toEqual([]);
    expect(transferOptions(snap(), { ...task, workerMayTake: false }, false).targets).toEqual([]);
    expect(transferOptions(snap(pending(), { waiting: [pending(), pending()] }), task, false).targets).toEqual([]);
    const current = { ...pending(), startedAt: 5, status: 'running' };
    expect(transferOptions(snap(pending(), { current }), task, false).targets).toEqual([]);
  });

  it('accepts only the exact receipt and never moves, starts, or reorders a different queue record', () => {
    expect(matchesTransferReceipt(ack, queueId, request)).toBe(true);
    expect(matchesTransferReceipt({ ...ack, requestId: queueId }, queueId, request)).toBe(false);
    expect(matchesTransferReceipt({ ...ack, queueAssignmentRev: 4 }, queueId, request)).toBe(false);
    const second = pending({ devId: 402, queueId: requestId });
    const first = pending();
    const before = snap(first, { waiting: [first, second] });
    const after = overlayTransfer(before, ack);
    expect(after.waiting?.map((row) => row.devId)).toEqual([401, 402]);
    expect(after.waiting?.[0]).toMatchObject({ requestedExecutorId: 'main', queueAssignmentRev: 5, attempts: 0 });
    expect(after.waiting?.[0].eligibleExecutorIds).toBeUndefined();
    expect(after.waiting?.[1]).toBe(second);
    for (const row of [pending({ queueGeneration: 3 }), pending({ attempts: 1 }), pending({ queueAssignmentRev: 6 })]) {
      const newer = snap(row);
      expect(overlayTransfer(newer, ack)).toBe(newer);
    }
  });
});
