import { cx } from '@/shared/lib';
import { useNavigate } from 'react-router-dom';
import { type WorkerSnapshot } from '../../model/api';
import { agentViews } from '../../model/agents';
import { fmtDateTime } from '../../model/workerFormat';
import styles from './AgentList.module.css';

interface AgentListProps {
  /** Снимок воркера с activeByProvider, waiting и базовым состоянием */
  snapshot: WorkerSnapshot | null;
}

/** Список параллельно работающих агентов с базовым статусом: доступен, токены, в работе, очередь, проблемы. */
export function AgentList({ snapshot }: AgentListProps) {
  const navigate = useNavigate();
  const views = snapshot ? agentViews(snapshot) : [];

  if (!snapshot) {
    return (
      <section className={styles.section} aria-label="Параллельные агенты">
        <p className={styles.empty}>Загружаю состояние агентов…</p>
      </section>
    );
  }

  const activeViews = views.filter((v) => v.active !== null);

  return (
    <section className={styles.section} aria-label="Параллельные агенты">
      <div className={styles.head}>
        <h2>Параллельные агенты</h2>
        <p className={styles.hint}>Агенты воркера по своим слотам: модель, базовый статус, текущая задача и очередь.</p>
      </div>
      {activeViews.length === 0 && (
        <p className={styles.empty}>
          Нет параллельно работающих агентов — снимок не содержит активных задач по провайдерам.
        </p>
      )}
      <ul className={styles.list} role="list">
        {activeViews.map((v) => {
          const a = v.active!;
          const modelName = v.model ?? '—';
          const working = v.state === 'working';
          const queue = v.queued;

          return (
            <li key={v.provider} className={styles.item} data-provider={v.provider}>
              <button
                className={styles.row}
                onClick={() => navigate(`/dev/agent/${v.provider}`)}
                aria-label={`Агент ${v.label} — открыть страницу`}
              >
                <div className={styles.provider}>
                  <span className={styles.name}>{v.label}</span>
                  <span className={cx(styles.dot, working ? styles.dotOn : styles.dotOff)} />
                </div>
                <div className={styles.model}>
                  <span className={styles.modelLabel}>Модель</span>
                  <span className={styles.modelValue} title={modelName}>
                    {modelName}
                  </span>
                </div>
                <div className={styles.status}>
                  <span className={styles.statusText}>{v.statusText}</span>
                  {v.tier && <span className={styles.tierBadge}>Тир {v.tier}</span>}
                </div>
                <div className={styles.meta}>
                  <span className={styles.metaItem}>
                    <span className={styles.metaLabel}>В очереди</span>
                    <span className={styles.metaValue}>{queue}</span>
                  </span>
                  {a.startedAt && (
                    <span className={styles.metaItem}>
                      <span className={styles.metaLabel}>Начато</span>
                      <span className={styles.metaValue}>{fmtDateTime(a.startedAt)}</span>
                    </span>
                  )}
                </div>
                {v.problems.length > 0 && (
                  <span className={styles.problems} title={v.problems.join(' · ')}>
                    {v.problems.join(', ')}
                  </span>
                )}
              </button>
              {working && (
                <div className={styles.currentTask}>
                  <span className={styles.currentLabel}>Текущая задача</span>
                  <button
                    className={styles.taskLink}
                    onClick={() => navigate(`/dev/tasks/${a.devId}`)}
                    aria-label={`Открыть задачу #${a.devId}`}
                  >
                    #{a.devId}
                  </button>
                  <span className={styles.taskAttempt}>
                    {a.attempt?.number ? `попытка ${a.attempt.number}` : ''}
                    {a.attempt?.branch ? ` · ветка ${a.attempt.branch}` : ''}
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
