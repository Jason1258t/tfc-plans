import { toast as sonner, type ExternalToast } from 'sonner';
import styles from './Toast.module.css';

/** Уведомления: ошибки читаются дольше, загрузка обновляется по id или через promise. */
export const toast = {
  success: sonner.success,
  info: sonner.info,
  warning: sonner.warning,
  loading: sonner.loading,
  promise: sonner.promise,
  dismiss: sonner.dismiss,
  error: (error: unknown, options?: ExternalToast) =>
    sonner.error(error instanceof Error ? error.message : String(error), { duration: 8000, ...options }),
  /** Если буфер обмена недоступен, текст остаётся выделяемым до закрытия уведомления. */
  copyText: (text: string) =>
    sonner.info('Скопируйте вручную', {
      duration: Infinity,
      description: (
        <textarea
          className={styles.copyText}
          aria-label="Текст для ручного копирования"
          readOnly
          value={text}
          rows={4}
          onFocus={(event) => event.currentTarget.select()}
        />
      ),
    }),
};
