import { expect, it, vi } from 'vitest';
import type { WorkerSnapshot } from '../../src/pages/dev/model/api';
import { instanceViews } from '../../src/pages/dev/model/agents';
import { buildServiceViews } from '../../src/pages/dev/model/services';

it('Два исполнителя одного провайдера сохраняют свои задачи и модели', () => {
  const ids = ['main', 'freellmapi'];
  const active = ids.map((queueId, slot) => ({
    queueId,
    slot,
    provider: 'nvidia',
    devId: slot + 1,
    model: 'nvidia/m' + slot,
    status: 'running',
    startedAt: 1,
    reason: null,
    tier: null,
  }));
  const snapshot = {
    publishedAt: Date.now(),
    instances: ids.map((id, i) => ({
      id,
      name: id,
      role: i ? 'test' : 'primary',
      provider: 'nvidia',
      status: 'busy',
      current: { devId: i + 1, queueId: id },
      queueLen: 0,
    })),
    activeByExecutor: Object.fromEntries(ids.map((id, i) => [id, active[i]])),
    activeByProvider: { nvidia: null },
  } as WorkerSnapshot;
  expect(instanceViews(snapshot).map((i) => i.model)).toEqual(['nvidia/m0', 'nvidia/m1']);
  const agents = buildServiceViews(snapshot, []).filter((s) => s.kind === 'agent');
  expect(agents.map((s) => s.lastRun?.devId)).toEqual([1, 2]);
  expect(new Set(agents.map((s) => s.serviceId)).size).toBe(2);
  snapshot.activeByExecutor!.freellmapi = null;
  snapshot.activeByProvider!.nvidia = active[1];
  expect(instanceViews(snapshot)[1].model).toBeNull();
  expect(buildServiceViews(snapshot, []).filter((s) => s.kind === 'agent')).toHaveLength(1);
});
vi.mock('../../src/pages/dev/model/useWorkerSnapshot', () => ({ workerStale: () => false }));
