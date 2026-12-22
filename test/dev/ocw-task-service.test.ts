import { afterEach, beforeEach, it, expect, vi } from 'vitest';
const task = {
  id: 'tfc:a/b:22',
  _externalDevId: 22,
  title: 'Задача',
  state: 'queued',
  rev: 5,
  executor: 'desktop',
  project: 'demo',
};
const apiVersion = 'task-service/v1';
const read = vi.fn();
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_OCW_API_URL', 'https://ocw.invalid');
  vi.doMock('@/shared/api', () => ({
    authReady: Promise.resolve(),
    appCheck: {},
    auth: { currentUser: { getIdToken: async () => 'player' } },
    PACK_SERVER_URL: 'https://pack.invalid',
  }));
  vi.doMock('firebase/app-check', () => ({ getToken: async () => ({ token: 'check' }) }));
  vi.stubGlobal('fetch', read);
});
afterEach(() => {
  for (const [url, opts] of read.mock.calls) {
    expect(url.startsWith('https://ocw.invalid/tasks')).toBe(true);
    expect(opts).toMatchObject({
      method: 'GET',
      redirect: 'error',
      cache: 'no-store',
      headers: { Authorization: 'Bearer player', 'X-Firebase-AppCheck': 'check' },
    });
  }
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  read.mockReset();
  vi.doUnmock('@/shared/api');
  vi.doUnmock('firebase/app-check');
  vi.resetModules();
});
it('сохраняет порядок источника, текстовые ссылки и внешний номер отдельно', async () => {
  const { serviceQueue, listWorkerTasks, serviceDetail } = await import('../../src/pages/dev/model/api');
  const opaque = { ...task, id: 'job-5', _externalDevId: undefined };
  const tasks = [task, opaque, { ...task, id: '2', _externalDevId: undefined }];
  read
    .mockResolvedValueOnce(Response.json({ apiVersion, tasks }))
    .mockResolvedValueOnce(Response.json({ apiVersion, tasks }))
    .mockResolvedValueOnce(Response.json({ apiVersion, ...task, notes: [] }));
  expect(await serviceQueue()).toEqual({ rows: tasks, numbers: null });
  expect((await listWorkerTasks()).tasks[0]).toMatchObject({ id: 22, serviceRef: task.id, assignee: 'desktop' });
  expect((await serviceDetail(task.id)).id).toBe(task.id);
  expect(read.mock.calls.map(([url]) => new URL(url).pathname + new URL(url).search)).toEqual([
    '/tasks?state=queued&sort=queued_at',
    '/tasks',
    '/tasks/tfc%3Aa%2Fb%3A22',
  ]);
});
it('не подменяет ошибку источника пустой очередью и не повторяет запрос в Pack', async () => {
  const { serviceQueue } = await import('../../src/pages/dev/model/api');
  for (const status of [401, 403, 409, 503]) {
    read.mockResolvedValueOnce(Response.json({}, { status }));
    await expect(serviceQueue()).rejects.toMatchObject({ status });
  }
  expect(read).toHaveBeenCalledTimes(4);
});
it('не связывает чужую карточку, спецмаршрут или противоречивый список', async () => {
  const { serviceDetail, serviceQueue } = await import('../../src/pages/dev/model/api');
  for (const id of ['', '.', '..', 'capabilities']) await expect(serviceDetail(id)).rejects.toThrow();
  expect(read).not.toHaveBeenCalled();
  read.mockResolvedValueOnce(Response.json({ apiVersion, ...task, id: 'other' }));
  await expect(serviceDetail(task.id)).rejects.toThrow();
  for (const tasks of [[task, task], [{ ...task, state: 'open' }], [{ ...task, executor: {} }]]) {
    read.mockResolvedValueOnce(Response.json({ apiVersion, tasks }));
    await expect(serviceQueue()).rejects.toThrow();
  }
});
