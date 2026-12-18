import assert from 'node:assert/strict';
import test from 'node:test';
import { executorScope } from '../src/pages/dev/model/executorScope.ts';
import type { WorkerCurrent, WorkerInstance, WorkerSnapshot } from '../src/pages/dev/model/api';

const main: WorkerInstance = {
  id: 'main',
  name: 'Main',
  provider: 'shared',
  role: 'primary',
  status: 'idle',
  paused: false,
  current: null,
  queueLen: 0,
};
const second: WorkerInstance = {
  ...main,
  id: 'other',
  name: 'Other',
  role: 'test',
  status: 'busy',
  current: { devId: 9, queueId: 'other-9' },
};
const attempt: WorkerCurrent = {
  devId: 9,
  queueId: 'other-9',
  createdAt: 1,
  startedAt: 2,
  attempts: 1,
  status: 'running',
};
const base = { publishedAt: 10, instances: [main, second], current: attempt } as WorkerSnapshot;

test('explicit primary idle wins when legacy current belongs to another executor sharing a provider', () => {
  const snapshot = { ...base, currentByExecutor: { main: null, other: attempt } };
  assert.equal(executorScope(snapshot, main).current, null);
  assert.equal(executorScope(snapshot, main).taskId, undefined);
  assert.equal(executorScope(snapshot, second).current, attempt);
});

test('legacy current must match both assigned queue entry and task; no inferred controls/rows/history', () => {
  assert.equal(executorScope(base, main).current, null);
  assert.equal(executorScope(base, second).current, attempt);
  assert.equal(executorScope(base, { ...second, current: { devId: 9, queueId: 'another-attempt' } }).current, null);
  assert.equal(executorScope(base, { ...second, current: { devId: 10, queueId: 'other-9' } }).current, null);
  assert.equal(executorScope(base, second).assigned, null);
  assert.equal(executorScope(base, second).history, null);
});

test('keeps waiting order, assignment separate from eligibility and persisted history separate from current', () => {
  const q = { ...attempt, status: 'queued' };
  const entry = { ...attempt, number: 1, finishedAt: 3, outcome: 'passed' };
  const snapshot = {
    ...base,
    currentByExecutor: { main: null, other: attempt },
    waiting: [
      { ...q, queueId: '1', executorId: 'main' },
      { ...q, queueId: '2', executorId: 'other', eligibleExecutorIds: ['main'] },
      { ...q, queueId: '3', executorId: null, eligibleExecutorIds: ['main', 'other'] },
      { ...q, queueId: '4', executorId: 'main' },
      { ...q, queueId: '5', provider: 'shared' },
    ],
    history: [
      { ...entry, executorId: 'main', queueId: 'old-main' },
      { ...entry, executorId: 'other' },
      { ...entry, queueId: 'unattributed' },
    ],
  };
  const scope = executorScope(snapshot, main);
  assert.deepEqual(
    scope.assigned?.map((row) => row.queueId),
    ['1', '4'],
  );
  assert.deepEqual(
    scope.eligible?.map((row) => row.queueId),
    ['3'],
  );
  assert.deepEqual(
    scope.history?.map((row) => row.queueId),
    ['old-main'],
  );
  assert.equal(scope.historicalAttributionIncomplete, true);
});
