import { OCW, workerTaskUrl } from '../../model/ocw';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, EmptyState, ErrorBox, Modal } from '@/shared/ui';
import { useExecutor } from '../../model/useExecutor';
import { scopedInstance, executorRoleLabel, providerLabel } from '../../model/executorProvider';
import { executorScope } from '../../model/executorScope';
import { activeExecutionPhaseAssessment, instancePhase } from '../../model/executorPhase';
import { useExecutorAdmin } from '../../model/useExecutorAdmin';
import { controlGate, type DevTask, type WorkerInstance, type WorkerSnapshot } from '../../model/api';
import { controlWorker, refreshWorkerSnapshot, workerStale } from '../../model/useWorkerSnapshot';
import { fmtDateTime, fmtDuration, fmtSince, presentWorkerHistory } from '../../model/workerFormat';
import { WorkerAttemptReport } from '../WorkerSession';
import { WorkerActivity } from '../WorkerActivity';
import { QueueExecutorTransfer } from '../QueueExecutorTransfer';
import { ExecutorQueue } from './ExecutorQueue';
import styles from './ExecutorPage.module.css';

// Вернуть виджет после доработки распределения задач между исполнителями.
const SHOW_EXECUTOR_QUEUE = false;

/** Страница исполнителя показывает только подтверждённые данные его записи очереди. */
export function ExecutorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { instance, snapshot, tasks, loaded, error, reload } = useExecutor();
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
      onOpen={(id) => navigate(workerTaskUrl(id))}
      onQueueChanged={() => void reload()}
      showBack
    />
  );
}

export function ExecutorWorkspace({
  instance: rawInstance,
  snapshot,
  tasks,
  error,
  onOpen,
  onQueueChanged,
  activityAside,
  showBack = false,
}: {
  instance: WorkerInstance;
  snapshot: WorkerSnapshot;
  tasks: DevTask[] | null;
  error: string | null;
  onOpen: (id: number) => void;
  onQueueChanged?: () => void;
  activityAside?: ReactNode;
  showBack?: boolean;
}) {
  const navigate = useNavigate();
  const [transferNotice, setTransferNotice] = useState('');
  const transferAdmin = useExecutorAdmin() && !OCW;
  const instance = scopedInstance(snapshot, rawInstance);
  const scope = executorScope(snapshot, instance);
  const stale = workerStale(snapshot);
  const { current, taskId, queueId } = scope;
  const candidates = (
    snapshot.activeByExecutor
      ? [snapshot.activeByExecutor[instance.id]]
      : Object.values(snapshot.activeByProvider ?? {})
  ).filter((entry) => {
    if (
      !entry ||
      !queueId ||
      entry.provider !== instance.provider ||
      entry.queueId !== queueId ||
      entry.devId !== taskId
    )
      return false;
    const assessment = activeExecutionPhaseAssessment(snapshot, entry, instance.id);
    return !assessment || assessment.identityMatches;
  });
  const active = candidates.length === 1 ? candidates[0] : null;
  const attempt = current?.attempt;
  const startedAt = attempt?.startedAt ?? current?.startedAt ?? active?.startedAt;
  const legacyHistory = (snapshot.history ?? []).filter(
    (entry) => !!queueId && entry.queueId === queueId && entry.devId === taskId && entry.executorId == null,
  );
  const history = presentWorkerHistory(scope.history ?? legacyHistory, tasks).sort(
    (a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0),
  );
  const queue = tasks ? tasks.filter((task) => task.status === 'queued').map((task) => task.id) : null;
  const phase = instancePhase(snapshot, instance, stale, undefined, queue);
  const Heading = showBack ? 'h1' : 'h2';
  const activity = (
    <WorkerActivity
      source={{ current, taskId, stale, phase }}
      title={(id) => tasks?.find((task) => task.id === id)?.title ?? 'Открыть задачу'}
      onOpen={onOpen}
    />
  );

  return (
    <section className={showBack ? styles.page : styles.embedded} aria-label={`Исполнитель ${instance.name}`}>
      <header className={styles.head}>
        <div>
          {showBack && (
            <Button size="sm" variant="ghost" onClick={() => navigate('/dev/executors')}>
              ← К исполнителям
            </Button>
          )}
          <Heading>{instance.name}</Heading>
          <p className={styles.subtitle}>
            {executorRoleLabel(instance)} · {providerLabel(instance.provider)}
          </p>
        </div>
        <span className={styles.status} data-state={phase.state}>
          {phase.text}
        </span>
      </header>
      {error && <ErrorBox>Не удалось обновить состояние: {error}. Показан последний полученный снимок.</ErrorBox>}
      {stale && (
        <p className={styles.notice}>
          Состояние получено {fmtSince(snapshot.publishedAt)}. Текущая работа и готовность исполнителя не подтверждены.
        </p>
      )}
      <ExecutorControls key={instance.id} instance={instance} snapshot={snapshot} unavailable={Boolean(error)} />
      {activityAside ? (
        <div className={styles.activityRow}>
          {activity}
          {activityAside}
        </div>
      ) : (
        activity
      )}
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
      </section>
      {SHOW_EXECUTOR_QUEUE && (
        <section className={styles.card} aria-label="Очередь исполнителя">
          <h2>Очередь исполнителя</h2>
          {transferNotice && <p role="status">{transferNotice}</p>}
          <ExecutorQueue
            snapshot={snapshot}
            executorId={instance.id}
            tasks={tasks}
            assigned={scope.assigned}
            eligible={scope.eligible}
            admin={transferAdmin}
            unavailable={stale || Boolean(error)}
            queueLen={instance.queueLen}
            onChanged={onQueueChanged}
            renderRow={(row) => {
              const task = tasks?.find((task) => task.id === row.devId) ?? null;
              return (
                <>
                  <ExecutorTaskLink id={row.devId} title={task?.title} onOpen={onOpen} />
                  {row.reason && <span className={styles.hint}>{row.reason}</span>}
                  <QueueExecutorTransfer
                    admin={transferAdmin}
                    snapshot={snapshot}
                    snapshotError={error}
                    task={task}
                    onResult={setTransferNotice}
                  />
                </>
              );
            }}
          />
        </section>
      )}
      {showBack && (
        <Button size="sm" onClick={() => navigate('/dev?section=queue')}>
          Открыть общую очередь
        </Button>
      )}
      <ExecutorHistory
        history={history}
        scoped={scope.history !== null}
        incomplete={scope.historicalAttributionIncomplete}
        tasks={tasks}
        onOpen={onOpen}
      />
    </section>
  );
}

const RECENT_ATTEMPTS = 5;
type PresentedAttempts = ReturnType<typeof presentWorkerHistory>;

function ExecutorTaskLink({ id, title, onOpen }: { id: number; title?: string; onOpen: (id: number) => void }) {
  const name = title ? `#${id} ${title}` : `#${id}`;
  return (
    <Button className={styles.taskLink} size="sm" variant="ghost" title={name} onClick={() => onOpen(id)}>
      <span>{name}</span>
    </Button>
  );
}

function ExecutorHistory({
  history,
  scoped,
  incomplete,
  tasks,
  onOpen,
}: {
  history: PresentedAttempts;
  scoped: boolean;
  incomplete: boolean;
  tasks: DevTask[] | null;
  onOpen: (id: number) => void;
}) {
  const [showFull, setShowFull] = useState(false);
  const title = scoped ? 'История исполнителя' : 'Попытки текущей записи очереди';
  const opener = useRef<HTMLSpanElement>(null);
  const close = () => {
    setShowFull(false);
    requestAnimationFrame(() => opener.current?.querySelector('button')?.focus());
  };
  return (
    <section className={styles.card} aria-label="История исполнителя">
      <div className={styles.historyHead}>
        <h2>{title}</h2>
        {!!history.length && (
          <span ref={opener}>
            <Button size="sm" variant="ghost" aria-haspopup="dialog" onClick={() => setShowFull(true)}>
              Вся история ({history.length})
            </Button>
          </span>
        )}
      </div>
      {!scoped && <p className={styles.hint}>Отдельная история этого исполнителя не опубликована.</p>}
      {incomplete && <p className={styles.hint}>Старые попытки без ID исполнителя здесь не показаны.</p>}
      {history.length ? (
        <ExecutorHistoryList entries={history.slice(0, RECENT_ATTEMPTS)} tasks={tasks} onOpen={onOpen} />
      ) : (
        <p className={styles.hint}>
          {scoped
            ? 'Нет опубликованных попыток этого исполнителя.'
            : 'Нет сохранённых попыток, связанных с текущей записью очереди. История всех задач доступна на панели воркера.'}
        </p>
      )}
      {showFull && (
        <Modal title={title} onClose={close} initialFocus="[data-executor-history-scroll]">
          <div
            className={styles.historyScroll}
            data-executor-history-scroll=""
            role="region"
            aria-label="Список всех попыток"
            tabIndex={0}
          >
            <ExecutorHistoryList
              entries={history}
              tasks={tasks}
              onOpen={(id) => {
                setShowFull(false);
                onOpen(id);
              }}
            />
          </div>
        </Modal>
      )}
    </section>
  );
}

function ExecutorHistoryList({
  entries,
  tasks,
  onOpen,
}: {
  entries: PresentedAttempts;
  tasks: DevTask[] | null;
  onOpen: (id: number) => void;
}) {
  const [report, setReport] = useState<string | null>(null);
  return (
    <ul className={styles.history}>
      {entries.map((entry) => {
        const key = `${entry.queueId}#${entry.number}`;
        const opened = report === key;
        return (
          <li key={key}>
            <div className={styles.attemptHead}>
              <ExecutorTaskLink
                id={entry.devId}
                title={tasks?.find((task) => task.id === entry.devId)?.title}
                onOpen={onOpen}
              />
              <strong>Попытка {entry.number}</strong>
              <span
                className={styles.outcome}
                data-outcome={entry.presentation.outcome}
                title={entry.presentation.note}
              >
                {entry.presentation.label}
              </span>
            </div>
            <p className={styles.hint}>
              {fmtDateTime(entry.startedAt)} ·{' '}
              {entry.finishedAt ? fmtDuration(entry.finishedAt - entry.startedAt) : 'Ещё не завершена'}
            </p>
            <Button size="sm" variant="ghost" aria-expanded={opened} onClick={() => setReport(opened ? null : key)}>
              {opened ? 'Скрыть отчёт' : 'Открыть отчёт'}
            </Button>
            {opened && <WorkerAttemptReport key={key} taskId={entry.devId} attempt={key} />}
          </li>
        );
      })}
    </ul>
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
  const blocked = useSyncExternalStore(controlGate.subscribe, controlGate.blocked);
  const canControl =
    !blocked &&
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
      const result = await controlWorker(snapshot, requested, instance.id);
      if (result.executorId !== instance.id || result.paused !== requested) {
        throw new Error('Сервер не подтвердил действие для этого исполнителя.');
      }
      if (!OCW) setAck({ ...result, paused: requested, previousPublishedAt: snapshot.publishedAt });
      setMessage(result.paused ? 'Пауза этого исполнителя подтверждена.' : 'Работа этого исполнителя возобновлена.');
      if (!OCW) await refreshWorkerSnapshot();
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
      ) : blocked ? (
        <p role="status">{blocked}</p>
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
      {!blocked && message && (
        <p role="status">
          {message}
          {pendingSnapshot ? ' Жду обновлённый снимок.' : ''}
        </p>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
    </section>
  );
}
