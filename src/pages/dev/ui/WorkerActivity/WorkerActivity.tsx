import { timeAgo } from '@/shared/lib';
import { Tag } from '@/shared/ui';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { WorkerSnapshot } from '../../model/api';
import {
  fmtCount,
  fmtDateTime,
  fmtDuration,
  fmtGiB,
  fmtSince,
  fmtTokens,
  RESOURCE_MODE,
} from '../../model/workerFormat';
import { workerStale } from '../../model/useWorkerSnapshot';
import { WorkerSession } from '../WorkerSession';
import { AgentStatus } from '../AgentStatus';
import { QueueSync } from './QueueSync';
import styles from './WorkerActivity.module.css';

export interface ActivityProps {
  snapshot: WorkerSnapshot;
  title: (devId: number) => string;
  onOpen: (id: number) => void;
}

interface Props extends ActivityProps {
  /** devId задач сайта в статусе queued — в порядке выполнения; null — задачи ещё не загружены */
  queue: number[] | null;
}

/** Состояние воркера и отдельная карточка задачи с последними действиями и живым журналом. */
export function WorkerActivity({ snapshot, title, onOpen, queue }: Props) {
  const stale = workerStale(snapshot);
  const { current, resources } = snapshot;
  const progress = current?.progress;
  const attempt = current?.attempt;
  const tools = progress?.lastTools ?? [];
  const tokens = fmtTokens(progress?.tokens);
  const duration = attempt ? fmtDuration(attempt.activeMs) : fmtSince(current?.startedAt);
  return (
    <div className={styles.activity}>
      <section className={styles.status} aria-label="Состояние воркера">
        <div className={styles.head}>
          <span className={styles.online} data-stale={stale}>
            <DotMatrix active={!stale} pattern="pulse" size={16} />
          </span>
          <b>Воркер</b>
          {snapshot.host && <span>{snapshot.host}</span>}
          <span className={styles.connection} data-stale={stale}>
            {stale
              ? `Нет связи — снимок ${timeAgo(snapshot.publishedAt)}`
              : `На связи — снимок ${timeAgo(snapshot.publishedAt)}`}
          </span>
          {snapshot.paused && <Tag>Пауза — новые задачи не запускаются</Tag>}
        </div>
        {snapshot.model && (
          <p className={styles.meta}>
            Модель: {snapshot.model}
            {snapshot.modelReady === false ? ' — ключ недоступен' : snapshot.modelReady ? '' : ' — не проверена'}
          </p>
        )}
        {resources && (
          <p className={styles.meta}>
            {RESOURCE_MODE[resources.mode ?? 'unknown'] ?? resources.mode}
            {fmtGiB(resources.availableMiB) && ` · свободно ${fmtGiB(resources.availableMiB)}`}
            {resources.minecraft && ' · идёт Minecraft'}
          </p>
        )}
        {snapshot.error && <p className={styles.error}>Ошибка воркера: {snapshot.error}</p>}
        <QueueSync snapshot={snapshot} queue={queue} title={title} onOpen={onOpen} />
      </section>
      <section className={styles.current} aria-label="Текущая задача воркера" data-stale={stale}>
        <div className={styles.head}>
          <h2>Текущая задача</h2>
          {current && <AgentStatus active={!stale} status="starting" label={stale ? 'Последний снимок' : 'В работе'} />}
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
            <p className={styles.meta}>
              Начало: {fmtDateTime(attempt?.startedAt ?? current.startedAt)}
              {attempt?.branch && ` · ветка ${attempt.branch}`}
            </p>
            {tokens && <p className={styles.meta}>Токены: {tokens}</p>}
            {progress?.error && <p className={styles.error}>{progress.error}</p>}
            {progress?.lastText && <p className={styles.lastText}>{progress.lastText}</p>}
            {!!tools.length && (
              <ul className={styles.tools} aria-label="Последние действия">
                {tools.slice(-3).map((tool, i) => (
                  <li key={i}>
                    <time>{fmtDateTime(tool.at)}</time> <b>{tool.name}</b> {tool.title}
                  </li>
                ))}
              </ul>
            )}
            {progress?.updatedAt && <p className={styles.meta}>Прогресс обновлён {timeAgo(progress.updatedAt)}</p>}
            <WorkerSession
              key={`${current.queueId}-${attempt?.number}`}
              taskId={current.devId}
              attempt={attempt?.number}
            />
          </>
        ) : (
          <div className={styles.idle}>
            <DotMatrix active={!stale} pattern="breathe" lattice="circle" size={64} grid={13} />
            <h3>{stale ? 'Ожидаем связь' : 'Готов к следующей задаче'}</h3>
            <p>
              {stale
                ? 'Состояние обновится после подключения воркера.'
                : 'Передайте задачу в очередь — здесь появится ход работы агента.'}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
