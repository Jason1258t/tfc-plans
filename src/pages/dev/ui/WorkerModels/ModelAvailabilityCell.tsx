import { type WorkerModelStatus } from '@/pages/dev/model/api';
import { formatWorkerError } from '@/shared/ui/WorkerError/workerError';
import { fmtSince } from '@/pages/dev/model/workerFormat';
import { WorkerErrorDetail, tooltipHandlers } from '@/shared/ui';
import { cx } from '@/shared/lib';
import styles from './ModelAvailabilityCell.module.css';

/** Данные одной модели, достаточные для ячейки доступности. */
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
  return (
    <td className={styles.cell}>
      <ModelAvailability data={data} />
    </td>
  );
}

export function ModelAvailability({ data }: { data: ModelAvailabilityData }) {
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
      label = enabled ? 'Не проверена' : 'Отключена';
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

  const errorReason = Boolean(error && (error.httpStatus != null || error.category !== 'unknown'));
  const checkAge = fmtSince(checkedAt);
  const reasonDetails = error?.safeDetails;
  const explainOnHover = !errorReason && reasonDetails ? tooltipHandlers(reasonDetails) : undefined;

  return (
    <div data-tone={tone}>
      <div className={styles.content}>
        <span className={cx(styles.badge, tone === 'ok' ? styles.badgeOk : tone === 'bad' ? styles.badgeBad : null)}>
          {status === 'unavailable' && errorReason && error ? error.message : label}
        </span>
        {errorReason && error && <WorkerErrorDetail error={error} compact />}
      </div>
      {!errorReason && reasonDetails && (
        <details className={styles.details}>
          <summary {...explainOnHover}>Причина</summary>
          <div className={styles.reason}>{reasonDetails}</div>
        </details>
      )}
      {checkAge && <span className={styles.meta}>Проверено {checkAge} назад</span>}
      {durationMs != null && checkAge && <span className={styles.meta}>Запрос: {Math.round(durationMs)} мс</span>}
    </div>
  );
}
