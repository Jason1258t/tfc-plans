import { useState } from 'react';
import { CircleHelp } from 'lucide-react';
import { cx } from '@/shared/lib';
import { Button, Modal } from '@/shared/ui';
import { tooltipHandlers } from '@/shared/ui/Tooltip';
import type { WorkerError } from './workerError';
import styles from './WorkerErrorDetail.module.css';

interface WorkerErrorDetailProps {
  /** Распарсённая и санитарно обработанная ошибка. */
  error: WorkerError;
  /** Компактный вид для таблиц: только иконка «Подробности», текст не разворачиваетсяinline. */
  compact?: boolean;
  className?: string;
}

/** Безопасное отображение ошибки воркера: короткая причина + действие и иконка «Подробности». */
export function WorkerErrorDetail({ error, compact = false, className }: WorkerErrorDetailProps) {
  const [open, setOpen] = useState(false);
  const hasDetails = Boolean(error.safeDetails && error.safeDetails.trim());
  const tip = error.safeDetails ? error.safeDetails : null;

  const handlers = tip
    ? tooltipHandlers(
        <div className={styles.tipTitle}>{error.message}</div>,
        <div className={styles.tipSub}>
          {error.nextStep}
          {error.httpStatus != null ? ` (HTTP ${error.httpStatus})` : ''}
        </div>,
      )
    : undefined;

  return (
    <div className={cx(styles.root, className)} role="status" aria-live="polite">
      {!compact && (
        <div className={styles.text}>
          <span className={styles.message}>{error.message}</span>
          <span className={styles.nextStep}>{error.nextStep}</span>
        </div>
      )}
      {hasDetails && (
        <>
          <Button
            size="sm"
            variant="ghost"
            icon
            aria-label="Подробности об ошибке"
            aria-describedby="worker-error-details"
            onClick={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setOpen(true);
              }
            }}
            {...handlers}
          >
            <CircleHelp size={14} />
          </Button>
          {open && (
            <Modal title="Подробности об ошибке" onClose={() => setOpen(false)} label="Подробности об ошибке">
              <div className={styles.details} id="worker-error-details">
                <pre className={styles.pre} data-category={error.category}>
                  {error.safeDetails}
                </pre>
                {error.correlationId && <p className={styles.meta}>Корреляция: {error.correlationId}</p>}
                {error.attemptId && <p className={styles.meta}>Попытка: {error.attemptId}</p>}
                {error.timestamp != null && (
                  <p className={styles.meta}>Время: {new Date(error.timestamp).toLocaleString('ru-RU')}</p>
                )}
              </div>
            </Modal>
          )}
        </>
      )}
    </div>
  );
}
