import { expect, it, vi } from 'vitest';
import type { WorkerSnapshot } from '../../src/pages/dev/model/api';
const stub = vi.hoisted(() => ({ get: vi.fn(), request: vi.fn(), render: vi.fn(), cleanup: () => {} }));
vi.mock('react', () => ({
  useSyncExternalStore: (subscribe: (listener: () => void) => () => void, getSnapshot: () => unknown) => {
    stub.cleanup = subscribe(() => stub.render(getSnapshot()));
    const state = getSnapshot();
    stub.render(state);
    return state;
  },
}));
vi.mock('../../src/pages/dev/model/api', () => ({
  devApi: { workerSnapshot: stub.get },
  headers: async () => ({}),
  workerCall: stub.request,
}));
vi.mock('@/shared/api', () => import('../../src/shared/api/eventStream'));
it('сверяет GET и события, подтверждает паузу и снятие в общем кеше и восстанавливает поток', async () => {
  vi.useFakeTimers();
  vi.stubEnv('VITE_OCW_API_URL', 'https://ocw.invalid');
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: vi.fn(), removeEventListener: vi.fn() });
  const snap = (stateVersion: number, paused = false) =>
    ({ stateVersion, workerEpoch: 1, publishedAt: 100, paused, manualPaused: paused }) as WorkerSnapshot;
  const stream = vi.fn(
    async () =>
      new Response(
        'event: session\ndata: ' +
          JSON.stringify({ worker: snap(99) }) +
          '\n\nevent: snapshot\ndata: ' +
          JSON.stringify({ worker: snap(2) }) +
          '\n\n',
      ),
  );
  vi.stubGlobal('fetch', stream);
  try {
    const { useWorkerSnapshot, controlWorker } = await import('../../src/pages/dev/model/useWorkerSnapshot');
    const current = () => stub.render.mock.lastCall?.[0].snapshot;
    let finish!: (s: WorkerSnapshot) => void;
    stub.get
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue(snap(6));
    useWorkerSnapshot();
    await vi.advanceTimersByTimeAsync(1);
    expect(current().stateVersion).toBe(2);
    finish(snap(3));
    await vi.advanceTimersByTimeAsync(1);
    expect(current().stateVersion).toBe(3);
    stub.request.mockImplementation(async (_method, path, { commandId, expectedStateVersion }) => ({
      commandId,
      state: 'applied',
      stateVersion: expectedStateVersion + 1,
      result: { workerEpoch: 1, executorId: '', paused: path === 'worker/pause' },
    }));
    const first = controlWorker(current(), true);
    await expect(controlWorker(current(), true)).rejects.toThrow('уже выполняется');
    await first;
    expect(current().paused).toBe(true);
    await expect(controlWorker(snap(3), false)).rejects.toThrow('уже изменилось');
    await controlWorker(current(), false);
    expect(current()).toMatchObject({ paused: false, stateVersion: 5 });
    expect(stub.request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(stream).toHaveBeenCalledTimes(2);
    expect(stream).toHaveBeenCalledWith(
      'https://ocw.invalid/dev/worker/events',
      expect.objectContaining({ redirect: 'error' }),
    );
    expect(current().stateVersion).toBe(6);
  } finally {
    stub.cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
