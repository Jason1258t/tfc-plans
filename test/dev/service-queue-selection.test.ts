import { it, expect } from 'vitest';
import type { DevTask } from '../../src/pages/dev/model/api';
import {
  queueCandidate,
  candidateMatches,
  placementOrder,
  type CandidateFilter,
} from '../../src/pages/dev/model/serviceQueueSelection';
import { moveQueue, type QueueCapabilities, type QueueReceipt } from '../../src/pages/dev/model/serviceQueueCommands';
const caps: QueueCapabilities = {
  apiVersion: 'task-service/v1',
  actions: ['enqueue', 'withdraw', 'requeue', 'reorder'],
  projects: null,
  globalReorder: true,
  batchEnqueue: true,
};
const task = {
  id: 1182,
  serviceRef: 'tfc:pack/pack:1182',
  title: 'Проверка',
  body: 'Найти проблему сборки',
  kind: 'fix',
  priority: 2,
  project: 'tfc-scripts',
  status: 'todo',
  _externalStatus: 'todo',
  rev: 1,
  queueGeneration: 0,
  queuedAt: null,
  assignee: null,
  workerMayTake: true,
} as DevTask;
const filter: CandidateFilter = { query: '', project: '', status: 'active', kind: '', priority: '', eligibility: '' };
it('searches ID/title/body and actual project, status, type, priority without manufacturing missing values', () => {
  const row = queueCandidate(task, new Map(), caps);
  expect(row.action).toBe('enqueue');
  expect(
    candidateMatches(row, {
      ...filter,
      query: '#1182 сборки',
      project: '+tfc-scripts',
      status: 'todo',
      kind: 'fix',
      priority: '2',
      eligibility: 'available',
    }),
  ).toBe(true);
  for (const mismatch of [
    { query: 'x' },
    { project: '-' },
    { kind: 'docs' },
    { priority: '3' },
    { status: 'backlog' },
    { eligibility: 'queued' },
  ])
    expect(candidateMatches(row, { ...filter, ...mismatch })).toBe(false);
  const unknown = queueCandidate(
    { ...task, kind: undefined, priority: undefined, _externalStatus: undefined } as unknown as DevTask,
    new Map(),
    caps,
  );
  expect(unknown.action).toBeNull();
  expect(
    candidateMatches(unknown, { ...filter, kind: '-', priority: '-', status: 'unknown', eligibility: 'blocked' }),
  ).toBe(true);
});
it('existing queue, missing project and no authority are not candidates; false requeue is explicitly conditional', () => {
  const position = queueCandidate(task, new Map([[task.serviceRef!, 4]]), caps);
  expect(position.action).toBeNull();
  expect(position.reason).toContain('позиция 4');
  expect(candidateMatches(position, { ...filter, eligibility: 'queued' })).toBe(true);
  expect(queueCandidate({ ...task, project: null }, new Map(), caps).reason).toContain('Проект не назначен');
  expect(queueCandidate(task, new Map(), null).action).toBeNull();
  expect(queueCandidate({ ...task, workerMayTake: false }, new Map(), caps).action).toBeNull();
  const prior = queueCandidate({ ...task, queueGeneration: 2, workerMayTake: false }, new Map(), caps);
  expect(prior.action).toBe('requeue');
  expect(prior.reason).toContain('сверит квитанцию');
});
const row = (id: string, rev: number, queueGeneration: number, queuedAt: number) => ({
  id,
  rev,
  queueGeneration,
  queuedAt,
  project: 'tfc-scripts',
  workerMayTake: true,
});
const oldA = row('old-A', 4, 1, 1),
  oldB = row('old-B', 3, 2, 2),
  newA = row('new-A', 2, 1, 4),
  newB = row('new-B', 9, 3, 5);
const receipt = (x: typeof newA, action: 'enqueue' | 'requeue'): QueueReceipt => ({
  actor: 'admin',
  commandId: x.id,
  action,
  project: '*',
  replayed: false,
  tasks: [{ ...x, status: 'queued' }],
});
it('placement affects only a confirmed exact generation/rev, retains all other rows/order, not a second enqueue', () => {
  const rows = [oldA, oldB, newA, newB];
  const receipts = [receipt(newA, 'enqueue'), receipt(newB, 'requeue')];
  expect(placementOrder(rows, receipts, 'start')).toEqual([newA, newB, oldA, oldB]);
  expect(placementOrder(rows, receipts, 'before:old-B')).toEqual([oldA, newA, newB, oldB]);
  expect(placementOrder(rows, receipts, 'end')).toBe(rows);
  expect(placementOrder([newA, newB, oldA, oldB], receipts, 'start')).toEqual([newA, newB, oldA, oldB]);
  expect(() => placementOrder([oldA, oldB, { ...newA, rev: 3 }, newB], receipts, 'start')).toThrow('уже изменилась');
  expect(() => placementOrder([oldA, newA, newB], receipts, 'before:old-B')).toThrow('исчезла');
  expect(() => placementOrder([oldA, oldB, newA], receipts, 'start')).toThrow();
  expect(moveQueue(rows, newB.id, oldA.id)).toEqual([newB, oldA, oldB, newA]);
  expect(moveQueue(rows, oldA.id, newB.id)).toEqual([oldB, newA, newB, oldA]);
  expect(rows).toEqual([oldA, oldB, newA, newB]);
});
