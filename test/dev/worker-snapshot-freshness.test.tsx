import { executorScope } from '../../src/pages/dev/model/executorScope';
import { workerExecutionStatus } from '../../src/pages/dev/model/workerFormat';
import { WorkerProgressBar } from '../../src/pages/dev/ui/WorkerProgressBar';
import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createSnapshotCache, WORKER_STALE_MS, workerStale } from '../../src/pages/dev/model/snapshotCache';
import { instanceViews } from '../../src/pages/dev/model/agents';
import { AgentList } from '../../src/pages/dev/ui/AgentList';
import type { WorkerInstance, WorkerSnapshot } from '../../src/pages/dev/model/api';

vi.mock('../../src/pages/dev/model/useWorkerSnapshot', async () => ({
  workerStale: (await import('../../src/pages/dev/model/snapshotCache')).workerStale,
}));
afterEach(() => vi.useRealTimers());
const now = 1798062800876;
const first: WorkerInstance = {
  id: 'main',
  name: 'Основной',
  provider: 'nvidia',
  role: 'primary',
  status: 'paused',
  paused: false,
  current: null,
  queueLen: 1,
};
const second: WorkerInstance = {
  id: 'freellmapi',
  name: 'Второй',
  provider: 'sybil',
  role: 'test',
  status: 'paused',
  paused: false,
  current: null,
  queueLen: 1,
};
const snapshot: WorkerSnapshot = {
  publishedAt: now,
  workerEpoch: 1798061634762,
  stateVersion: 3,
  paused: true,
  manualPaused: true,
  syncError: 'held',
  modelReady: true,
  instances: [first, second],
};
const render = (s: WorkerSnapshot) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <AgentList snapshot={s} tasks={[]} />
    </MemoryRouter>,
  );

it('snapshot publication between rendering and subscription is observable by every consumer', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const old = { ...snapshot, publishedAt: now - 100000 };
  const cell = createSnapshotCache({ snapshot: old });
  const firstRender = cell.get();
  cell.set({ snapshot });
  const listenerA = vi.fn(),
    listenerB = vi.fn();
  const stopA = cell.subscribe(listenerA),
    stopB = cell.subscribe(listenerB);
  expect(firstRender.snapshot).toBe(old);
  // useSyncExternalStore re-reads on subscription even when publication was already completed.
  expect(cell.get().snapshot).toBe(snapshot);
  expect(workerStale(cell.get().snapshot)).toBe(false);
  cell.set({ snapshot: { ...snapshot, publishedAt: now + 1 } });
  expect(listenerA).toHaveBeenCalledTimes(1);
  expect(listenerB).toHaveBeenCalledTimes(1);
  stopA();
  stopB();
});

it('expiry wakes both subscribers with one shared revision; does not mutate source timestamps', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const cell = createSnapshotCache({ snapshot });
  const revisions: unknown[] = [];
  const stopA = cell.subscribe(() => revisions.push(cell.get())),
    stopB = cell.subscribe(() => revisions.push(cell.get()));
  const initial = cell.get();
  vi.advanceTimersByTime(WORKER_STALE_MS);
  expect(revisions).toHaveLength(0);
  vi.advanceTimersByTime(1);
  expect(revisions).toHaveLength(2);
  expect(revisions[0]).toBe(revisions[1]);
  expect(cell.get()).not.toBe(initial);
  expect(cell.get().snapshot).toBe(snapshot);
  expect(workerStale(snapshot)).toBe(true);
  stopA();
  stopB();
  expect(vi.getTimerCount()).toBe(0);
});

it('fresh idle/no-current with actual global pause stays paused, not offline; sync error visible', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now + 2000);
  expect(instanceViews(snapshot).map((i) => [i.provider, i.status, i.statusText, i.ready])).toEqual([
    ['nvidia', 'paused', 'Пауза', false],
    ['sybil', 'paused', 'Пауза', false],
  ]);
  const html = render(snapshot);
  expect(html.match(/data-state="paused"/g)).toHaveLength(2);
  expect(html.match(/Сверка очереди/g)).toHaveLength(1);
  expect(html).not.toContain('Нет свежего снимка');
  expect(html).not.toContain('Нет связи');
  expect(
    instanceViews({
      ...snapshot,
      instances: [
        { ...first, status: 'idle' },
        { ...second, status: 'idle' },
      ],
    }).every((i) => i.status === 'paused'),
  ).toBe(true);
});

it('stale is explicitly historical, whereas fresh executor offline is actual published status', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now + WORKER_STALE_MS + 1);
  const stale = render(snapshot);
  expect(stale.match(/Нет свежих данных/g)).toHaveLength(2);
  expect(stale.match(/Нет свежего снимка воркера/g)).toHaveLength(1);
  vi.setSystemTime(now + 100);
  const offline = render({
    ...snapshot,
    paused: false,
    syncError: null,
    instances: [
      { ...first, status: 'offline' },
      { ...second, status: 'idle' },
    ],
  });
  expect(offline).toContain('Нет связи');
  expect(offline).not.toContain('Нет свежих данных');
});

it('held supervisor slot is neutral, exact runner terminal evidence is reconciliation, global cause only once', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now + 2000);
  const current = {
    devId: 1186,
    queueId: 'held-attempt',
    status: 'running',
    startedAt: now,
    createdAt: now,
    attempts: 1,
  };
  const held: WorkerSnapshot = {
    ...snapshot,
    error: 'Инженерная очередь удержана до сверки миграции',
    syncError: 'Инженерная очередь удержана до сверки миграции',
    instances: [first, { ...second, status: 'busy', current: { devId: 1186, queueId: 'held-attempt' } }],
    currentByExecutor: { main: null, freellmapi: current },
  };
  const unconfirmed = render(held);
  expect(unconfirmed).toContain('data-state="occupied"');
  expect(unconfirmed).toContain('Задача закреплена');
  expect(unconfirmed.match(/Инженерная очередь удержана до сверки миграции\./g)).toHaveLength(1);
  expect(unconfirmed.match(/Воркер на паузе — новые задачи не запускаются/g)).toHaveLength(1);
  expect(unconfirmed).not.toContain('data-state="busy"');
  const terminal = { ...current, progress: { state: 'done', updatedAt: now + 1000 } };
  const completed = render({ ...held, currentByExecutor: { main: null, freellmapi: terminal } });
  expect(completed).toContain('data-state="reconciling"');
  expect(completed).toContain('итог не подтверждён');
  expect(
    render({ ...held, currentByExecutor: { main: null, freellmapi: { ...terminal, queueId: 'wrong' } } }),
  ).toContain('data-state="occupied"');
  expect(
    render({
      ...held,
      currentByExecutor: {
        main: null,
        freellmapi: { ...current, progress: { state: 'running', updatedAt: now + 1000 } },
      },
    }),
  ).toContain('data-state="busy"');
});

it('mismatched scoped current never supplies progress/details nor global running, held progress has no animated shim', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now + 2000);
  const mismatch = {
    devId: 99,
    queueId: 'wrong',
    createdAt: now,
    startedAt: now,
    attempts: 1,
    status: 'running',
    progress: { state: 'running', updatedAt: now + 1000, steps: 2 },
  };
  const reserved = { ...second, status: 'busy' as const, current: { devId: 1186, queueId: 'held-attempt' } };
  const held: WorkerSnapshot = {
    ...snapshot,
    error: null,
    syncError: null,
    instances: [first, reserved],
    currentByExecutor: { main: null, freellmapi: mismatch },
  };
  expect(executorScope(held, reserved)).toMatchObject({ current: null, taskId: 1186, queueId: 'held-attempt' });
  expect(workerExecutionStatus(held, false).state).toBe('warning');
  expect(
    renderToStaticMarkup(<WorkerProgressBar progress={mismatch.progress} activityConfirmed={false} />),
  ).not.toContain('data-state="running"');
  expect(renderToStaticMarkup(<WorkerProgressBar progress={mismatch.progress} activityConfirmed={true} />)).toContain(
    'data-state="running"',
  );
  expect(renderToStaticMarkup(<WorkerProgressBar progress={{ state: 'done' }} activityConfirmed={false} />)).toContain(
    'Итог задачи не подтверждён',
  );
});
