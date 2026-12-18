import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, EmptyState, ErrorBox } from '@/shared/ui';
import { useExecutor } from '../../model/useExecutor';
import { executorScope } from '../../model/executorScope';
import { useExecutorAdmin } from '../../model/useExecutorAdmin';
import { devApi, type DevTask, type WorkerInstance, type WorkerSnapshot } from '../../model/api';
import { refreshWorkerSnapshot, workerStale } from '../../model/useWorkerSnapshot';
import {
  fmtCount,
  fmtDateTime,
  fmtDuration,
  fmtSince,
  fmtTokens,
  presentWorkerHistory,
} from '../../model/workerFormat';
import { WorkerAttemptReport, WorkerSession } from '../WorkerSession';
import { WorkerProgressBar } from '../WorkerProgressBar';
import styles from './ExecutorPage.module.css';

const STATUS = { idle: 'Готов к работе', busy: 'Работает', paused: 'Пауза', offline: 'Нет связи' };

/** Страница исполнителя показывает только подтверждённые данные его записи очереди. */
export function ExecutorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { instance, snapshot, tasks, loaded, error } = useExecutor();
  const back = (
    <Button size="sm" variant="ghost" onClick={() => navigate('/dev/executors')}>
      ← К исполнителям
    </Button>
  );

  if (!loaded)
    return (
      <section className={styles.page}>
        <p role="status">Загружаю исполнителя…</p>
      </section>
    );
  if (!instance || !snapshot)
    return (
      <section className={styles.page}>
        {back}
        {error ? (
          <ErrorBox>{error}</ErrorBox>
        ) : (
          <EmptyState>
            Исполнитель «{id}» не найден. Откройте список воркера и выберите доступного исполнителя.
          </EmptyState>
        )}
      </section>
    );

  return (
    <ExecutorWorkspace
      key={instance.id}
      instance={instance}
      snapshot={snapshot}
      tasks={tasks}
      error={error}
      onOpen={(id) => navigate(`/dev?task=${id}`)}
      showBack
    />
  );
}

export function ExecutorWorkspace({
  instance,
  snapshot,
  tasks,
  error,
  onOpen,
  showBack = false,
}: {
  instance: WorkerInstance;
  snapshot: WorkerSnapshot;
  tasks: DevTask[] | null;
  error: string | null;
  onOpen: (id: number) => void;
  showBack?: boolean;
}) {
  const navigate = useNavigate();
  const [report, setReport] = useState<string | null>(null);
  const scope = executorScope(snapshot, instance);
  const stale = workerStale(snapshot);
  const { current, taskId, queueId } = scope;
  const taskTitle = tasks?.find((task) => task.id === taskId)?.title;
  const candidates = Object.values(snapshot.activeByProvider ?? {}).filter(
    (entry) => !!queueId && entry?.queueId === queueId && entry?.devId === taskId,
  );
  const active = candidates.length === 1 ? candidates[0] : null;
  const attempt = current?.attempt;
  const progress = current?.progress;
  const startedAt = attempt?.startedAt ?? current?.startedAt ?? active?.startedAt;
  const legacyHistory = (snapshot.history ?? []).filter(
    (entry) => !!queueId && entry.queueId === queueId && entry.devId === taskId && entry.executorId == null,
  );
  const history = presentWorkerHistory(scope.history ?? legacyHistory, tasks).sort(
    (a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0),
  );
  const selected = history.find((entry) => `${entry.queueId}#${entry.number}` === report);
  const status = stale ? 'Нет свежих данных' : instance.paused ? 'Пауза исполнителя' : STATUS[instance.status];
  const Heading = showBack ? 'h1' : 'h2';

  return (
    <section className={showBack ? styles.page : undefined} aria-label={`Исполнитель ${instance.name}`}>
      <header className={styles.head}>
        <div>
          {showBack && (
            <Button size="sm" variant="ghost" onClick={() => navigate('/dev/executors')}>
              ← К исполнителям
            </Button>
          )}
          <Heading>{instance.name}</Heading>
          <p className={styles.subtitle}>
            {instance.role === 'test' ? 'Тестовый исполнитель' : 'Основной исполнитель'} · {instance.provider}
          </p>
        </div>
        <span className={styles.status} data-state={stale ? 'offline' : instance.paused ? 'paused' : instance.status}>
          {status}
        </span>
      </header>
      {error && <ErrorBox>Не удалось обновить состояние: {error}. Показан последний полученный снимок.</ErrorBox>}
      {stale && (
        <p className={styles.notice}>
          Состояние получено {fmtSince(snapshot.publishedAt)}. Текущая работа и готовность исполнителя не подтверждены.
        </p>
      )}
      <ExecutorControls key={instance.id} instance={instance} snapshot={snapshot} unavailable={Boolean(error)} />
      <section className={styles.card} aria-label="Состояние исполнителя">
        <h2>Сейчас</h2>
        <dl className={styles.metrics}>
          <div>
            <dt>Задач в очереди</dt>
            <dd>{instance.queueLen}</dd>
          </div>
          <div>
            <dt>Модель текущей попытки</dt>
            <dd>{active?.model ?? 'Не опубликована'}</dd>
          </div>
          {active?.tier && (
            <div>
              <dt>Тир модели</dt>
              <dd>{active.tier}</dd>
            </div>
          )}
          {startedAt && (
            <div>
              <dt>Начало попытки</dt>
              <dd>{fmtDateTime(startedAt)}</dd>
            </div>
          )}
        </dl>
        {taskId ? (
          <Button className={styles.taskLink} variant="ghost" onClick={() => onOpen(taskId)}>
            #{taskId}
            {taskTitle ? ` · ${taskTitle}` : ''} →
          </Button>
        ) : (
          <p className={styles.hint}>
            {stale ? 'В последнем снимке текущей задачи нет.' : 'Текущая задача не назначена.'}
          </p>
        )}
        {taskId && !current && (
          <p className={styles.hint}>Подробности этой попытки не опубликованы. Доступна карточка назначенной задачи.</p>
        )}
      </section>
      {current && (
        <section className={styles.card} aria-label="Прогресс текущей попытки">
          <h2>{stale ? 'Последний известный прогресс' : 'Текущая попытка'}</h2>
          <dl className={styles.metrics}>
            <div>
              <dt>Попытка</dt>
              <dd>{attempt?.number ?? '—'}</dd>
            </div>
            <div>
              <dt>Шагов</dt>
              <dd>{fmtCount(progress?.steps) ?? '—'}</dd>
            </div>
            <div>
              <dt>Вызовов инструментов</dt>
              <dd>{fmtCount(progress?.toolCalls) ?? '—'}</dd>
            </div>
            <div>
              <dt>Активное время</dt>
              <dd>{fmtDuration(attempt?.activeMs) ?? '—'}</dd>
            </div>
            <div>
              <dt>{progress?.tokenUsageScope === 'session' ? 'Токены сессии' : 'Токены последнего шага'}</dt>
              <dd>{progress?.tokens ? fmtTokens(progress.tokens) : '—'}</dd>
            </div>
          </dl>
          <WorkerProgressBar progress={progress ?? null} plan={progress?.plan ?? null} />
          {progress?.error && <ErrorBox>{progress.error}</ErrorBox>}
          {progress?.updatedAt && <p className={styles.hint}>Обновлено {fmtSince(progress.updatedAt)}</p>}
          {!stale && attempt && (
            <details className={styles.details}>
              <summary>Живой журнал попытки</summary>
              <LiveSession
                key={`${current.queueId}#${attempt.number}`}
                taskId={current.devId}
                attempt={attempt.number}
              />
            </details>
          )}
        </section>
      )}
      <section className={styles.card} aria-label="История исполнителя">
        <h2>{scope.history ? 'История исполнителя' : 'Попытки текущей записи очереди'}</h2>
        {!scope.history && <p className={styles.hint}>Отдельная история этого исполнителя не опубликована.</p>}
        {scope.historicalAttributionIncomplete && (
          <p className={styles.hint}>Старые попытки без ID исполнителя здесь не показаны.</p>
        )}
        {history.length ? (
          <ul className={styles.history}>
            {history.map((entry) => {
              const key = `${entry.queueId}#${entry.number}`;
              return (
                <li key={key}>
                  <div>
                    <Button size="sm" variant="ghost" onClick={() => onOpen(entry.devId)}>
                      #{entry.devId} {tasks?.find((task) => task.id === entry.devId)?.title}
                    </Button>
                    <strong>Попытка {entry.number}</strong>
                    <span
                      className={styles.outcome}
                      data-outcome={entry.presentation.outcome}
                      title={entry.presentation.note}
                    >
                      {' '}
                      {entry.presentation.label}
                    </span>
                  </div>
                  <p className={styles.hint}>
                    {fmtDateTime(entry.startedAt)} ·{' '}
                    {entry.finishedAt ? fmtDuration(entry.finishedAt - entry.startedAt) : 'Ещё не завершена'}
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-expanded={report === key}
                    onClick={() => setReport(report === key ? null : key)}
                  >
                    {report === key ? 'Скрыть отчёт' : 'Открыть отчёт'}
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.hint}>
            {scope.history
              ? 'Нет опубликованных попыток этого исполнителя.'
              : 'Нет сохранённых попыток, связанных с текущей записью очереди. История всех задач доступна на панели воркера.'}
          </p>
        )}
        {selected && report && <WorkerAttemptReport key={report} taskId={selected.devId} attempt={report} />}
      </section>
      <section className={styles.card} aria-label="Очередь исполнителя">
        <h2>Очередь исполнителя</h2>
        {scope.assigned === null ? (
          <p className={styles.hint}>
            Список не опубликован. Последнее известное число ожидающих задач: {instance.queueLen}.
          </p>
        ) : scope.assigned.length ? (
          <ul className={styles.history}>
            {scope.assigned.map((row) => (
              <li key={row.queueId}>
                <Button size="sm" variant="ghost" onClick={() => onOpen(row.devId)}>
                  #{row.devId} {tasks?.find((t) => t.id === row.devId)?.title}
                </Button>
                {row.reason && <span className={styles.hint}>{row.reason}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.hint}>Нет назначенных задач.</p>
        )}
        {!!scope.eligible?.length && (
          <>
            <h3>Может взять, ещё не назначены</h3>
            <ul className={styles.history}>
              {scope.eligible.map((row) => (
                <li key={row.queueId}>
                  <Button size="sm" variant="ghost" onClick={() => onOpen(row.devId)}>
                    #{row.devId} {tasks?.find((t) => t.id === row.devId)?.title}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
        {showBack && (
          <Button size="sm" onClick={() => navigate('/dev?section=queue')}>
            Открыть общую очередь
          </Button>
        )}
      </section>
    </section>
  );
}

const ACK_SNAPSHOT_TIMEOUT_MS = 15_000;

function ExecutorControls({
  instance,
  snapshot,
  unavailable,
}: {
  instance: WorkerInstance;
  snapshot: WorkerSnapshot;
  unavailable: boolean;
}) {
  const admin = useExecutorAdmin();
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [ack, setAck] = useState<{ executorId: string; paused: boolean; previousPublishedAt: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canControl =
    admin &&
    typeof instance.paused === 'boolean' &&
    instance.status !== 'offline' &&
    !unavailable &&
    !workerStale(snapshot);
  const scopedAck = ack?.executorId === instance.id ? ack : null;
  const reconciled =
    scopedAck !== null && snapshot.publishedAt > scopedAck.previousPublishedAt && instance.paused === scopedAck.paused;
  const pendingSnapshot = scopedAck !== null && !reconciled;

  useEffect(() => {
    if (!scopedAck) return;
    if (reconciled || !canControl) setAck(null);
  }, [scopedAck, reconciled, canControl]);

  useEffect(() => {
    if (!scopedAck) return;
    const timeout = setTimeout(() => {
      setAck(null);
      setMessage('Действие подтверждено сервером, но обновлённый снимок ещё не получен.');
    }, ACK_SNAPSHOT_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [scopedAck]);

  const control = async () => {
    if (!canControl || workerStale(snapshot) || saving.current || pendingSnapshot) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const requested = !instance.paused;
      const result = await devApi.executorControl(instance.id, requested ? 'pause' : 'resume');
      if (result.executorId !== instance.id || result.paused !== requested) {
        throw new Error('Сервер не подтвердил действие для этого исполнителя.');
      }
      setAck({ ...result, previousPublishedAt: snapshot.publishedAt });
      setMessage(result.paused ? 'Пауза этого исполнителя подтверждена.' : 'Работа этого исполнителя возобновлена.');
      await refreshWorkerSnapshot();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось изменить состояние исполнителя.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <section className={styles.card} aria-label="Управление исполнителем">
      <h2>Управление исполнителем</h2>
      {!admin ? (
        <p className={styles.hint}>Действия доступны администратору.</p>
      ) : !canControl ? (
        <p className={styles.hint}>
          Адресное управление недоступно: нет свежего подтверждения возможностей этого исполнителя.
        </p>
      ) : (
        <Button disabled={busy || pendingSnapshot} onClick={() => void control()}>
          {busy && !scopedAck
            ? 'Выполняю…'
            : (scopedAck?.paused ?? instance.paused)
              ? 'Возобновить этого исполнителя'
              : 'Поставить этого исполнителя на паузу'}
        </Button>
      )}
      {message && (
        <p role="status">
          {message}
          {pendingSnapshot ? ' Жду обновлённый снимок.' : ''}
        </p>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
    </section>
  );
}

/** Подписка на живой журнал открывается только по запросу пользователя. */
function LiveSession({ taskId, attempt }: { taskId: number; attempt: number }) {
  const [shown, setShown] = useState(false);
  return shown ? (
    <WorkerSession taskId={taskId} attempt={attempt} />
  ) : (
    <Button size="sm" onClick={() => setShown(true)}>
      Подключить журнал
    </Button>
  );
}
