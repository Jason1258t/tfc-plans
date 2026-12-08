import { RefreshCw } from 'lucide-react';
import { Button, ErrorBox } from '@/shared/ui';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { SessionMeta } from '../../model/api';
import { fmtCount, fmtDateTime, fmtDuration, fmtOutcome } from '../../model/workerFormat';
import { useTaskSessions, type SessionUsageState } from '../../model/useTaskSessions';
import styles from './DevSessions.module.css';

/**
 * Сессии воркера по задаче: сколько их было и расход токенов в каждой.
 * Расход считается по транскрипту самой сессии — по сессии отдельно, без общего итога.
 */
export function DevSessions({ taskId }: { taskId: number }) {
  const { sessions, usage, error, refreshing, pending, reload, loadRest } = useTaskSessions(taskId);
  const list = sessions ?? [];

  return (
    <details open>
      <summary>Сессии · {sessions === null ? '…' : list.length}</summary>
      {error && <ErrorBox>{error}</ErrorBox>}
      {!sessions && !error && (
        <p className={styles.muted} role="status">
          <DotMatrix active pattern="pulse" size={16} /> Загружаю сессии…
        </p>
      )}
      {sessions && !list.length && <p className={styles.muted}>Сессий не было — воркер с этой задачей не работал.</p>}
      {!!list.length && (
        <ul className={styles.list}>
          {list.map((meta) => (
            <li key={meta.attempt}>
              <span className={styles.title}>
                Попытка {meta.number} · {fmtOutcome(meta.outcome)}
              </span>
              <span className={styles.meta}>{sessionTime(meta)}</span>
              <span className={styles.tokens} title={usageError(usage[meta.attempt])}>
                {usageText(usage[meta.attempt], meta)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.actions}>
        <Button size="sm" variant="ghost" onClick={reload} disabled={refreshing}>
          <RefreshCw size={14} /> Обновить
        </Button>
        {pending > 0 && (
          <Button size="sm" variant="ghost" onClick={() => void loadRest()}>
            Посчитать остальные ({pending})
          </Button>
        )}
      </div>
    </details>
  );
}

/** Когда сессия началась и сколько длилась */
function sessionTime(meta: SessionMeta): string {
  const from = meta.startedAt ? fmtDateTime(meta.startedAt) : '—';
  const to = fmtDateTime(meta.finishedAt);
  const duration = meta.startedAt ? fmtDuration(meta.finishedAt - meta.startedAt) : null;
  return `${from} → ${to}${duration ? ` · ${duration}` : ''}`;
}

/** Расход сессии: «токены 12,3 тыс. · шагов 34» */
function usageText(state: SessionUsageState | undefined, meta: SessionMeta): string {
  if (!state || state.state === 'idle') return 'токены: не считано';
  if (state.state === 'loading') return 'токены: считаю…';
  if (state.state === 'error') return 'токены: не посчитаны';
  const { tokens, steps } = state.usage;
  if (tokens === null) return 'токены: нет данных';
  // Обрезанный транскрипт — сумма неполная: начало сессии не сохранилось
  const cut = meta.truncated ? ` · неполно (обрезано ${meta.truncated})` : '';
  return `токены ${fmtCount(tokens)} · шагов ${steps}${cut}`;
}

/** Почему расход не посчитан — в подсказке */
function usageError(state: SessionUsageState | undefined): string | undefined {
  if (state?.state === 'error') return state.error;
  if (state?.state === 'ready' && state.usage.tokens === null)
    return 'В транскрипте нет шагов с токенами — попытка старше, токены тогда не считали';
  return undefined;
}
