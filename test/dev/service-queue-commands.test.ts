import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import {
  canQueueAction,
  commandProject,
  makeQueueCommand,
  moveQueue,
  parseQueueCapabilities,
  queueEntry,
  queueStamp,
  reorderProject,
  validateQueueReceipt,
  type QueueCapabilities,
  type QueueReceipt,
} from '../../src/pages/dev/model/serviceQueueCommands';
const full: QueueCapabilities = {
  apiVersion: 'task-service/v1',
  projects: null,
  globalReorder: true,
  batchEnqueue: true,
  actions: ['enqueue', 'requeue', 'withdraw', 'reorder'],
};
const a = { id: 'tfc:pack/pack:1', project: 'scripts', queueGeneration: 2, rev: 3, queuedAt: 100 };
const b = { id: 'tfc:pack/pack:2', project: null, queueGeneration: 1, rev: 9, queuedAt: 101 };
it('global reorder retains every row, including unassigned; legacy scoped policy cannot omit a row', () => {
  expect(reorderProject(full, [a, b])).toBe('*');
  expect(reorderProject({ ...full, projects: ['scripts'], globalReorder: false }, [a, b])).toBeNull();
  const next = moveQueue([a, b], b.id, a.id);
  expect(next).toEqual([b, a]);
  expect(makeQueueCommand('reorder', '*', next).tasks).toEqual([queueEntry(b), queueEntry(a)]);
  expect(queueStamp(next)).not.toBe(queueStamp([a, b]));
  expect(queueStamp([a, b])).not.toBe(queueStamp([{ ...a, rev: 4 }, b]));
});
it('validates actual eligibility and CAS input', () => {
  expect(canQueueAction(full, 'withdraw', null)).toBe(true);
  expect(canQueueAction(full, 'enqueue', null)).toBe(false);
  expect(commandProject(full, 'scripts')).toBe('*');
  expect(() => queueEntry({ ...a, _queueGeneration: 999 })).toThrow();
  expect(() => makeQueueCommand('reorder', '*', [a, a])).toThrow();
  expect(() => parseQueueCapabilities({ ...full, actions: ['transfer'] })).toThrow();
});
it('requires bound receipt, supports replay of exact request, checks outcome and generation', () => {
  const cmd = makeQueueCommand('requeue', '*', [a]);
  const receipt: QueueReceipt = {
    action: 'requeue',
    project: '*',
    commandId: cmd.commandId,
    actor: 'admin',
    replayed: true,
    tasks: [{ id: a.id, rev: 4, queueGeneration: 3, status: 'queued', queuedAt: 123, workerMayTake: true }],
  };
  expect(validateQueueReceipt(cmd, receipt)).toEqual(receipt);
  expect(() => validateQueueReceipt(cmd, { ...receipt, commandId: 'foreign' })).toThrow();
  expect(() =>
    validateQueueReceipt(cmd, { ...receipt, tasks: [{ ...receipt.tasks[0], queueGeneration: 2 }] }),
  ).toThrow();
});
const read = vi.fn();
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_OCW_API_URL', 'https://ocw.invalid');
  vi.doMock('@/shared/api', () => ({
    authReady: Promise.resolve(),
    appCheck: {},
    auth: { currentUser: { getIdToken: async () => 'admin' } },
    PACK_SERVER_URL: 'https://pack.invalid',
  }));
  vi.doMock('firebase/app-check', () => ({ getToken: async () => ({ token: 'check' }) }));
  vi.stubGlobal('fetch', read);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  read.mockReset();
  vi.doUnmock('@/shared/api');
  vi.doUnmock('firebase/app-check');
  vi.resetModules();
});
it('capability and command use only direct OCW, with Firebase and AppCheck; lost response is not re-sent', async () => {
  const { serviceQueueCapabilities, serviceQueueCommand } = await import('../../src/pages/dev/model/api');
  read.mockResolvedValueOnce(Response.json(full));
  expect(await serviceQueueCapabilities()).toEqual(full);
  const cmd = makeQueueCommand('withdraw', '*', [a]);
  const result = {
    commandId: cmd.commandId,
    action: cmd.action,
    project: cmd.project,
    actor: 'admin',
    replayed: true,
    tasks: [{ id: a.id, rev: 4, queueGeneration: 2, status: 'todo', queuedAt: null, workerMayTake: false }],
  };
  read.mockRejectedValueOnce(Error('lost'));
  await expect(serviceQueueCommand(cmd)).rejects.toMatchObject({ status: 0 });
  expect(read).toHaveBeenCalledTimes(2);
  read.mockResolvedValueOnce(Response.json(result));
  expect(await serviceQueueCommand(cmd)).toEqual(result);
  expect(read.mock.calls.map(([url]) => url)).toEqual([
    'https://ocw.invalid/tasks/queue/capabilities',
    'https://ocw.invalid/tasks/queue/commands',
    'https://ocw.invalid/tasks/queue/commands',
  ]);
  expect(read.mock.calls[1][1]).toMatchObject({
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    body: JSON.stringify(cmd),
    headers: { Authorization: 'Bearer admin', 'X-Firebase-AppCheck': 'check' },
  });
  expect(read.mock.calls[2][1].body).toBe(read.mock.calls[1][1].body);
});
