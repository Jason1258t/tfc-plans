import { cx } from '@/shared/lib';
import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button } from '@/shared/ui';
import { devApi, type DevTask } from '../../model/api';
import { useWorkerSnapshot } from '../../model/useWorkerSnapshot';
import { agentViews, PROVIDER_LABEL } from '../../model/agents';
import { fmtDateTime, fmtDuration, fmtSince, presentWorkerHistory } from '../../model/workerFormat';
import styles from './AgentPage.module.css';

/** Страница агента /dev/agent/:provider — базовый статус, сводка по задаче, очередь и история. */
export function AgentPage() {
  const { provider } = useParams<{ provider: string }>();
  const providerKey = (provider ?? '') as 'nvidia' | 'freellmapi';
  const navigate = useNavigate();
  const { snapshot, loaded, error: snapshotError } = useWorkerSnapshot();
  const [tasks, setTasks] = useState<DevTask[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    devApi
      .list()
      .then((list) => {
        if (!cancelled) setTasks(list);
      })
      .catch(() => {
        /* названия задач не критичны */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const views = snapshot ? agentViews(snapshot) : [];
  const view = views.find((v) => v.provider === providerKey);
  const label = PROVIDER_LABEL[providerKey] ?? providerKey;

  if (!loaded) {
    return (
      <section className={styles.page} aria-label={`Агент ${label}`}>
        <p className={styles.empty}>Загружаю состояние агента…</p>
      </section>
    );
  }
  if (snapshotError) {
    return (
      <section className={styles.page} aria-label={`Агент ${label}`}>
        <p className={styles.problem}>Не удалось загрузить состояние агента: {snapshotError}</p>
      </section>
    );
  }
  if (!snapshot || !view) {
    return (
      <section className={styles.page} aria-label={`Агент ${label}`}>
        <p className={styles.empty}>Агент не найден в снимке воркера.</p>
      </section>
    );
  }

  const agent = view.active;
  const waiting = (snapshot.waiting ?? [])
    .filter((w) => w.provider === providerKey)
    .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  const titleOf = (devId: number) => tasks?.find((t) => t.id === devId)?.title ?? null;
  const history = presentWorkerHistory(snapshot.history ?? [], tasks);

  return (
    <section className={styles.page} aria-label={`Агент ${label}`}>
      <header className={styles.head}>
        <Button size="sm" variant="ghost" onClick={() => navigate(-1)} aria-label="Назад к панели воркера">
          ← Назад
        </Button>
        <Button
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            void navigate(`/dev/providers/${providerKey}`);
          }}
        >
          Страница провайдера
        </Button>
        <div>
          <h1>{label}</h1>
          <p className={styles.subtitle}>
            Агент на слоте {providerKey === 'freellmapi' ? 'FreeLLMAPI (второй слот)' : 'NVIDIA (основной слот)'}
          </p>
        </div>
      </header>

      <section className={styles.statusBlock} aria-label="Базовый статус агента">
        <h2>Базовый статус</h2>
        <dl className={styles.statusList}>
          <div className={styles.statusRow}>
            <dt>Доступен</dt>
            <dd className={cx(styles.value, view.ready ? styles.ok : styles.bad)}>{view.ready ? 'Да' : 'Нет'}</dd>
          </div>
          <div className={styles.statusRow}>
            <dt>Работает сейчас</dt>
            <dd className={cx(styles.value, view.state === 'working' ? styles.ok : styles.bad)}>
              {view.state === 'working' ? 'Да' : 'Нет'}
            </dd>
          </div>
          <div className={styles.statusRow}>
            <dt>В очереди</dt>
            <dd className={styles.value}>{view.queued}</dd>
          </div>
          <div className={styles.statusRow}>
            <dt>Модель</dt>
            <dd className={styles.value}>{view.model ?? '—'}</dd>
          </div>
          <div className={styles.statusRow}>
            <dt>Тир</dt>
            <dd className={styles.value}>{view.tier ?? '—'}</dd>
          </div>
          {agent?.startedAt && (
            <div className={styles.statusRow}>
              <dt>Задача начата</dt>
              <dd className={styles.value}>{fmtDateTime(agent.startedAt)}</dd>
            </div>
          )}
          {agent?.reason && (
            <div className={styles.statusRow}>
              <dt>Причина назначения</dt>
              <dd className={styles.value}>{agent.reason}</dd>
            </div>
          )}
        </dl>
        {view.state === 'paused' && (
          <p className={styles.problem}>Очередь воркера на паузе — новые задачи не запускаются.</p>
        )}
        {view.state === 'error' && view.problems.length > 0 && (
          <p className={styles.problem}>{view.problems.join(' · ')}</p>
        )}
        {!agent && view.queued === 0 && <p className={styles.empty}>Агент не активен и не имеет задач в очереди.</p>}
      </section>

      {agent && (
        <section className={styles.taskBlock} aria-label="Текущая задача агента">
          <h2>Текущая задача</h2>
          <button
            className={styles.taskLink}
            onClick={() => navigate(`/dev?task=${agent.devId}`)}
            aria-label={`Открыть задачу #${agent.devId}`}
          >
            #{agent.devId} {titleOf(agent.devId) ? `· ${titleOf(agent.devId)}` : ''}
          </button>
          <div className={styles.taskMeta}>
            <span>Попытка {agent.attempt?.number ?? '—'}</span>
            {agent.attempt?.branch && <span>· ветка {agent.attempt.branch}</span>}
            {agent.startedAt && <span>· начало {fmtDateTime(agent.startedAt)}</span>}
          </div>
          {snapshot.current?.devId === agent.devId && snapshot.current?.progress && (
            <div className={styles.progress}>
              <h3>Прогресс задачи</h3>
              <dl className={styles.progressList}>
                <div className={styles.progressRow}>
                  <dt>Состояние</dt>
                  <dd className={styles.value}>{snapshot.current.progress.state ?? '—'}</dd>
                </div>
                <div className={styles.progressRow}>
                  <dt>Инструментов</dt>
                  <dd className={styles.value}>{snapshot.current.progress.toolCalls ?? '—'}</dd>
                </div>
                <div className={styles.progressRow}>
                  <dt>Шагов</dt>
                  <dd className={styles.value}>{snapshot.current.progress.steps ?? '—'}</dd>
                </div>
                {snapshot.current.progress.tokens && (
                  <div className={styles.progressRow}>
                    <dt>Токены</dt>
                    <dd className={styles.value}>
                      {snapshot.current.progress.tokens.input !== undefined
                        ? `вход ${snapshot.current.progress.tokens.input}`
                        : ''}
                      {snapshot.current.progress.tokens.output !== undefined
                        ? ` · выход ${snapshot.current.progress.tokens.output}`
                        : ''}
                    </dd>
                  </div>
                )}
                {snapshot.current.progress.lastText && (
                  <div className={styles.progressRow}>
                    <dt>Последнее действие</dt>
                    <dd className={styles.lastText}>{snapshot.current.progress.lastText}</dd>
                  </div>
                )}
              </dl>
              {snapshot.current.progress.error && (
                <p className={styles.problem}>Ошибка прогресса: {snapshot.current.progress.error}</p>
              )}
              {snapshot.current.progress.updatedAt && (
                <p className={styles.updated}>Прогресс обновлён {fmtSince(snapshot.current.progress.updatedAt)}</p>
              )}
            </div>
          )}
          {(!snapshot.current || snapshot.current.devId !== agent.devId) && agent.startedAt && (
            <p className={styles.empty}>Живой прогресс по задаче недоступен в текущем снимке.</p>
          )}
        </section>
      )}

      {waiting.length > 0 && (
        <section className={styles.queueBlock} aria-label="Очередь агента">
          <h2>Очередь агента</h2>
          <ul className={styles.queueList}>
            {waiting.map((w) => (
              <li key={w.queueId} className={styles.queueItem}>
                <span className={styles.queueId}>#{w.devId}</span>
                {titleOf(w.devId) && <span className={styles.queueTitle}>{titleOf(w.devId)}</span>}
                <span className={styles.queueStatus}>{w.status}</span>
                {w.reason && <span className={styles.queueReason}>{w.reason}</span>}
                <span className={styles.queueTime}>{fmtDateTime(w.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(snapshot.history?.length ?? 0) > 0 && (
        <section className={styles.historyBlock} aria-label="История попыток агента">
          <h2>История попыток</h2>
          <p className={styles.hint}>Последние попытки воркера (общая история, не только этого агента).</p>
          <ul className={styles.historyList}>
            {history
              .sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))
              .slice(0, 8)
              .map((h) => (
                <li key={`${h.queueId}#${h.number}`} className={styles.historyItem}>
                  <button
                    className={styles.historyLink}
                    onClick={() => navigate(`/dev?task=${h.devId}`)}
                    aria-label={`Открыть задачу #${h.devId}`}
                  >
                    #{h.devId}
                  </button>
                  <span
                    className={styles.historyOutcome}
                    data-outcome={h.presentation.outcome}
                    title={h.presentation.note}
                  >
                    {h.presentation.label}
                  </span>
                  <span className={styles.historyTime}>
                    начало {fmtDateTime(h.startedAt)} ·
                    {h.finishedAt ? fmtDuration(h.finishedAt - h.startedAt) : 'в работе'}
                  </span>
                  {h.error && (
                    <span className={styles.historyError} data-outcome={h.presentation.outcome}>
                      {h.error}
                    </span>
                  )}
                </li>
              ))}
          </ul>
        </section>
      )}
    </section>
  );
}
