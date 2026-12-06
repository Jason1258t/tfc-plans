import { timeAgo } from '@/shared/lib';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import { fmtGiB, RESOURCE_MODE, workerExecutionStatus } from '../../model/workerFormat';
import { useWorkerCardDrag } from '../../model/useWorkerCardDrag';
import { workerStale } from '../../model/useWorkerSnapshot';
import type { ActivityProps } from './WorkerActivity';
import { QueueSync } from './QueueSync';
import styles from './WorkerActivity.module.css';

interface Props extends ActivityProps {
  queue: number[] | null;
}

/** Прежняя карточка состояния воркера, вынесенная из основной колонки. */
export function WorkerStatus({ snapshot, title, onOpen, queue }: Props) {
  const { cardRef, handle } = useWorkerCardDrag();
  const stale = workerStale(snapshot);
  const { resources } = snapshot;
  const execution = workerExecutionStatus(snapshot, stale);
  return (
    <section ref={cardRef} className={styles.status} aria-label="Состояние воркера">
      <div className={styles.head} {...handle}>
        <span className={styles.online} data-state={execution.state}>
          <DotMatrix
            active={execution.state === 'running' || execution.state === 'warning'}
            pattern={execution.state === 'running' ? 'pulse' : 'breathe'}
            size={16}
          />
        </span>
        <b>Воркер</b>
        {snapshot.host && <span>{snapshot.host}</span>}
        <span className={styles.connection} data-stale={stale}>
          {stale
            ? `Нет связи — снимок ${timeAgo(snapshot.publishedAt)}`
            : `На связи — снимок ${timeAgo(snapshot.publishedAt)}`}
        </span>
      </div>
      <p className={styles.execution} data-state={execution.state} role="status">
        {execution.text}
      </p>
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
          {resources.reason && ` · ${resources.reason}`}
          {resources.memoryHighMiB != null && ` · бюджет воркера ${fmtGiB(resources.memoryHighMiB)}`}
          {resources.memoryUsedMiB != null && ` · занято воркером ${fmtGiB(resources.memoryUsedMiB)}`}
        </p>
      )}
      {snapshot.error && <p className={styles.error}>Ошибка воркера: {snapshot.error}</p>}
      <QueueSync snapshot={snapshot} queue={queue} title={title} onOpen={onOpen} />
    </section>
  );
}
