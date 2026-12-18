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

/** Админка появляется только при явно настроенном HTTPS-адресе без данных для входа. */
export function freellmapiAdminUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash ? url.href : null;
  } catch {
    return null;
  }
}

export interface FreellmapiAdminConfig {
  url: string;
  recoveryCommand: string | null;
}

export function freellmapiAdminConfig(value: unknown): FreellmapiAdminConfig | null {
  if (!value || typeof value !== 'object') return null;
  const fields = value as Record<string, unknown>;
  const url = freellmapiAdminUrl(typeof fields.url === 'string' ? fields.url : undefined);
  if (!url) return null;
  const command = typeof fields.recoveryCommand === 'string' ? fields.recoveryCommand.trim() : '';
  return {
    url,
    recoveryCommand: command && command.length <= 512 && !/[\x00-\x1f\x7f]/.test(command) ? command : null,
  };
}
