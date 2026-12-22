import { describe, it, expect, vi } from 'vitest';
import { ocwOrigin, projectTasks, newerSnapshot, sendControl, type ServiceTask } from '../../src/pages/dev/model/ocw';
import type { WorkerSnapshot } from '../../src/pages/dev/model/api';
const snapshot = (stateVersion: number, publishedAt = 1) =>
  ({ stateVersion, publishedAt, workerEpoch: 1 }) as WorkerSnapshot;
describe('Прямой клиент OCW', () => {
  it('не включает Pack при ошибке адреса', () => {
    expect(ocwOrigin()).toBeNull();
    expect(ocwOrigin('https://ocw.example/')).toBe('https://ocw.example');
    expect(ocwOrigin('http://127.0.0.1:8080')).toBe('http://127.0.0.1:8080');
    for (const url of ['http://ocw.example', 'https://user:pass@ocw.example', 'https://ocw.example/dev'])
      expect(() => ocwOrigin(url)).toThrow();
  });
  it('отбрасывает запоздавшие данные, включая пустой снимок после подтверждения', () => {
    expect(newerSnapshot(snapshot(7), snapshot(6, 200))).toBe(false);
    expect(newerSnapshot(snapshot(7, 3), snapshot(7))).toBe(false);
    expect(newerSnapshot({ ...snapshot(7), workerEpoch: 3 }, { ...snapshot(8), workerEpoch: 2 })).toBe(false);
    expect(newerSnapshot({ ...snapshot(7), workerEpoch: 3 }, { ...snapshot(1), workerEpoch: 4 })).toBe(true);
    expect(newerSnapshot(snapshot(7), null)).toBe(false);
    expect(newerSnapshot(snapshot(7), snapshot(8))).toBe(true);
  });
  it('без безопасной положительной эпохи снимок и отправка запрещены', async () => {
    const request = vi.fn();
    for (const workerEpoch of [undefined, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      const invalid = { ...snapshot(7), workerEpoch };
      expect(newerSnapshot(null, invalid)).toBe(false);
      await expect(sendControl(request, invalid, true)).rejects.toThrow('эпохой');
    }
    expect(request).not.toHaveBeenCalled();
  });
  it('сверяет команду по ID без повторной отправки после потери ответа', async () => {
    let id = '';
    const request = vi.fn(async (method: string, path: string, body?: object) => {
      if (method === 'POST') {
        expect(path).toBe('worker/executors/main/pause');
        expect(body).toMatchObject({ expectedStateVersion: 7, expectedWorkerEpoch: 1 });
        id = (body as { commandId: string }).commandId;
        throw new Error('timeout');
      }
      expect(path).toBe('worker/commands/' + id);
      if (request.mock.calls.length === 2) throw Object.assign(new Error(), { status: 503 });
      return {
        commandId: id,
        state: 'applied',
        stateVersion: 8,
        result: { workerEpoch: 1, executorId: 'main', paused: true },
      };
    });
    await expect(sendControl(request, snapshot(7), true, 'main')).resolves.toMatchObject({
      paused: true,
      stateVersion: 8,
    });
    expect(request).toHaveBeenCalledTimes(3);
  });
  it('проверяет адресата, ID и версию', async () => {
    for (const patch of [
      { commandId: 'wrong' },
      { stateVersion: 3 },
      { result: { workerEpoch: 2, executorId: '', paused: true } },
      { result: { executorId: '', paused: true } },
      { result: { workerEpoch: 1, executorId: '', paused: true, stateVersion: 9 } },
      { state: 'failed' },
      { result: { workerEpoch: 1, executorId: 'main', paused: true } },
    ]) {
      await expect(
        sendControl(
          async (_method, _path, body) => ({
            commandId: (body as { commandId: string }).commandId,
            state: 'applied',
            stateVersion: 8,
            result: { workerEpoch: 1, executorId: '', paused: true },
            ...patch,
          }),
          snapshot(7),
          true,
        ),
      ).rejects.toThrow();
    }
  });
  it('различает снятие ручной паузы и действующие ограничения', async () => {
    await expect(
      sendControl(
        async (_method, path, body) => {
          expect(path).toBe('worker/resume');
          return {
            commandId: (body as { commandId: string }).commandId,
            state: 'applied',
            stateVersion: 8,
            result: { workerEpoch: 1, executorId: '', paused: true, manualPaused: false },
          };
        },
        snapshot(7),
        false,
      ),
    ).resolves.toMatchObject({ paused: true, manualPaused: false });
  });
  it('сохраняет состояния и поколение очереди из адаптера трекера', () => {
    const tasks = ['review', 'dropped', 'finished', 'in-progress'].map(
      (state, i) =>
        ({ state, id: 'tfc:pack/pack:' + (i + 1), _externalDevId: i + 1, queueGeneration: 141 }) as ServiceTask,
    );
    const projected = projectTasks({ apiVersion: 'task-service/v1', tasks });
    expect(projected.tasks.map((t) => t.status)).toEqual(['review', 'dropped', 'done', 'doing']);
    expect(projected.tasks[0].queueGeneration).toBe(141);
  });
  it('не приписывает непрозрачный ID чужой сессии', () => {
    const data = {
      apiVersion: 'task-service/v1',
      tasks: [
        { id: 'tfc:pack/p:55', _externalDevId: 55, state: 'queued' },
        { id: 'deadbeef', state: 'open' },
      ] as ServiceTask[],
    };
    const { tasks, native } = projectTasks(data);
    expect(tasks).toMatchObject([{ id: 55, status: 'queued' }]);
    expect(native).toMatchObject([{ id: 'deadbeef' }]);
    expect(() => projectTasks({ ...data, tasks: [...data.tasks, data.tasks[0]] })).toThrow();
  });
});
describe('Маршрутизация панели', () => {
  it('ходит только на выбранный origin с токенами сайта и не переходит на Pack при сбое', async () => {
    vi.stubEnv('VITE_OCW_API_URL', 'https://ocw.example');
    vi.resetModules();
    vi.doMock('@/shared/api', () => ({
      authReady: Promise.resolve(),
      appCheck: {},
      auth: { currentUser: { getIdToken: async () => 'id' } },
      PACK_SERVER_URL: 'https://pack.example',
    }));
    vi.doMock('firebase/app-check', () => ({ getToken: async () => ({ token: 'check' }) }));
    const fetcher = vi.fn(async (url: string, options: RequestInit) => {
      expect(options.headers).toMatchObject({ Authorization: 'Bearer id', 'X-Firebase-AppCheck': 'check' });
      if (url.endsWith('/stats')) return Response.json({ stats: [{ model: 'm' }] });
      if (url.endsWith('/tasks')) return Response.json({ tasks: [], apiVersion: 'task-service/v1' });
      return Response.json({ error: 'failed' }, { status: 503 });
    });
    vi.stubGlobal('fetch', fetcher);
    try {
      const { devApi, listWorkerTasks, WORKER_BASE } = await import('../../src/pages/dev/model/api');
      expect(WORKER_BASE).toBe('https://ocw.example');
      await expect(listWorkerTasks()).resolves.toMatchObject({ tasks: [] });
      for (const request of [
        () => devApi.workerSnapshot(),
        () => devApi.sessions(6),
        () => devApi.session(6, 'a#1'),

        () => devApi.requestLog(6),
      ]) {
        await expect(request()).rejects.toMatchObject({ status: 503 });
      }
      await expect(devApi.workerStats()).resolves.toEqual([{ model: 'm' }]);
      expect(fetcher.mock.calls.map(([url]) => url)).toEqual(
        ['/tasks', '/dev/worker', '/dev/sessions/6', '/dev/sessions/6/a%231?v=2', '/dev/session/log', '/dev/stats'].map(
          (p) => 'https://ocw.example' + p,
        ),
      );
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      vi.doUnmock('@/shared/api');
      vi.doUnmock('firebase/app-check');
      vi.resetModules();
    }
  });
});
