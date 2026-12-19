import { type WorkerModelStatus } from '@/pages/dev/model/api';
import { formatWorkerError } from '@/shared/ui/WorkerError/workerError';
import { fmtSince } from '@/pages/dev/model/workerFormat';
import { WorkerErrorDetail } from '@/shared/ui';
import { cx } from '@/shared/lib';
import styles from './ModelAvailabilityCell.module.css';

/** Данные одной модели, suficientes для ячейки доступности. */
export interface ModelAvailabilityData {
  status: WorkerModelStatus | null;
  reason: string | null;
  enabled: boolean;
  checkedAt?: number | null;
  durationMs?: number | null;
}

/** Ячейка «Доступность» модели в таблице шлюзов: короткая причина без раздувания строки
 * и иконка «Подробности» с hover/focus/tap. Переиспользует общий форматтер ошибок. */
export function ModelAvailabilityCell({ data }: { data: ModelAvailabilityData }) {
  const { status, reason, enabled, checkedAt, durationMs } = data;
  const error = formatWorkerError(reason ?? null);

  let label: string;
  switch (status) {
    case 'available':
      label = 'Доступна';
      break;
    case 'unavailable':
      label = 'Недоступна';
      break;
    case 'unverified':
      label = 'Не проверена';
      break;
    case 'disabled':
      label = 'Провайдер выключен';
      break;
    case 'unsupported':
      label = 'Нет в каталоге';
      break;
    default:
      label = enabled ? 'Доступна' : 'Отключена';
      break;
  }

  const tone =
    error && error.httpStatus != null
      ? 'bad'
      : status === 'available'
        ? 'ok'
        : status === 'unavailable'
          ? 'bad'
          : 'unknown';

  // Причина показываем только если это техническая ошибка (HTTP-статус или маркер категории),
  // а не просто уточнение статуса. Иначе строка не раздувается лишним текстом.
  const showReason = Boolean(error && (error.httpStatus != null || error.category !== 'unknown'));
  const badgeText = showReason && error ? error.message : label;

  return (
    <td className={styles.cell} data-tone={tone}>
      <span className={cx(styles.badge, tone === 'ok' ? styles.badgeOk : tone === 'bad' ? styles.badgeBad : null)}>
        {badgeText}
      </span>
      {showReason && error && <WorkerErrorDetail error={error} compact />}
      {!showReason && reason && <span className={styles.reason}>{reason}</span>}
      {checkedAt != null && <span className={styles.meta}>проверено {fmtSince(checkedAt)} назад</span>}
      {durationMs != null && <span className={styles.meta}>{durationMs} мс</span>}
    </td>
  );
}
