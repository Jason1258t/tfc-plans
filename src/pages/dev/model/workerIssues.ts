import type { WorkerSnapshot } from './api';
import { formatWorkerError } from '@/shared/ui/WorkerError/workerError';

const knownHolds: Record<string, string> = {
  'Очередь supervisor удержана до сверки': 'Очередь supervisor удержана до сверки.',
  'Инженерная очередь удержана до сверки миграции': 'Инженерная очередь удержана до сверки миграции.',
};

export function workerIssues(snapshot: WorkerSnapshot, stale: boolean) {
  if (stale) return [];
  const sources = [
    { label: 'Ошибка воркера', raw: snapshot.error },
    { label: 'Сверка очереди', raw: snapshot.syncError },
  ];
  const seen = new Set<string>();
  return sources.flatMap(({ label, raw }) => {
    if (!raw || seen.has(raw)) return [];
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
