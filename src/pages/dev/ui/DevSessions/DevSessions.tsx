import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, ErrorBox } from '@/shared/ui';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { DevTask, SessionMeta, WorkerHistoryEntry } from '../../model/api';
import {
  fmtCount,
  fmtDateTime,
  fmtDuration,
  latestWorkerAttempt,
  workerAttemptPresentation,
} from '../../model/workerFormat';
import { useTaskSessions, type SessionUsageState } from '../../model/useTaskSessions';
import { useWorkerSession } from '../../model/useWorkerSession';
import { TokenUsageWidget } from '../TokenUsageWidget';
import styles from './DevSessions.module.css';

const EMPTY_SESSIONS: SessionMeta[] = [];

/**
 * Сессии воркера по задаче: сколько их было и расход токенов в каждой.
 * Итог берётся с сервера (воркер приложил его к финалу попытки) — транскрипты
 * не скачиваются. Старые попытки без итога считаются по транскрипту, как раньше.
 */
export function DevSessions({
  taskId,
  task,
  history,
}: {
  taskId: number;
  task?: DevTask | null;
  history?: WorkerHistoryEntry[];
}) {
  const { sessions, usage, error, refreshing, pending, reload, loadRest, ...totals } = useTaskSessions(taskId);
  const { live } = useWorkerSession(taskId);
  const list = sessions ?? EMPTY_SESSIONS;
  const latest = latestWorkerAttempt(list);
  const published = new Map(
    history
      ?.filter((attempt) => attempt.devId === taskId)
      .map((attempt) => [`${attempt.queueId}#${attempt.number}`, attempt]),
  );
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
    if (totals.mainAttempt) next.add(totals.mainAttempt);
    if (currentAttempt && currentAttempt !== totals.mainAttempt) next.add(currentAttempt);
    // Разворачиваем только существующие попытки
    for (const attempt of next) if (list.some((m) => m.attempt === attempt)) openAttempt(attempt);
    setOpen(next);
  }, [list, totals.mainAttempt, currentAttempt]);

  const allCounted = totals.tokens !== null;
  const totalTokens = totals.tokens ?? 0;

  return (
    <details open>
      <summary>
        Сессии · {sessions === null ? '…' : list.length}
        {allCounted && (
          <span className={styles.total}>
            · всего токенов {fmtCount(totalTokens)} ({totals.steps} шагов)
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
            {list.map((meta) => {
              const state = usage[meta.attempt];
              const snapshot = published.get(meta.attempt);
              const presentation = workerAttemptPresentation(
                {
                  ...meta,
                  warning: meta.warning ?? snapshot?.warning,
                  completionKind: meta.completionKind ?? snapshot?.completionKind,
                },
                task,
                meta === latest,
              );
              return (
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
                    {meta.attempt === totals.mainAttempt && (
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
                  <span className={styles.tokens} title={usageError(state, meta)}>
                    {miniUsageText(state, meta, totalTokens)}
                  </span>
                  <span className={styles.outcome} data-outcome={presentation.outcome} title={presentation.note}>
                    {presentation.label}
                  </span>
                </li>
              );
            })}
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
              {isOpen(meta.attempt) && <TokenUsageWidget usage={meta.usage ?? undefined} total={totalTokens} />}
            </section>
          ))}
        </>
      )}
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

/** Расход сессии в свёрнутой строке: итог сервера или старый расчёт по транскрипту */
function miniUsageText(state: SessionUsageState | undefined, meta: SessionMeta, totalTokens: number): string {
  // Итог сервера уже есть — показываем виджет с суммой и долей
  if (state?.state === 'server') {
    const s = { tokens: 0, steps: 0 };
    for (const u of state.usage) {
      s.tokens += Object.values(u.tokens).reduce((a, b) => a + b, 0);
      s.steps += u.steps;
    }
    const share = totalTokens > 0 ? s.tokens / totalTokens : null;
    return `токены ${fmtCount(s.tokens)} · шагов ${s.steps}${share !== null ? ` · ${Math.round(share * 100)}%` : ''}`;
  }
  if (!state || state.state === 'idle') return 'токены: не считано';
  if (state.state === 'loading') return 'токены: считаю…';
  if (state.state === 'error') return 'токены: не посчитаны';
  const { tokens, steps } = state.usage;
  if (tokens === null) return 'токены: нет данных';
  const cut = meta.truncated ? ` · неполно (обрезано ${meta.truncated})` : '';
  return `токены ${fmtCount(tokens)} · шагов ${steps}${cut}`;
}

/** Почему расход не посчитан — в подсказке */
function usageError(state: SessionUsageState | undefined, _meta: SessionMeta): string | undefined {
  if (state?.state === 'error') return state.error;
  if (state?.state === 'server') return undefined;
  if (state?.state === 'ready' && state.usage.tokens === null)
    return 'В транскрипте нет шагов с токенами — попытка старше, токены тогда не считали';
  return undefined;
}
