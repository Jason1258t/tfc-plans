import { describe, expect, it, vi } from 'vitest';
import { modelCatalog, workerCatalogModels, workerModelProbe } from '../../src/pages/dev/model/api';
import type { WorkerModel, WorkerSnapshot } from '../../src/pages/dev/model/api';
import { modelDetail } from '../../src/pages/dev/model/models';

vi.mock('@/shared/api', () => ({ PACK_SERVER_URL: '' }));

const checkedAt = 1_798_000_000_000;
const unverified: WorkerModel = {
  id: 'vendor/unverified',
  name: 'unverified',
  provider: 'nvidia',
  tier: 'S',
  enabled: false,
  status: 'unverified',
};
const measured: WorkerModel = {
  ...unverified,
  id: 'vendor/measured',
  status: 'available',
  enabled: true,
  offered: ['nvidia', 'freellmapi'],
  probeProvider: 'nvidia',
  checkedAt,
  durationMs: 825.55,
};

describe('контрольный запрос модели', () => {
  it('не переносит время, длительность и статус на другой маршрут', () => {
    const [main, alternate] = workerCatalogModels([measured]);
    expect(workerModelProbe(main)).toEqual({ checkedAt, durationMs: 825.55 });
    expect(alternate).toMatchObject({
      provider: 'freellmapi',
      status: 'unverified',
      checkedAt: null,
      durationMs: null,
    });
    expect(workerModelProbe(alternate)).toEqual({ checkedAt: null, durationMs: null });
  });

  it('не показывает недостоверное время проверки или некорректную длительность', () => {
    expect(workerModelProbe({ ...unverified, checkedAt, durationMs: 1 })).toEqual({
      checkedAt: null,
      durationMs: null,
    });
    expect(workerModelProbe({ ...measured, checkedAt: null })).toEqual({ checkedAt: null, durationMs: null });
    expect(workerModelProbe({ ...measured, durationMs: -1 })).toEqual({ checkedAt, durationMs: null });
    expect(workerModelProbe({ ...measured, durationMs: Infinity })).toEqual({ checkedAt, durationMs: null });
    expect(workerModelProbe({ ...measured, status: 'unavailable', durationMs: 0 })).toEqual({
      checkedAt,
      durationMs: 0,
    });
  });

  it('не подменяет запрос статистикой попыток или временем общего обновления снимка', async () => {
    const stats = [{ model: unverified.id, attempts: 2, completed: 1, failed: 1, durationMs: 2_883_875 }];
    const snapshot = { models: [unverified, measured], stats, availability: { checkedAt } } as WorkerSnapshot;
    const [row] = await modelCatalog(snapshot);
    expect(row).toMatchObject({
      speedMsPerAttempt: 1_441_937.5,
      source: { checkedAt },
      probe: { checkedAt: null, durationMs: null },
    });
    expect(modelDetail(snapshot, snapshot.stats ?? [], 'nvidia', unverified.id)).toMatchObject({
      speedMsPerAttempt: 1_441_937.5,
      probe: { checkedAt: null, durationMs: null },
    });
  });
});
