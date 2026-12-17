import type { WorkerFreellmapi, WorkerFreellmapiQuota } from './api';

/** Квота сохраняет неизвестный резерв старого снимка вместо вымышленного нуля. */
export type FreellmapiQuota = Omit<WorkerFreellmapiQuota, 'reservedTokens'> & { reservedTokens: number | null };

/** Новый объект квоты имеет приоритет; старые снимки содержат те же сведения плоскими полями. */
export function quotaOf(fl: WorkerFreellmapi): FreellmapiQuota {
  if (fl.quota) return fl.quota;
  return {
    limit: fl.limit ?? null,
    reservedTokens: fl.reservedTokens ?? null,
    remaining: fl.remaining ?? null,
    unknownRemaining: fl.unknownRemaining ?? fl.limit == null,
  };
}
