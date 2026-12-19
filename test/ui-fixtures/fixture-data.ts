import type { WorkerSnapshot } from '../../src/pages/dev/model/api';

export const subjectTime = Date.UTC(2026, 0, 15, 12, 0);
export const snapshot = {
  host: 'Синтетический воркер',
  publishedAt: subjectTime,
  publishedBy: 'fixture',
  version: 'fixture-1.0',
  paused: true,
  current: null,
  waiting: [],
  resources: { availableMiB: 7168, mode: 'normal', memoryUsedMiB: 1536, reason: 'Локальные данные' },
  freellmapi: {
    enabled: true,
    ready: true,
    failed: false,
    checkedAt: subjectTime,
    model: 'fixture/documentation',
    gateways: [],
    limit: 50000,
    remaining: 42000,
    reservedTokens: 2000,
    unknownRemaining: false,
  },
} satisfies WorkerSnapshot;
