import { cx } from '@/shared/lib';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/shared/ui';
import { devApi, type DevTask, type ModelCatalogRow, type WorkerInstance, type WorkerSnapshot } from '../../model/api';
import { useTaskSessions } from '../../model/useTaskSessions';
import { useWorkerSnapshot } from '../../model/useWorkerSnapshot';
import {
  fmtCount,
  fmtDateTime,
  fmtDuration,
  fmtSince,
  fmtTokens,
  presentWorkerHistory,
  workerAttemptPresentation,
} from '../../model/workerFormat';
import { useExecutor } from '../../model/useExecutor';
import { WorkerAttemptReport } from '../WorkerSession';
import { WorkerSession } from '../WorkerSession';
import { WorkerProgressBar } from '../WorkerProgressBar';
import { TokenUsageWidget } from '../TokenUsageWidget';
import styles from './ExecutorPage.module.css';

/** Страница инстанса исполнителя /dev/executor/:id — полная активность воркера этого инстанса. */
export function ExecutorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const ctx = useExecutor();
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

  const instance = ctx.instance;
  const label = instance ? instance.name : id;

  if (!loaded) {
    return (
      <section className={styles.page} aria-label={`Исполнитель ${label}`}>
        <p className={styles.empty}>Загружаю состояние инстанса…</p>
      </section>
    );
  }
  if (snapshotError) {
    return (
      <section className={styles.page} aria-label={`Исполнитель ${label}`}>
        <p className={styles.problem}>Не удалось загрузить состояние инстанса: {snapshotError}</p>
      </section>
    );
  }
  if (!instance || !snapshot) {
    return (
      <section className={styles.page} aria-label={`Исполнитель ${label}`}>
        <p className={styles.empty}>Исполнитель не найден в снимке воркера.</p>
      </section>
    );
  }

  return (
    <ExecutorContent
      instance={instance}
      snapshot={snapshot}
      tasks={tasks}
      modelRow={ctx.modelRow}
      navigate={navigate}
    />
  );
}

interface ExecutorContentProps {
  instance: WorkerInstance;
  snapshot: WorkerSnapshot;
  tasks: DevTask[] | null;
  modelRow: ModelCatalogRow | null;
  navigate: ReturnType<typeof useNavigate>;
}

/** Основное содержимое страницы инстанса. Хук useTaskSessions вызывается здесь безусловно. */
function ExecutorContent({ instance, snapshot, tasks, modelRow, navigate }: ExecutorContentProps) {
  const label = instance.name;
  const provider = instance.provider;

  const currentDevId = instance.current?.devId;
  const currentTitle = tasks?.find((t) => t.id === currentDevId)?.title ?? null;
  const attempt = snapshot.current?.attempt;
  const progress = snapshot.current?.progress;
  const startedAt = attempt?.startedAt ?? snapshot.current?.startedAt ?? null;
  const activeMs = attempt?.activeMs ?? null;

  const {
    sessions: taskSessions,
    tokens: totalTokens,
    steps: totalSteps,
    error: sessionsError,
  } = useTaskSessions(currentDevId ?? 0);

  /** История попыток этого инстанса — попытки его текущей задачи из снимка воркера. */
  const history = presentWorkerHistory(snapshot.history ?? [], tasks);
  const instanceHistory = currentDevId
    ? history.filter((h) => h.devId === currentDevId).sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))
    : [];

  /** Очередь этого инстанса — ждущие задачи с его провайдером. */
  const waiting = (snapshot.waiting ?? [])
    .filter((w) => w.provider === instance.provider)
    .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));

  /** Сессии текущей задачи с итогом токенов от сервера (#672). */
  const serverSessions = taskSessions?.flatMap((s) => s.usage ?? []) ?? [];

  return (
    <section className={styles.page} aria-label={`Исполнитель ${label}`}>
      <header className={styles.head}>
        <Button size="sm" variant="ghost" onClick={() => navigate(-1)} aria-label="Назад к сводке исполнителей">
          ← Назад
        </Button>
        <div>
          <h1>{label}</h1>
          <p className={styles.subtitle}>
            Инстанс исполнителя · роль {instance.role === 'test' ? 'тестовый' : 'основной'} · провайдер {provider}
          </p>
        </div>
      </header>

      {/* Шапка: имя, роль, провайдер, агент, модель, конфигурация, состояние и причина */}
      <section className={styles.card} aria-label="Инстанс исполнителя">
        <h2>Инстанс исполнителя</h2>
        <dl className={styles.statusList}>
          <div className={styles.statusRow}>
            <dt>Имя</dt>
            <dd className={styles.value}>{instance.name}</dd>
          </div>
          <div className={styles.statusRow}>
            <dt>Роль</dt>
            <dd className={styles.value}>{instance.role === 'test' ? 'Тестовый' : 'Основной'}</dd>
          </div>
          <div className={styles.statusRow}>
            <dt>Провайдер</dt>
            <dd className={styles.value}>{provider}</dd>
          </div>
          {modelRow && (
            <div className={styles.statusRow}>
              <dt>Модель</dt>
              <dd className={styles.value}>{modelRow.name}</dd>
            </div>
          )}
          {modelRow?.tier && (
            <div className={styles.statusRow}>
              <dt>Тир модели</dt>
              <dd className={styles.value}>Тир {modelRow.tier}</dd>
            </div>
          )}
          <div className={styles.statusRow}>
            <dt>Состояние</dt>
            <dd
              className={cx(
                styles.value,
                instance.status === 'busy' ? styles.ok : instance.status === 'idle' ? styles.muted : styles.bad,
              )}
            >
              {instance.status === 'busy'
                ? 'Работает'
                : instance.status === 'idle'
                  ? 'Готов к работе'
                  : instance.status}
            </dd>
          </div>
          <div className={styles.statusRow}>
            <dt>Текущая задача</dt>
            <dd className={styles.value}>
              {currentDevId ? (
                <button
                  className={styles.taskLink}
                  onClick={() => navigate(`/dev?task=${currentDevId}`)}
                  aria-label={`Открыть задачу #${currentDevId}`}
                >
                  #{currentDevId} {currentTitle ? `· ${currentTitle}` : ''}
                </button>
              ) : (
                '—'
              )}
            </dd>
          </div>
          <div className={styles.statusRow}>
            <dt>Очередь инстанса</dt>
            <dd className={styles.value}>{instance.queueLen > 0 ? String(instance.queueLen) : '—'}</dd>
          </div>
          {startedAt && (
            <div className={styles.statusRow}>
              <dt>Задача начата</dt>
              <dd className={styles.value}>{fmtDateTime(startedAt)}</dd>
            </div>
          )}
          {instance.status === 'paused' && (
            <div className={styles.statusRow}>
              <dt>Простой</dt>
              <dd className={styles.value}>Очередь инстанса на паузе</dd>
            </div>
          )}
          {ctxError(snapshot) && (
            <div className={styles.statusRow}>
              <dt>Ошибка</dt>
              <dd className={cx(styles.value, styles.bad)}>{ctxError(snapshot)}</dd>
            </div>
          )}
        </dl>
        {ctxError(snapshot) && <p className={styles.problem}>{ctxError(snapshot)}</p>}
      </section>

      {/* Активность: токены, время, попытки, шаги, живая консоль, отчёты прошлых */}
      {currentDevId && (
        <>
          <section className={styles.card} aria-label="Активность инстанса">
            <h2>Активность</h2>
            <dl className={styles.metricsGrid}>
              <div className={styles.metric}>
                <dt>Попытка</dt>
                <dd className={styles.value}>{attempt?.number ?? '—'}</dd>
              </div>
              <div className={styles.metric}>
                <dt>Шаги</dt>
                <dd className={styles.value}>{fmtCount(progress?.steps) ?? '—'}</dd>
              </div>
              <div className={styles.metric}>
                <dt>Инструменты</dt>
                <dd className={styles.value}>{fmtCount(progress?.toolCalls) ?? '—'}</dd>
              </div>
              <div className={styles.metric}>
                <dt>В работе</dt>
                <dd className={styles.value}>{fmtDuration(activeMs) ?? fmtSince(startedAt ?? undefined) ?? '—'}</dd>
              </div>
              <div className={styles.metric}>
                <dt>Токены сессии</dt>
                <dd className={styles.value}>{progress?.tokens ? fmtTokens(progress.tokens) : '—'}</dd>
              </div>
              {totalTokens !== null && (
                <div className={styles.metric}>
                  <dt>Всего по сессиям задачи</dt>
                  <dd className={styles.value}>
                    {fmtCount(totalTokens)} · {totalSteps} шагов
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section className={styles.card} aria-label="Прогресс задачи">
            <h2>Прогресс работы</h2>
            <WorkerProgressBar progress={progress ?? null} plan={progress?.plan ?? null} />
          </section>

          <section className={styles.card} aria-label="Консоль текущей попытки">
            <h2>Консоль текущей попытки</h2>
            <WorkerSession taskId={currentDevId} attempt={attempt?.number} />
            {progress?.error && <p className={styles.problem}>Ошибка прогресса: {progress.error}</p>}
            {progress?.updatedAt && <p className={styles.updated}>Прогресс обновлён {fmtSince(progress.updatedAt)}</p>}
          </section>

          {serverSessions.length > 0 && (
            <section className={styles.card} aria-label="Токены по сессиям задачи">
              <h2>Токены по сессиям задачи</h2>
              <TokenUsageWidget usage={serverSessions} total={totalTokens ?? null} />
              {sessionsError && <p className={styles.problem}>{sessionsError}</p>}
            </section>
          )}

          {instanceHistory.length > 0 && (
            <section className={styles.card} aria-label="Отчёты прошлых попыток инстанса">
              <h2>Отчёты прошлых попыток инстанса</h2>
              <p className={styles.hint}>История содержит только попытки этого инстанса.</p>
              <ul className={styles.historyList}>
                {instanceHistory.map((h) => {
                  const key = `${h.queueId}#${h.number}`;
                  const duration = h.finishedAt ? fmtDuration(h.finishedAt - h.startedAt) : 'в работе';
                  const pres = workerAttemptPresentation(h, undefined, true);
                  return (
                    <li key={key} className={styles.historyItem}>
                      <div className={styles.historyHead}>
                        <span
                          className={cx(styles.historyOutcome, styles[`outcome-${pres.outcome}`])}
                          title={pres.note ?? undefined}
                        >
                          {pres.label}
                        </span>
                        <button
                          className={styles.taskLink}
                          onClick={() => navigate(`/dev?task=${h.devId}`)}
                          aria-label={`Открыть задачу #${h.devId}`}
                        >
                          #{h.devId}
                        </button>
                        <span className={styles.historyTime}>
                          начало {fmtDateTime(h.startedAt)} · {duration}
                        </span>
                      </div>
                      <WorkerAttemptReport taskId={h.devId} attempt={key} />
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}

      {/* Своя история попыток инстанса (если нет текущей задачи или нет попыток) */}
      {(!currentDevId || instanceHistory.length === 0) && snapshot.history?.length && (
        <section className={styles.card} aria-label="История попыток инстанса">
          <h2>История попыток инстанса</h2>
          <p className={styles.empty}>Инстанс не имеет завершённых попыток в последнем снимке воркера.</p>
        </section>
      )}

      {/* Своя очередь инстанса */}
      {waiting.length > 0 && (
        <section className={styles.card} aria-label="Очередь инстанса">
          <h2>Очередь инстанса</h2>
          <ul className={styles.queueList}>
            {waiting.map((w) => {
              const title = tasks?.find((t) => t.id === w.devId)?.title;
              return (
                <li key={w.queueId} className={styles.queueItem}>
                  <span className={styles.queueId}>#{w.devId}</span>
                  {title && <span className={styles.queueTitle}>{title}</span>}
                  <span className={styles.queueStatus}>{w.status}</span>
                  {w.reason && <span className={styles.queueReason}>{w.reason}</span>}
                  <span className={styles.queueTime}>{fmtDateTime(w.createdAt)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Оценки скорости и качества (#683) */}
      {modelRow && (
        <section className={styles.card} aria-label="Оценки модели инстанса">
          <h2>Оценки модели</h2>
          <dl className={styles.ratingList}>
            <div className={styles.ratingRow}>
              <dt>Скорость</dt>
              <dd className={styles.value}>
                {modelRow.speedMsPerAttempt != null ? `${Math.round(modelRow.speedMsPerAttempt)} мс/попытка` : '—'}
              </dd>
            </div>
            <div className={styles.ratingRow}>
              <dt>Стабильность</dt>
              <dd className={styles.value}>
                {modelRow.stability != null ? `${Math.round(modelRow.stability * 100)} %` : '—'}
              </dd>
            </div>
            <div className={styles.ratingRow}>
              <dt>Качество</dt>
              <dd className={styles.value}>
                {modelRow.qualityTokensPerAttempt != null
                  ? `${Math.round(modelRow.qualityTokensPerAttempt)} токен/попытку`
                  : '—'}
              </dd>
            </div>
            <div className={styles.ratingRow}>
              <dt>Попыток</dt>
              <dd className={styles.value}>{modelRow.attempts}</dd>
            </div>
            <div className={styles.ratingRow}>
              <dt>Успешно</dt>
              <dd className={styles.value}>{modelRow.completed}</dd>
            </div>
            <div className={styles.ratingRow}>
              <dt>Ошибок</dt>
              <dd className={styles.value}>{modelRow.failed}</dd>
            </div>
          </dl>
          {modelRow.attempts === 0 && <p className={styles.hint}>Замеров оценок ещё нет.</p>}
        </section>
      )}

      <p className={styles.source}>Данные: снимок воркера (GET /dev/worker) и сессии задач (GET /dev/sessions/:id).</p>
    </section>
  );
}

function ctxError(snapshot: WorkerSnapshot): string | null {
  return snapshot.error ?? snapshot.syncError ?? null;
}
