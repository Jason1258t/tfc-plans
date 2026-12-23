import { describe, it, expect, vi } from 'vitest';
import type { WorkerActiveAgent, WorkerInstance, WorkerSnapshot } from '../../src/pages/dev/model/api';
import { agentViews, instanceViews } from '../../src/pages/dev/model/agents';
import { executorProvider, scopedInstance, snapshotProviders } from '../../src/pages/dev/model/executorProvider';
import { queueExecutorLabel, transferOptions } from '../../src/pages/dev/model/queueExecutorTransfer';
import { speedProbeDisplay } from '../../src/pages/dev/model/speedProbe';
import { buildServiceViews } from '../../src/pages/dev/model/services';
import { migrationProjection } from '../../src/pages/dev/model/migrationQueue';

vi.mock('../../src/pages/dev/model/useWorkerSnapshot', () => ({ workerStale: () => false }));
const queueId = '00000000-0000-0000-0000-000000000001';
const slot: WorkerInstance = {
  id: 'freellmapi',
  name: 'Второй исполнитель',
  role: 'test',
  provider: 'sybil',
  status: 'idle',
  current: null,
  queueLen: 2,
};
const primary: WorkerInstance = {
  id: 'main',
  name: 'Основной исполнитель',
  role: 'primary',
  provider: 'nvidia',
  status: 'idle',
  current: null,
  queueLen: 0,
};
const active: WorkerActiveAgent = {
  devId: 1183,
  queueId,
  slot: 1,
  provider: 'sybil',
  model: 'sybil/model-a',
  status: 'running',
  startedAt: 1,
  reason: null,
  tier: null,
};
const snap = (extra: Partial<WorkerSnapshot> = {}): WorkerSnapshot => ({
  publishedAt: Date.now(),
  modelReady: true,
  instances: [primary, slot],
  ...extra,
});

describe('actual Sybil route, historical executor protocol identity', () => {
  it('displays one second executor, provider card and queue label without old FreeLLM status', () => {
    const snapshot = snap({ freellmapi: { enabled: false } as WorkerSnapshot['freellmapi'] });
    expect(snapshotProviders(snapshot)).toEqual(['nvidia', 'sybil']);
    expect(executorProvider(snapshot, 'freellmapi')).toBe('sybil');
    expect(instanceViews(snapshot).map((i) => [i.id, i.name, i.provider])).toEqual([
      ['main', 'Основной исполнитель', 'nvidia'],
      ['freellmapi', 'Второй исполнитель · Sybil', 'sybil'],
    ]);
    const provider = agentViews(snapshot).find((p) => p.provider === 'sybil');
    expect(provider?.ready).toBe(true);
    expect(provider?.problems).toEqual([]);
    expect(queueExecutorLabel(snapshot, 'freellmapi')).toContain('Sybil');
    expect(snapshotProviders({ publishedAt: Date.now() })).toEqual(['nvidia', 'freellmapi']);
    expect(queueExecutorLabel({ publishedAt: Date.now() }, 'freellmapi')).toBe('FreeLLMAPI');
  });
  it('uses exact scoped active attempt and rejects unmatched legacy slot', () => {
    const busy = { ...slot, provider: 'freellmapi', status: 'busy' as const, current: { devId: 1183, queueId } };
    const snapshot = snap({
      instances: [primary, busy],
      activeByExecutor: { main: null, freellmapi: active },
      activeByProvider: { freellmapi: null, sybil: active },
    });
    expect(scopedInstance(snapshot, busy).provider).toBe('sybil');
    expect(instanceViews(snapshot)[1].model).toBe('sybil/model-a');
    expect(buildServiceViews(snapshot, []).find((s) => s.serviceId === 'agent:freellmapi')?.name).toBe('Sybil');
    snapshot.activeByExecutor!.freellmapi = { ...active, queueId: 'wrong' };
    expect(scopedInstance(snapshot, busy).provider).toBe('freellmapi');
    expect(instanceViews(snapshot)[1].model).toBeNull();
    snapshot.activeByExecutor!.freellmapi = null;
    expect(instanceViews(snapshot)[1].model).toBeNull();
  });
  it('does not expose Sybil as a new executor ID or display old FreeLLM speed sample', () => {
    const snapshot = snap({
      waiting: [
        {
          queueId,
          devId: 1183,
          queueGeneration: 1,
          queueAssignmentRev: 0,
          requestedExecutorId: 'shared',
          eligibleExecutorIds: ['freellmapi', 'sybil'],
          status: 'pending',
          attempts: 0,
        },
      ],
    });
    const target = transferOptions(
      snapshot,
      { id: 1183, status: 'queued', workerMayTake: true } as Parameters<typeof transferOptions>[1],
      false,
    );
    expect(target.targets).toEqual(['freellmapi']);
    expect(
      transferOptions(
        { ...snapshot, instances: [primary] },
        { id: 1183, status: 'queued', workerMayTake: true } as Parameters<typeof transferOptions>[1],
        false,
      ).targets,
    ).toEqual([]);
    expect(
      speedProbeDisplay({ latestByExecutor: { main: null, freellmapi: null } }, { secondProvider: 'sybil' }).map(
        (r) => r.slot.id,
      ),
    ).toEqual(['main']);
    expect(speedProbeDisplay({ latestByExecutor: { main: null, freellmapi: null } }).map((r) => r.slot.id)).toEqual([
      'main',
      'freellmapi',
    ]);
  });
  it('new route may be known from scoped active slot in an old registry-free snapshot', () => {
    expect(snapshotProviders({ publishedAt: Date.now(), activeByExecutor: { freellmapi: active } })).toEqual([
      'nvidia',
      'sybil',
    ]);
    expect(
      instanceViews({ publishedAt: Date.now(), activeByExecutor: { freellmapi: active } }).map((x) => x.id),
    ).toEqual(['nvidia', 'freellmapi']);
    expect(
      buildServiceViews({ publishedAt: Date.now(), activeByExecutor: { freellmapi: active } }, []).map(
        (s) => s.serviceId,
      ),
    ).toEqual(['agent:freellmapi']);
    expect(snapshotProviders({ publishedAt: Date.now(), activeByProvider: { sybil: active } })).toEqual([
      'nvidia',
      'freellmapi',
    ]);
  });
  it('shows migration cut as separate held projection and rejects duplicate rows', () => {
    const snapshot = snap({
      migrationQueue: {
        schema: 1,
        globalHold: true,
        cutCreatedAt: 1,
        archivedRecords: 525,
        canonical: [
          {
            devId: 944,
            project: 'tfc-addons',
            generation: 3,
            queueOrder: 0,
            disposition: 'held-global-audit',
            queueId: null,
          },
          { devId: 1078, project: null, generation: 1, queueOrder: 1, disposition: 'held-unassigned', queueId: null },
        ],
      },
    });
    expect(migrationProjection(snapshot)?.rows).toEqual([
      { devId: 944, project: 'tfc-addons', generation: 3, disposition: 'Исторический HOLD' },
      { devId: 1078, project: null, generation: 1, disposition: 'Проект не назначен' },
    ]);
    expect(
      migrationProjection(
        snap({
          migrationQueue: {
            schema: 1,
            globalHold: true,
            cutCreatedAt: 1,
            archivedRecords: 5,
            canonical: [
              { devId: 1, project: null, generation: 1, queueOrder: 0, disposition: 'held-unassigned' },
              { devId: 1, project: null, generation: 1, queueOrder: 1, disposition: 'held-unassigned' },
            ],
          },
        }),
      ),
    ).toBeNull();
  });
});
