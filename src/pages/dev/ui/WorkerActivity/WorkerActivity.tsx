import { useId, useState } from 'react';
import { Button } from '@/shared/ui';
import { timeAgo } from '@/shared/lib';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { DevTask, WorkerCurrent, WorkerSnapshot } from '../../model/api';
import { fmtCount, fmtDateTime, fmtDuration, fmtSince } from '../../model/workerFormat';
import { WorkerSession } from '../WorkerSession';
import { WorkerProgressBar } from '../WorkerProgressBar';
import { AgentStatus } from '../AgentStatus';
import { hasFreshAttemptProgress, type instancePhase } from '../../model/executorPhase';
import { WorkerTokenUsage } from '../WorkerTokenUsage';
import styles from './WorkerActivity.module.css';

export interface ActivityProps {
  snapshot: WorkerSnapshot;
  tasks?: DevTask[] | null;
  title: (devId: number) => string;
  onOpen: (id: number) => void;
  onRequeue?: (id: number) => Promise<void>;
}

/** The caller provides an already-scoped attempt. Never infer it from the global worker snapshot. */
export function WorkerActivity({
  source: { current, taskId, stale, phase },
  title,
  onOpen,
}: Pick<ActivityProps, 'title' | 'onOpen'> & {
  source: {
    current: WorkerCurrent | null | undefined;
    taskId?: number | null;
    stale: boolean;
    phase: ReturnType<typeof instancePhase>;
  };
}) {
  const progress = current?.progress;
  const attempt = current?.attempt;
  const activityConfirmed = !stale && phase.state === 'busy' && hasFreshAttemptProgress(current);
  return (
    <section className={styles.current} aria-label="Текущая активность исполнителя" data-stale={stale}>
      <div className={styles.head}>
        <h2>{current && stale ? 'Последняя известная активность' : 'Текущая активность'}</h2>
        {current && (
          <AgentStatus active={activityConfirmed} status="starting" label={stale ? 'Последний снимок' : phase.text} />
        )}
      </div>
      {taskId != null && (
        <button className={styles.task} onClick={() => onOpen(taskId)}>
          #{taskId} · {title(taskId)}
        </button>
      )}
      {current ? (
        <>
          <dl className={styles.metrics}>
            <div>
              <dt>Попытка</dt>
              <dd>{attempt?.number ?? '—'}</dd>
            </div>
            <div>
              <dt>В работе</dt>
              <dd>{(attempt ? fmtDuration(attempt.activeMs) : fmtSince(current.startedAt)) ?? '—'}</dd>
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
          <WorkerProgressBar
            progress={progress ?? null}
            plan={progress?.plan ?? null}
            activityConfirmed={activityConfirmed}
          />
          <p className={styles.meta}>
            Начало: {fmtDateTime(attempt?.startedAt ?? current.startedAt)}
            {attempt?.branch && ` · ветка ${attempt.branch}`}
          </p>
          <div className={styles.tokenRow}>
            <WorkerTokenUsage
              tokens={progress?.tokens ?? null}
              contextTokens={progress?.contextTokens}
              tokenUsageScope={progress?.tokenUsageScope}
              contextLimit={progress?.contextLimit ?? null}
            />
          </div>
          {progress?.error && <p className={styles.error}>{progress.error}</p>}
          {progress?.updatedAt && <p className={styles.meta}>Прогресс обновлён {timeAgo(progress.updatedAt)}</p>}
          {!stale && attempt && (
            <LiveJournal key={`${current.queueId}#${attempt.number}`} taskId={current.devId} attempt={attempt.number} />
          )}
        </>
      ) : (
        <div className={styles.idle} role="status">
          <DotMatrix active={false} pattern="breathe" shape="circle" size={40} grid={13} />
          <p>
            {taskId != null
              ? 'Подробности этой попытки не опубликованы.'
              : stale
                ? 'В последнем снимке текущей задачи нет.'
                : 'Текущая задача не назначена.'}
          </p>
        </div>
      )}
    </section>
  );
}

function LiveJournal({ taskId, attempt }: { taskId: number; attempt: number }) {
  const [shown, setShown] = useState(false);
  const panelId = useId();
  return (
    <>
      <Button size="sm" variant="ghost" aria-expanded={shown} aria-controls={panelId} onClick={() => setShown(!shown)}>
        {shown ? 'Скрыть журнал' : 'Открыть живой журнал'}
      </Button>
      <div id={panelId} className={styles.journal} hidden={!shown}>
        {shown && <WorkerSession taskId={taskId} attempt={attempt} />}
      </div>
    </>
  );
}
