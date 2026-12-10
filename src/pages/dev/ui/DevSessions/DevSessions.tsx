import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, ErrorBox } from '@/shared/ui';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { SessionMeta } from '../../model/api';
import { fmtCount, fmtDateTime, fmtDuration, fmtOutcome } from '../../model/workerFormat';
import { useTaskSessions, type SessionUsageState } from '../../model/useTaskSessions';
import { useWorkerSession } from '../../model/useWorkerSession';
import { WorkerAttemptReport } from '../WorkerSession';
import styles from './DevSessions.module.css';

/**
 * Сессии воркера по задаче: сколько их было и расход токенов в каждой.
 * Расход считается по транскрипту самой сессии — по сессии отдельно, и общий итог — по всем
 * сессиям задачи вместе (основная ведущая + субагенты/исполнители).
 */
export function DevSessions({ taskId }: { taskId: number }) {
  const { sessions, usage, error, refreshing, pending, reload, loadRest, mainAttempt } = useTaskSessions(taskId);
  const { live } = useWorkerSession(taskId);
  const list = sessions ?? [];
  /** Номер попытки живой сессии (текущей), чтобы пометить её «текущая» и развернуть по умолчанию */
  const currentNumber = live?.attempt ?? null;
  /** Attempt (строка «запись#номер») живой сессии, если она есть в списке */
  const currentAttempt =
    currentNumber !== null ? (list.find((m) => m.number === currentNumber)?.attempt ?? null) : null;

  const [open, setOpen] = useState<Set<string>>(new Set());

  const openAttempt = (attempt: string) => setOpen((cur) => new Set(cur).add(attempt));
  const closeAttempt = (attempt: string) =>
    setOpen((cur) => {
      const n = new Set(cur);
      n.delete(attempt);
      return n;
    });
  const isOpen = (attempt: string) => open.has(attempt);

  /** По умолчанию развернуты основная (первая) и текущая (живая) попытка */
  useEffect(() => {
    const next = new Set<string>();
    if (mainAttempt) next.add(mainAttempt);
    if (currentAttempt && currentAttempt !== mainAttempt) next.add(currentAttempt);
    // Разворачиваем только существующие попытки
    for (const attempt of next) if (list.some((m) => m.attempt === attempt)) openAttempt(attempt);
    setOpen(next);
  }, [list, mainAttempt, currentAttempt]);

  const total = usageReady(usage);
  const allCounted = total.tokens !== null;

  return (
    <details open>
      <summary>
        Сессии · {sessions === null ? '…' : list.length}
        {allCounted && (
          <span className={styles.total}>
            · всего токенов {fmtCount(total.tokens)} ({total.steps} шагов)
          </span>
        )}
      </summary>
      {error && <ErrorBox>{error}</ErrorBox>}
      {!sessions && !error && (
        <p className={styles.muted} role="status">
          <DotMatrix active pattern="pulse" size={16} /> Загружаю сессии…
        </p>
      )}
      {sessions && !list.length && <p className={styles.muted}>Сессий не было — воркер с этой задачей не работал.</p>}
      {!!list.length && (
        <>
          <ul className={styles.list}>
            {list.map((meta) => (
              <li key={meta.attempt} className={styles.sessionItem}>
                <button
                  className={styles.toggle}
                  onClick={() => (isOpen(meta.attempt) ? closeAttempt(meta.attempt) : openAttempt(meta.attempt))}
                  aria-expanded={isOpen(meta.attempt)}
                  aria-label={`Отчёт попытки ${meta.number}`}
                >
                  {isOpen(meta.attempt) ? '▼' : '▶'}
                </button>
                <span className={styles.title}>
                  Попытка {meta.number}
                  {meta.attempt === mainAttempt && (
                    <span className={styles.tag} title="Ведущая сессия">
                      ведущая
                    </span>
                  )}
                  {meta.attempt === currentAttempt && (
                    <span className={styles.tag} title="Текущая попытка">
                      текущая
                    </span>
                  )}
                </span>
                <span className={styles.meta}>{sessionTime(meta)}</span>
                <span className={styles.tokens} title={usageError(usage[meta.attempt])}>
                  {usageText(usage[meta.attempt], meta)}
                </span>
                <span className={styles.outcome}>{fmtOutcome(meta.outcome)}</span>
              </li>
            ))}
          </ul>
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
          {list.map((meta) => (
            <section key={meta.attempt} className={isOpen(meta.attempt) ? styles.open : styles.closed}>
              {isOpen(meta.attempt) && <WorkerAttemptReport taskId={taskId} attempt={meta.attempt} />}
            </section>
          ))}
        </>
      )}
    </details>
  );
}

/** Сколько сессий уже посчитаны — общий итог по всем (основная + субагенты) */
function usageReady(usage: Record<string, SessionUsageState> | undefined): {
  tokens: number | null;
  steps: number;
} {
  let tokens = 0;
  let steps = 0;
  let any = false;
  for (const state of Object.values(usage ?? {})) {
    if (state.state === 'ready' && state.usage.tokens !== null) {
      tokens += state.usage.tokens;
      steps += state.usage.steps;
      any = true;
    }
  }
  return { tokens: any ? tokens : null, steps };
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
