import type { WorkerSnapshot } from './api';
import { formatWorkerError } from '@/shared/ui/WorkerError/workerError';
import { canonicalQueueView, LEGACY_MIGRATION_SYNC_ERROR } from './queueSync';

const knownHolds: Record<string, string> = {
  'Очередь supervisor удержана до сверки': 'Очередь supervisor удержана до сверки.',
  'Инженерная очередь удержана до сверки миграции': 'Инженерная очередь удержана до сверки миграции.',
};

export function workerIssues(
  snapshot: WorkerSnapshot,
  stale: boolean,
  queue: number[] | null = null,
  now = Date.now(),
) {
  if (stale) return [];
  const canonical = canonicalQueueView(snapshot, queue, { now });
  const sources = [
    { label: 'Ошибка воркера', raw: snapshot.error, suppressed: false },
    {
      label: 'Сверка очереди',
      raw: snapshot.syncError,
      suppressed: canonical.suppressLegacySyncError && snapshot.syncError === LEGACY_MIGRATION_SYNC_ERROR,
    },
  ];
  const seen = new Set<string>();
  return sources.flatMap(({ label, raw, suppressed }) => {
    if (!raw || suppressed || seen.has(raw)) return [];
    seen.add(raw);
    const error = formatWorkerError(raw, snapshot.publishedAt);
    if (!error) return [];
    if (Object.hasOwn(knownHolds, raw)) {
      error.message = knownHolds[raw];
      error.nextStep = 'Дождитесь подтверждённой сверки. Повторный запуск не требуется.';
    }
    return [{ label, error }];
  });
}
