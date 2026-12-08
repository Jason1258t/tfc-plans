import { timeAgo } from '@/shared/lib';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { WorkerSnapshot } from '../../model/api';
import { fmtCount, fmtDuration, fmtSince, workerExecutionStatus } from '../../model/workerFormat';
import { workerStale } from '../../model/useWorkerSnapshot';
import { WorkerProgressBar } from '../WorkerProgressBar';
import styles from './WorkerState.module.css';

export interface WorkerStateProps {
  /** Живой снимок воркера; null — воркер ещё не публиковал состояние */
  snapshot: WorkerSnapshot | null;
  /** Снимок уже загружен (чтобы не путать «ещё не загружено» с «воркер молчит») */
  loaded: boolean;
  /** Название задачи по номеру dev-задачи сайта */
  title: (devId: number) => string;
}

/**
 * Компактное состояние параллельного агента (воркера) прямо на панели задач:
 * онлайн/офлайн, какая задача сейчас в работе с прогрессом и какая очередь ожидает.
 * Решает проблему «задачи улетают в «В работе», но непонятно, какая реально выполняется».
 */
export function WorkerState({ snapshot, loaded, title }: WorkerStateProps) {
  const stale = snapshot ? workerStale(snapshot) : false;
  const { current, waiting } = snapshot ?? {};
  const execution = snapshot ? workerExecutionStatus(snapshot, stale) : null;

  if (!loaded) {
    return (
      <div className={styles.root} role="status">
        <DotMatrix active pattern="pulse" size={16} />
        <span>Загружаю состояние воркера…</span>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className={styles.root} role="status">
        <DotMatrix active={false} pattern="breathe" size={16} />
        <span>Воркер ещё не публиковал состояние.</span>
      </div>
    );
  }

  if (stale) {
    return (
      <div className={styles.root} role="status" data-state="stale">
        <DotMatrix active={false} pattern="breathe" size={16} />
        <span>Нет связи со станком — снимок от {timeAgo(snapshot.publishedAt)}</span>
      </div>
    );
  }

  return (
    <section className={styles.root} aria-label="Состояние параллельного агента">
      <div className={styles.head}>
        <DotMatrix
          active={execution?.state === 'running' || execution?.state === 'warning'}
          pattern={execution?.state === 'running' ? 'pulse' : 'breathe'}
          size={16}
        />
        <h3 className={styles.title}>Параллельный агент</h3>
        <span className={styles.connection} data-state={execution?.state ?? 'offline'}>
          {execution?.text ?? 'Состояние неизвестно'}
        </span>
      </div>

      {current ? (
        <>
          <div className={styles.current}>
            <button className={styles.task} aria-label={`Открыть задачу #${current.devId}`}>
              {title(current.devId)}
            </button>
            <dl className={styles.metrics}>
              <div>
                <dt>Попытка</dt>
                <dd>{current.attempt?.number ?? '—'}</dd>
              </div>
              <div>
                <dt>В работе</dt>
                <dd>
                  {current.attempt?.activeMs ? fmtDuration(current.attempt.activeMs) : fmtSince(current.startedAt)} ??
                  '—'
                </dd>
              </div>
              <div>
                <dt>Инструменты</dt>
                <dd>{fmtCount(current.progress?.toolCalls) ?? '—'}</dd>
              </div>
              <div>
                <dt>Шаги</dt>
                <dd>{fmtCount(current.progress?.steps) ?? '—'}</dd>
              </div>
            </dl>
            {current.progress && <WorkerProgressBar progress={current.progress} plan={current.progress.plan ?? null} />}
            <p className={styles.meta}>
              Начало:{' '}
              {new Date(current.attempt?.startedAt ?? current.startedAt).toLocaleString('ru-RU', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
              {current.attempt?.branch && ` · ветка ${current.attempt.branch}`}
            </p>
            {current.progress?.error && <p className={styles.error}>{current.progress.error}</p>}
          </div>
        </>
      ) : null}

      {waiting?.length ? (
        <div className={styles.queue}>
          <h4 className={styles.queueHead}>Очередь воркера ({waiting.length})</h4>
          <ul className={styles.queueList}>
            {waiting.slice(0, 6).map((w) => (
              <li key={w.queueId} className={styles.queueItem}>
                <button className={styles.queueTask} aria-label={`Открыть задачу #${w.devId}`}>
                  {title(w.devId)}
                </button>
                {w.reason && <span className={styles.queueReason}>{w.reason}</span>}
              </li>
            ))}
            {waiting.length > 6 && <li className={styles.queueMore}>и ещё {waiting.length - 6}</li>}
          </ul>
        </div>
      ) : (
        !current && (
          <p className={styles.idle}>
            <DotMatrix active pattern="breathe" size={16} />
            Воркер свободен — ждёт задач.
          </p>
        )
      )}
    </section>
  );
}
