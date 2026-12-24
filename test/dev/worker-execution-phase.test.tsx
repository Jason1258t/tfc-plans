import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type {
  DevTask,
  WorkerActiveAgent,
  WorkerCurrent,
  WorkerExecutionPhase,
  WorkerInstance,
  WorkerSnapshot,
} from '../../src/pages/dev/model/api';
import {
  activeExecutionPhaseAssessment,
  attemptPhase,
  hasFreshAttemptProgress,
  instancePhase,
} from '../../src/pages/dev/model/executorPhase';
import {
  canonicalQueueView,
  effectiveWorkerSyncError,
  LEGACY_MIGRATION_SYNC_ERROR,
} from '../../src/pages/dev/model/queueSync';
import { workerIssues } from '../../src/pages/dev/model/workerIssues';
import { createSnapshotCache, workerStale } from '../../src/pages/dev/model/snapshotCache';
import { agentViews, instanceViews } from '../../src/pages/dev/model/agents';
import { workerExecutionStatus } from '../../src/pages/dev/model/workerFormat';
import { AgentList } from '../../src/pages/dev/ui/AgentList';
import { WorkerActivity } from '../../src/pages/dev/ui/WorkerActivity/WorkerActivity';
import { QueueSync } from '../../src/pages/dev/ui/WorkerActivity/QueueSync';

vi.mock('../../src/pages/dev/model/useWorkerSnapshot', async () => ({
  workerStale: (await import('../../src/pages/dev/model/snapshotCache')).workerStale,
}));
vi.mock('../../src/pages/dev/ui/WorkerSession', () => ({ WorkerSession: () => null }));
afterEach(() => vi.useRealTimers());
const now = 1798106000000;
const phase: WorkerExecutionPhase = {
  schema: 1,
  queueId: 'native-queue',
  devId: 1186,
  generation: 5,
  attempt: 1,
  executorId: 'freellmapi',
  phase: 'physically-running',
  observedAt: now,
};
const current: WorkerCurrent = {
  queueId: phase.queueId,
  devId: phase.devId,
  queueGeneration: phase.generation,
  executorId: phase.executorId,
  status: 'running',
  createdAt: now - 1000,
  attempts: 1,
  startedAt: now - 900,
  attempt: { number: 1, startedAt: now - 900, activeMs: 900 },
  progress: { state: 'running', updatedAt: now },
  executionPhase: phase,
};
const active: WorkerActiveAgent = {
  queueId: phase.queueId,
  devId: phase.devId,
  provider: 'sybil',
  slot: 1,
  status: 'running',
  startedAt: now - 900,
  attempt: { number: 1, startedAt: now - 900 },
  model: 'sybil/exact-model',
  tier: null,
  reason: null,
  executionPhase: phase,
};
const slot: WorkerInstance = {
  id: 'freellmapi',
  name: 'Second',
  provider: 'sybil',
  role: 'test',
  status: 'busy',
  current: { devId: phase.devId, queueId: phase.queueId },
  queueLen: 0,
};
const emptyObservation = {
  schema: 1 as const,
  state: 'empty' as const,
  updatedAt: now,
  canonicalCount: 0,
  archivalLocalPending: 2,
};
const frame = (c: WorkerCurrent = current, a: WorkerActiveAgent = active): WorkerSnapshot => ({
  publishedAt: now,
  modelReady: true,
  instances: [slot],
  current: { ...c },
  currentByExecutor: { freellmapi: c },
  activeByExecutor: { freellmapi: a },
  waiting: [],
});
const clock = () => {
  vi.useFakeTimers();
  vi.setSystemTime(now + 1000);
};
const renderAgents = (snapshot: WorkerSnapshot, tasks: DevTask[] = []) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <AgentList snapshot={snapshot} tasks={tasks} />
    </MemoryRouter>,
  );
const renderQueue = (snapshot: WorkerSnapshot, queue: number[] | null) =>
  renderToStaticMarkup(<QueueSync snapshot={snapshot} queue={queue} title={String} onOpen={() => undefined} />);

it('accepts the exact native scope and normal duplicate first-current publication', () => {
  clock();
  const snapshot = frame();
  expect(activeExecutionPhaseAssessment(snapshot, active, slot.id)).toMatchObject({
    confirmed: true,
    identityMatches: true,
  });
  expect(instancePhase(snapshot, slot, false).state).toBe('busy');
  expect(instanceViews(snapshot)[0]).toMatchObject({ status: 'busy', model: 'sybil/exact-model' });
  expect(agentViews(snapshot)[0].state).toBe('working');
  expect(workerExecutionStatus(snapshot, false).state).toBe('running');
  expect(renderAgents(snapshot)).toContain('data-state="busy"');
  expect(renderAgents(snapshot)).toContain('Процесс работает');
});
it('explicit modern neutral phases override even fresh legacy progress', () => {
  clock();
  for (const value of [
    'awaiting-dispatch',
    'dispatched',
    'held',
    'drained-held',
    'reconciling',
    'released',
    'unknown',
  ] as const) {
    const executionPhase = { ...phase, phase: value, observedAt: value === 'unknown' ? null : now };
    const c = { ...current, executionPhase };
    const a = { ...active, executionPhase };
    const snapshot = frame(c, a);
    expect(attemptPhase(c, false).state).not.toBe('busy');
    expect(instancePhase(snapshot, slot, false).state).not.toBe('busy');
    expect(agentViews(snapshot)[0].state).not.toBe('working');
    expect(workerExecutionStatus(snapshot, false).state).not.toBe('running');
    expect(renderAgents(snapshot)).not.toContain('data-state="busy"');
  }
  expect(attemptPhase({ ...current, executionPhase: null }, false).state).toBe('occupied');
  const { executionPhase: _unused, ...legacy } = current;
  expect(attemptPhase(legacy, false).state).toBe('busy');
});
it('rejects all identity mismatches, malformed schema and stale/future phase', () => {
  clock();
  const invalid = [
    { queueId: 'wrong' },
    { devId: 9 },
    { generation: 4 },
    { attempt: 2 },
    { executorId: 'main' },
    { schema: 2 },
    { phase: 'fake' },
    { observedAt: now - 30_001 },
    { observedAt: now + 1001 },
    { observedAt: null },
  ];
  for (const patch of invalid) {
    const executionPhase = { ...phase, ...patch } as WorkerExecutionPhase;
    const c = { ...current, executionPhase };
    const a = { ...active, executionPhase };
    const snapshot = frame(c, a);
    expect(instancePhase(snapshot, slot, false).state).not.toBe('busy');
    expect(workerExecutionStatus(snapshot, false).state).not.toBe('running');
  }
  const wrongScope = { ...frame(), currentByExecutor: { main: current } };
  expect(instancePhase(wrongScope, slot, false).state).not.toBe('busy');
  expect(activeExecutionPhaseAssessment(wrongScope, active, slot.id)?.identityMatches).toBe(false);
  const oldAttempt = { ...active, attempt: { number: 2, startedAt: now } };
  expect(activeExecutionPhaseAssessment(frame(current, oldAttempt), oldAttempt, slot.id)?.confirmed).toBe(false);
});
it('active/current disagreement or held current with legacy active cannot produce green activity', () => {
  clock();
  const held = { ...current, executionPhase: { ...phase, phase: 'held' as const } };
  expect(instancePhase(frame(held, active), slot, false).state).toBe('occupied');
  expect(agentViews(frame(held, active))[0].state).not.toBe('working');
  const { executionPhase: _unused, ...legacyActive } = active;
  expect(instancePhase(frame(held, legacyActive), slot, false).state).toBe('occupied');
  const mismatched = { ...active, executionPhase: { ...phase, generation: 4 } };
  expect(instanceViews(frame(current, mismatched))[0].model).toBeNull();
  expect(instancePhase(frame(current, mismatched), slot, false).state).not.toBe('busy');
});
it('fresh canonical empty is separate from historical pending; only exact old sync cause disappears', () => {
  clock();
  const snapshot: WorkerSnapshot = {
    ...frame(),
    canonicalQueueObservation: emptyObservation,
    syncError: LEGACY_MIGRATION_SYNC_ERROR,
  };
  expect(canonicalQueueView(snapshot, [])).toMatchObject({
    state: 'empty',
    fresh: true,
    canonicalCount: 0,
    archivalLocalPending: 2,
  });
  expect(effectiveWorkerSyncError(snapshot, [])).toBeNull();
  expect(workerIssues(snapshot, false, [])).toHaveLength(0);
  const html = renderQueue(snapshot, []);
  expect(html).toContain('Текущая очередь пуста');
  expect(html).toContain('Архивные локальные pending: 2');
  expect(effectiveWorkerSyncError({ ...snapshot, syncError: 'timeout' }, [])).toBe('timeout');
  expect(workerIssues({ ...snapshot, error: 'timeout' }, false, [])).toHaveLength(1);
  // The actual authoritative waiting list may disagree even for a reserved dev ID.
  expect(canonicalQueueView(snapshot, [phase.devId])).toMatchObject({ contradiction: true, state: 'unknown' });
  expect(effectiveWorkerSyncError(snapshot, [phase.devId])).toBe(LEGACY_MIGRATION_SYNC_ERROR);
  expect(renderQueue(snapshot, [phase.devId])).toContain('Данные очереди расходятся');
  expect(renderQueue(snapshot, [phase.devId])).not.toContain('Текущая очередь пуста');
  const waiting = {
    ...snapshot,
    waiting: [{ queueId: 'w', devId: 99, createdAt: now, attempts: 0, status: 'pending' }],
  };
  expect(canonicalQueueView(waiting, []).contradiction).toBe(true);
});
it('held describes policy rather than transport; ready/unknown/stale do not promise a launch', () => {
  clock();
  const idle = { ...slot, status: 'idle' as const, current: null };
  const base: WorkerSnapshot = {
    publishedAt: now,
    instances: [idle],
    waiting: [],
    modelReady: true,
    canonicalQueueObservation: { ...emptyObservation, state: 'held', canonicalCount: 1 },
  };
  expect(canonicalQueueView(base).notice).toContain('политикой запуска');
  expect(instanceViews(base)[0].ready).toBe(false);
  expect(renderAgents(base)).toContain('Очередь удержана политикой запуска');
  expect(workerIssues({ ...base, syncError: 'timeout' }, false)).toHaveLength(1);
  expect(workerExecutionStatus(base, false).state).toBe('warning');
  expect(
    canonicalQueueView({
      ...base,
      canonicalQueueObservation: { ...emptyObservation, state: 'ready', canonicalCount: 1 },
    }).notice,
  ).toContain('не гарантирует запуск');
  for (const observation of [
    null,
    { ...emptyObservation, state: 'unknown', updatedAt: null, canonicalCount: null, archivalLocalPending: null },
    { ...emptyObservation, updatedAt: now - 30_000 },
    { ...emptyObservation, updatedAt: now + 2000 },
    { ...emptyObservation, canonicalCount: 1 },
    { ...emptyObservation, schema: 2 },
  ]) {
    const snapshot = { ...base, canonicalQueueObservation: observation } as WorkerSnapshot;
    expect(canonicalQueueView(snapshot, [])).toMatchObject({ fresh: false, state: 'unknown' });
    expect(renderQueue(snapshot, [])).not.toContain('Текущая очередь пуста');
    expect(renderQueue(snapshot, [])).not.toContain('Очередь синхронизирована');
  }
});
it('shared subscriber expires the 30s modern observations without waiting for the 90s snapshot TTL', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const snapshot = { ...frame(), canonicalQueueObservation: emptyObservation };
  const cache = createSnapshotCache({ snapshot });
  const notifications: unknown[] = [];
  const un = cache.subscribe(() => notifications.push(cache.get()));
  vi.advanceTimersByTime(30_000);
  expect(notifications).toHaveLength(0);
  vi.advanceTimersByTime(1);
  expect(notifications).toHaveLength(1);
  expect(cache.get().snapshot).toBe(snapshot);
  expect(workerStale(snapshot)).toBe(false);
  expect(instancePhase(snapshot, slot, false).state).not.toBe('busy');
  expect(canonicalQueueView(snapshot, [])).toMatchObject({ fresh: false, state: 'unknown' });
  vi.advanceTimersByTime(60_000);
  expect(notifications).toHaveLength(2);
  expect(workerStale(snapshot)).toBe(true);
  un();
  expect(vi.getTimerCount()).toBe(0);
});

it('direct canonical queue contradiction restricts idle lanes even without a raw sync error', () => {
  clock();
  const idle = { ...slot, status: 'idle' as const, current: null };
  const snapshot: WorkerSnapshot = {
    publishedAt: now,
    instances: [idle],
    waiting: [],
    modelReady: true,
    canonicalQueueObservation: emptyObservation,
  };
  const tasks = [{ id: 11, status: 'queued' }] as DevTask[];
  expect(instanceViews(snapshot, [], [11])[0]).toMatchObject({ status: 'restricted', ready: false });
  expect(instancePhase(snapshot, idle, false, Date.now(), [11]).state).toBe('restricted');
  expect(renderAgents(snapshot, tasks)).toContain('data-state="restricted"');
  expect(renderAgents(snapshot, tasks)).not.toContain('Готов к работе');
  expect(renderAgents(snapshot, tasks)).toContain('доступный список задач это опровергает');
  const held = { ...snapshot, syncError: LEGACY_MIGRATION_SYNC_ERROR };
  expect(instanceViews(held, [], [11])[0].ready).toBe(false);
  expect(instanceViews(held, [], [])[0]).toMatchObject({ status: 'idle', ready: true });
  expect(workerExecutionStatus(held, false, Date.now(), [11]).state).toBe('warning');
});
it('native process liveness alone does not animate historical progress or the activity capsule', () => {
  clock();
  const render = (progress: WorkerCurrent['progress']) => {
    const attempt = { ...current, progress };
    const snapshot = frame(attempt);
    const assessed = instancePhase(snapshot, slot, false);
    expect(assessed.state).toBe('busy');
    return renderToStaticMarkup(
      <WorkerActivity
        source={{ current: attempt, taskId: attempt.devId, stale: false, phase: assessed }}
        title={String}
        onOpen={() => undefined}
      />,
    );
  };
  for (const progress of [
    { state: 'running', updatedAt: now - 100_000, steps: 2 },
    { state: 'starting', updatedAt: now - 1000, steps: 2 },
    { state: 'running', updatedAt: now + 2000, steps: 2 },
    { state: 'running', updatedAt: now, startedAt: now - 1000 },
    { state: 'running', steps: 2 },
  ]) {
    expect(hasFreshAttemptProgress({ ...current, progress })).toBe(false);
    const html = render(progress);
    expect(html).toContain('Процесс работает');
    expect(html).toContain('Последний опубликованный прогресс');
    expect(html).not.toContain('data-state="running"');
    expect(html).toContain('data-active="false"');
  }
  expect(render({ state: 'running', updatedAt: now })).toContain('data-state="running"');
  expect(render({ state: 'running', updatedAt: now })).toContain('data-active="true"');
});
it('progress expiry independently notifies a shared subscriber while physical phase remains fresh', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const old = {
    ...current,
    startedAt: now - 100_000,
    attempt: { ...current.attempt!, startedAt: now - 100_000 },
    progress: { state: 'running', updatedAt: now - 89_000 },
  };
  const snapshot = frame(old);
  const cache = createSnapshotCache({ snapshot });
  const listener = vi.fn();
  const unsub = cache.subscribe(listener);
  expect(hasFreshAttemptProgress(old)).toBe(true);
  vi.advanceTimersByTime(1001);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(hasFreshAttemptProgress(old)).toBe(false);
  expect(instancePhase(snapshot, slot, false).state).toBe('busy');
  unsub();
});
