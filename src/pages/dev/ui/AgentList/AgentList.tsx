import { workerTaskUrl } from '../../model/ocw';
import { Link } from 'react-router-dom';
import type { DevTask, WorkerSnapshot } from '../../model/api';
import { executorRoleLabel, providerLabel } from '../../model/executorProvider';
import { instanceViews, type InstanceView } from '../../model/agents';
import styles from './AgentList.module.css';
import { workerStale } from '../../model/useWorkerSnapshot';
import { workerIssues } from '../../model/workerIssues';
import { canonicalQueueView, effectiveWorkerSyncError } from '../../model/queueSync';
import { WorkerErrorDetail } from '@/shared/ui';

interface AgentListProps {
  snapshot: WorkerSnapshot | null;
  tasks: DevTask[] | null;
}

/** Подтверждённое состояние исполнителей без подмены их данных статистикой провайдера. */
export function AgentList({ snapshot, tasks }: AgentListProps) {
  if (!snapshot) return null;
  const stale = workerStale(snapshot);
  const registered = (snapshot.instances?.length ?? 0) > 0;
  const queue = tasks ? tasks.filter((task) => task.status === 'queued').map((task) => task.id) : null;
  const views = instanceViews(snapshot, [], queue);
  const syncError = effectiveWorkerSyncError(snapshot, queue);
  const canonical = canonicalQueueView(snapshot, queue, { stale });
  const showPolicyHold = canonical.fresh && canonical.state === 'held' && !syncError && !snapshot.error;
  return (
    <section className={styles.root} aria-label="Исполнители воркера">
      <div className={styles.head}>
        <h2>Исполнители</h2>
        <p>Кто занят, какая задача выполняется и что мешает запуску.</p>
      </div>
      {!registered && (
        <p className={styles.hint}>Воркер передаёт состояние слотов провайдеров без реестра исполнителей.</p>
      )}
      {registered &&
        (stale || snapshot.paused || snapshot.error || syncError || showPolicyHold || canonical.contradiction) && (
          <section className={styles.card} aria-label="Общие ограничения воркера">
            {stale ? (
              <p className={styles.hint}>Нет свежего снимка воркера</p>
            ) : (
              <>
                {snapshot.paused && <p className={styles.hint}>Воркер на паузе — новые задачи не запускаются.</p>}
                {(showPolicyHold || canonical.contradiction) && <p className={styles.hint}>{canonical.notice}</p>}
                {workerIssues(snapshot, false, queue).map(({ label, error }) => (
                  <div key={label}>
                    <b>{label}</b>
                    <WorkerErrorDetail error={error} />
                  </div>
                ))}
              </>
            )}
          </section>
        )}
      <div className={styles.grid}>
        {views.map((view) => (
          <article className={styles.card} key={view.id}>
            <div className={styles.cardHead}>
              <Link
                to={registered ? `/dev/executor/${encodeURIComponent(view.id)}` : `/dev/providers/${view.provider}`}
              >
                {view.name}
              </Link>
              <span className={styles.badge} data-state={view.status}>
                {view.statusText}
              </span>
            </div>
            <p className={styles.hint}>
              {executorRoleLabel(view)} · {providerLabel(view.provider)}
            </p>
            {view.current ? (
              <Link className={styles.task} to={workerTaskUrl(view.current.devId)}>
                #{view.current.devId} {tasks?.find((task) => task.id === view.current?.devId)?.title ?? ''}
              </Link>
            ) : (
              <p className={styles.hint}>Нет закреплённой задачи</p>
            )}
            <dl className={styles.details}>
              <div>
                <dt>Модель текущей задачи</dt>
                <dd>{view.model ?? 'Не передана'}</dd>
              </div>
              <div>
                <dt>В ожидании</dt>
                <dd>{view.queueLen}</dd>
              </div>
            </dl>
            {view.problems.map((problem) => (
              <p className={styles.problem} key={problem}>
                {problem}
              </p>
            ))}
          </article>
        ))}
      </div>
    </section>
  );
}

export type { AgentListProps, InstanceView };
