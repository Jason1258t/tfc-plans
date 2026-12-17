import { useState } from 'react';
import { Button } from '@/shared/ui';
import { timeAgo } from '@/shared/lib';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { DevTask, WorkerPlanItem, WorkerSnapshot } from '../../model/api';
import {
  fmtCount,
  fmtDateTime,
  fmtDuration,
  fmtSince,
  workerActivityDetail,
  workerActivityLabel,
  workerBackgroundActivity,
  workerExecutionStatus,
} from '../../model/workerFormat';
import { workerStale } from '../../model/useWorkerSnapshot';
import { WorkerSession } from '../WorkerSession';
import { WorkerProgressBar } from '../WorkerProgressBar';
import { AgentStatus } from '../AgentStatus';
import { WorkerTokenUsage } from '../WorkerTokenUsage';
import { TokenUsageWidget } from '../TokenUsageWidget';
import { WorkerStatus } from './WorkerStatus';
import { useTaskSessions } from '../../model/useTaskSessions';
import styles from './WorkerActivity.module.css';

export interface ActivityProps {
  snapshot: WorkerSnapshot;
  /** Уже загруженные задачи — для сверки итога истории со статусом карточки. */
  tasks?: DevTask[] | null;
  title: (devId: number) => string;
  onOpen: (id: number) => void;
  /** Вернуть задачу в очередь воркера после неудачной попытки */
  onRequeue?: (id: number) => Promise<void>;
}

interface Props extends ActivityProps {
  /** devId задач сайта в статусе queued — в порядке выполнения; null — задачи ещё не загружены */
  queue: number[] | null;
  /** План текущей задачи крупными подзадачами: чек-лист dev-задачи, иначе копия из снимка воркера */
  plan: WorkerPlanItem[] | null;
}

/** Состояние воркера и отдельная карточка задачи с последними действиями и живым журналом. */
export function WorkerActivity({ snapshot, title, onOpen, queue, plan }: Props) {
  const [sessionOpen, setSessionOpen] = useState(false);
  const stale = workerStale(snapshot);
  const execution = workerExecutionStatus(snapshot, stale);
  const activity = workerBackgroundActivity(snapshot);
  const idleTitle = stale ? 'Ожидаем связь' : execution.state === 'idle' ? 'Готов к следующей задаче' : execution.text;
  const idleDetail = stale
    ? 'Состояние обновится после подключения воркера.'
    : activity
      ? `${execution.state === 'busy' ? '' : `${workerActivityLabel(activity)}. `}${
          workerActivityDetail(activity) || 'Фоновая операция выполняется; следующая задача ещё не запущена.'
        }`
      : execution.state === 'idle'
        ? 'Передайте задачу в очередь — здесь появится ход работы агента.'
        : execution.state === 'paused'
          ? 'Новые задачи начнутся после возобновления очереди.'
          : 'Подробности состояния указаны в карточке воркера.';
  const { current } = snapshot;
  const progress = current?.progress;
  const attempt = current?.attempt;
  const duration = attempt ? fmtDuration(attempt.activeMs) : fmtSince(current?.startedAt);
  /** Общий расход токенов по всем сессиям задачи (основная ведущая + субагенты/исполнители).
   * Вызывается безусловно — хук не делает запроса, пока taskId не задан. */
  const { sessions, tokens: totalTokens, steps: totalSteps } = useTaskSessions(current?.devId ?? 0);
  /** Сессия текущей попытки — её итог от сервера (usage[]) есть у завершённых попыток */
  const currentSession = sessions?.find((s) => s.number === attempt?.number);

  return (
    <div className={styles.overview}>
      <WorkerStatus snapshot={snapshot} title={title} onOpen={onOpen} queue={queue} />
      <div className={styles.activity}>
        <section className={styles.current} aria-label="Текущая задача воркера" data-stale={stale}>
          <div className={styles.head}>
            <h2>{current ? `Подробности задачи #${current.devId}` : 'Активность'}</h2>
            {current && (
              <AgentStatus active={!stale} status="starting" label={stale ? 'Последний снимок' : 'В работе'} />
            )}
          </div>
          {current ? (
            <>
              <button className={styles.task} onClick={() => onOpen(current.devId)}>
                {title(current.devId)}
              </button>
              <dl className={styles.metrics}>
                <div>
                  <dt>Попытка</dt>
                  <dd>{attempt?.number ?? '—'}</dd>
                </div>
                <div>
                  <dt>В работе</dt>
                  <dd>{duration ?? '—'}</dd>
                </div>
                <div>
                  <dt>Инструменты</dt>
                  <dd>{fmtCount(progress?.toolCalls) ?? '—'}</dd>
                </div>
                <div>
                  <dt>Шаги</dt>
                  <dd>{fmtCount(progress?.steps) ?? '—'}</dd>
                </div>
              </dl>
              <WorkerProgressBar progress={progress ?? null} plan={plan} />
              <p className={styles.meta}>
                Начало: {fmtDateTime(attempt?.startedAt ?? current.startedAt)}
                {attempt?.branch && ` · ветка ${attempt.branch}`}
              </p>
              <div className={styles.tokenRow}>
                {currentSession?.usage ? (
                  <TokenUsageWidget usage={currentSession.usage} total={totalTokens ?? null} />
                ) : (
                  <>
                    <WorkerTokenUsage
                      tokens={progress?.tokens ?? null}
                      contextTokens={progress?.contextTokens}
                      tokenUsageScope={progress?.tokenUsageScope}
                      contextLimit={progress?.contextLimit ?? null}
                    />
                    {totalTokens !== null && (
                      <div className={styles.tokenTotal}>
                        <dt>Всего по сессиям</dt>
                        <dd>
                          {fmtCount(totalTokens)} · {totalSteps} шагов
                        </dd>
                      </div>
                    )}
                  </>
                )}
              </div>
              {progress?.error && <p className={styles.error}>{progress.error}</p>}

              {progress?.updatedAt && <p className={styles.meta}>Прогресс обновлён {timeAgo(progress.updatedAt)}</p>}
              <Button
                size="sm"
                variant="ghost"
                aria-expanded={sessionOpen}
                onClick={() => setSessionOpen(!sessionOpen)}
              >
                {sessionOpen ? 'Скрыть журнал' : 'Открыть живой журнал'}
              </Button>
              {sessionOpen && (
                <WorkerSession
                  key={`${current.queueId}-${attempt?.number}`}
                  taskId={current.devId}
                  attempt={attempt?.number}
                />
              )}
            </>
          ) : (
            <div className={styles.idle} data-state={execution.state} role="status">
              <DotMatrix
                active={execution.state === 'busy'}
                pattern={execution.state === 'busy' ? 'pulse' : 'breathe'}
                shape="circle"
                size={64}
                grid={13}
              />
              <h3>{idleTitle}</h3>
              <p>{idleDetail}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
