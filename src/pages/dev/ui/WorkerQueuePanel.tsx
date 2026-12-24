import { useServiceQueue } from '../model/useServiceQueue';
import { ServiceQueue } from './ServiceQueue';
import { OCW, type ServiceTask } from '../model/ocw';
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, GripVertical, X } from 'lucide-react';
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNick } from '@/entities/user';
import { timeAgo } from '@/shared/lib';
import { Button, ErrorBox, Tag } from '@/shared/ui';
import { DotClock, DotMatrix } from '@/shared/ui/DotMatrix';
import { AREAS, controlGate, devApi, KINDS, label, type DevTask } from '../model/api';
import { useExecutorAdmin } from '../model/useExecutorAdmin';
import { QueueExecutorTransfer } from './QueueExecutorTransfer';
import { useWorkerSnapshot } from '../model/useWorkerSnapshot';
import { instanceViews } from '../model/agents';
import { providerLabel } from '../model/executorProvider';
import { migrationProjection } from '../model/migrationQueue';
import { Link } from 'react-router-dom';
import { fmtDateTime } from '../model/workerFormat';

import { WorkerHistory, WorkerStatus } from './WorkerActivity';
import { ExecutorWorkspace } from './ExecutorPage';
import { WorkerNavigation } from './WorkerNavigation';

import styles from './WorkerQueuePanel.module.css';

interface Props {
  native: ServiceTask[];
  onService: (id: string) => void;
  /** Задачи трекера; null — ещё не загружены (очередь сайта неизвестна) */
  tasks: DevTask[] | null;
  /** Что-то изменилось (пересортировка, снятие) — перечитать список задач */
  onChanged: () => void;
  /** Открыть карточку задачи */
  onOpen: (id: number) => void;
}

/** Название задачи для снимка: в нём только номера, заголовки берём из загруженного списка */
const useTitles = (tasks: DevTask[]) => {
  const titles = useMemo(() => new Map(tasks.map((t) => [t.id, t.title])), [tasks]);
  return (devId: number) => `#${devId}${titles.get(devId) ? ` ${titles.get(devId)}` : ''}`;
};

/**
 * Панель очереди воркера: все queued-задачи трекера в порядке выполнения. Порядок хранит сервер
 * (queued_at), ↑/↓ пересортировывают его целиком, воркер сверяет свой порядок с ним перед каждым
 * запуском и по циклу сверки — забирает задачи по этому порядку сверху вниз.
 * Рядом — живой снимок воркера (он публикует его на сервер сборки): текущая задача с прогрессом попытки,
 * индикатор синхронизации очередей (свои ждущие записи воркер показывает по кнопке и только при рассинхроне),
 * недавние попытки, ресурсы и пауза.
 */
export function WorkerQueuePanel({ tasks, onChanged, onOpen, native, onService }: Props) {
  const service = useServiceQueue();
  const nick = useNick();
  const blocked = useSyncExternalStore(controlGate.subscribe, controlGate.blocked);
  const readOnly = !!OCW || !!blocked;
  const transferAdmin = useExecutorAdmin() && !readOnly;
  const { snapshot, loaded, error: snapshotError } = useWorkerSnapshot();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const drag = useRef<{ id: number; order: string } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [drop, setDrop] = useState<{ id: number; after: boolean } | null>(null);
  const [notice, setNotice] = useState('');

  const clearDrag = () => {
    drag.current = null;
    setDragging(null);
    setDrop(null);
  };
  const title = useTitles(tasks ?? []);
  const primary = snapshot?.instances?.find((instance) => instance.role === 'primary') ?? null;
  const migration = migrationProjection(snapshot);

  const queue = useMemo(
    () =>
      (tasks ?? [])
        .filter((t) => t.status === 'queued')
        // Как на сервере (order=queue): без штампа — в конец, иначе панели разойдутся с очередью
        .sort(
          (a, b) =>
            (a.queuedAt ?? Number.MAX_SAFE_INTEGER) - (b.queuedAt ?? Number.MAX_SAFE_INTEGER) ||
            (OCW ? a.id - b.id : 0),
        ),
    [tasks],
  );

  const canonicalIds = OCW ? (service.data?.numbers ?? null) : tasks ? queue.map((t) => t.id) : null;
  const secondary =
    snapshot && (snapshot.instances ?? []).some((i) => i.id === 'freellmapi')
      ? instanceViews(snapshot, [], canonicalIds).find((i) => i.id === 'freellmapi')
      : null;

  const activeCount = !snapshot
    ? null
    : snapshot.instances
      ? snapshot.instances.filter((instance) => instance.current).length
      : snapshot.activeByProvider
        ? Object.values(snapshot.activeByProvider).filter(Boolean).length
        : snapshot.current !== undefined
          ? Number(Boolean(snapshot.current))
          : null;

  const run = async (fn: () => Promise<unknown>) => {
    if (readOnly || saving.current) return;
    saving.current = true;
    clearDrag();
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const move = (i: number, dir: -1 | 1) => {
    const ids = queue.map((t) => t.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    void run(async () => {
      await devApi.reorderQueue(ids, nick);
      setNotice(`Задача #${queue[i].id} перемещена на позицию ${i + dir + 1}`);
    });
  };
  /** Сразу в начало или конец очереди — тем же полным порядком, что и стрелки */
  const jump = (i: number, to: 'start' | 'end') => {
    const ids = queue.map((t) => t.id);
    const [id] = ids.splice(i, 1);
    const pos = to === 'start' ? 0 : ids.length;
    if (pos === i) return;
    ids.splice(pos, 0, id);
    void run(async () => {
      await devApi.reorderQueue(ids, nick);
      setNotice(`Задача #${id} в очереди ${to === 'start' ? 'первая' : 'последняя'} (${pos + 1} из ${ids.length})`);
    });
  };
  const release = (t: DevTask) => void run(() => devApi.update(t.id, t.rev, { status: 'todo' }, nick));

  const requeueTask = (devId: number) => {
    const t = (tasks ?? []).find((x) => x.id === devId);
    if (!t) return Promise.resolve();
    return run(async () => {
      await devApi.requeue(devId, nick);
      setNotice(`Задача #${devId} возвращена в очередь`);
    });
  };

  const workerCard = snapshot && (
    <section aria-label="Общее управление воркером" className={styles.workerCard}>
      <h2 className={styles.heading}>Управление всем воркером</h2>
      <p className={styles.hint}>Эти операции действуют на весь воркер, а не на одного исполнителя.</p>
      <WorkerStatus snapshot={snapshot} title={title} onOpen={onOpen} queue={canonicalIds} />
    </section>
  );

  const queueView = OCW ? (
    <ServiceQueue
      service={service}
      native={native}
      tasks={tasks}
      snapshot={snapshot}
      onService={onService}
      onOpen={onOpen}
      onChanged={onChanged}
    />
  ) : (
    <>
      <h2 className={styles.heading}>
        Общая очередь <span>{tasks ? queue.length : '…'}</span>
      </h2>
      <p className={styles.hint}>
        {blocked ?? (
          <>
            Воркер берёт задачи сверху вниз. Перетаскивайте за ручку или используйте стрелки: ↑/↓ — на шаг, вторая пара
            — сразу в начало или конец очереди. «Снять с очереди» возвращает задачу в «Надо».
          </>
        )}
      </p>
      <p className={styles.notice} role="status">
        {busy && <DotMatrix active pattern="scan" size={16} />}
        {busy ? 'Сохраняю изменения очереди…' : notice}
      </p>
      {error && <ErrorBox>{error}</ErrorBox>}
      {!tasks ? (
        <p className={styles.hint} role="status">
          Загружаю очередь задач…
        </p>
      ) : !queue.length ? (
        <p className={styles.empty}>Очередь пуста — задачи ставит кнопка «Передать воркеру» в карточке задачи.</p>
      ) : (
        <ul className={styles.list} aria-label="Очередь задач воркера" aria-busy={busy}>
          {queue.map((t, i) => (
            <li
              key={t.id}
              className={styles.row}
              data-task-id={t.id}
              data-dragging={dragging === t.id}
              data-drop={drop?.id === t.id ? (drop.after ? 'after' : 'before') : undefined}
              onDragOver={(e) => {
                if (!drag.current || saving.current) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                const rect = e.currentTarget.getBoundingClientRect();
                setDrop({ id: t.id, after: e.clientY > rect.top + rect.height / 2 });
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null);
              }}
              onDrop={(e) => {
                if (!drag.current || saving.current) return;
                e.preventDefault();
                const source = drag.current;
                const order = queue.map((t) => t.id).join(',');
                const after =
                  e.clientY >
                  e.currentTarget.getBoundingClientRect().top + e.currentTarget.getBoundingClientRect().height / 2;
                clearDrag();
                if (source.order !== order) {
                  setError('Очередь изменилась во время перетаскивания. Повторите действие.');
                  return;
                }
                if (source.id === t.id) return;
                const ids = queue.map((t) => t.id).filter((id) => id !== source.id);
                ids.splice(ids.indexOf(t.id) + (after ? 1 : 0), 0, source.id);
                if (ids.join(',') === order) return;
                void run(async () => {
                  await devApi.reorderQueue(ids, nick);
                  setNotice(`Задача #${source.id} перемещена на позицию ${ids.indexOf(source.id) + 1}`);
                });
              }}
            >
              <div className={styles.orderControls}>
                <button
                  className={styles.handle}
                  draggable={!readOnly && !busy}
                  disabled={readOnly || busy}
                  aria-label={`Перетащить задачу #${t.id}`}
                  title="Перетащить задачу"
                  onDragStart={(e) => {
                    if (saving.current) {
                      e.preventDefault();
                      return;
                    }
                    drag.current = { id: t.id, order: queue.map((t) => t.id).join(',') };
                    setDragging(t.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(t.id));
                  }}
                  onDragEnd={clearDrag}
                >
                  <GripVertical size={18} />
                </button>
                <span className={styles.pos}>{i + 1}</span>
                <span className={styles.arrows}>
                  <button
                    aria-label={`Передвинуть выше задачу #${t.id}`}
                    disabled={readOnly || busy || i === 0}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    aria-label={`Передвинуть ниже задачу #${t.id}`}
                    disabled={readOnly || busy || i === queue.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown size={14} />
                  </button>
                </span>
                <span className={styles.jumps}>
                  <button
                    aria-label={`Переместить задачу #${t.id} в начало очереди`}
                    title="В начало очереди"
                    disabled={readOnly || busy || i === 0}
                    onClick={() => jump(i, 'start')}
                  >
                    <ArrowUpToLine size={14} />
                  </button>
                  <button
                    aria-label={`Переместить задачу #${t.id} в конец очереди`}
                    title="В конец очереди"
                    disabled={readOnly || busy || i === queue.length - 1}
                    onClick={() => jump(i, 'end')}
                  >
                    <ArrowDownToLine size={14} />
                  </button>
                </span>
              </div>
              <button className={styles.main} title={t.title} onClick={() => onOpen(t.id)}>
                <span className={styles.title}>
                  <b>#{t.id}</b> {t.title}
                </span>
              </button>
              <span className={styles.meta}>
                <Tag>{label(KINDS, t.kind)}</Tag>
                {t.area && <Tag>{label(AREAS, t.area)}</Tag>}
                <span>в очереди {timeAgo(t.queuedAt ?? t.updatedAt)}</span>
                {snapshot?.waiting
                  ?.filter((w) => w.devId === t.id && w.status === 'blocked')
                  .map((w) => (
                    <span className={styles.blocked} key={w.queueId}>
                      {w.reason || 'Ждёт ресурсов'}
                    </span>
                  ))}
              </span>
              {transferAdmin && (
                <div className={styles.transferArea}>
                  <QueueExecutorTransfer
                    admin={transferAdmin}
                    snapshot={snapshot}
                    snapshotError={snapshotError}
                    task={t}
                    onResult={setNotice}
                  />
                </div>
              )}
              <Button
                className={styles.release}
                size="sm"
                variant="ghost"
                disabled={readOnly || busy}
                onClick={() => release(t)}
                aria-label={`Снять с очереди задачу #${t.id}`}
              >
                <X size={14} /> Снять с очереди
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
  return (
    <div className={styles.studio}>
      <WorkerNavigation />
      <header className={styles.studioHead}>
        <div>
          <h2>Обзор работы</h2>
          <p>Текущие задачи, ожидание и последние результаты</p>
        </div>
        <div className={styles.headActions}>
          <DotClock />
        </div>
      </header>

      <dl className={styles.summary} aria-label="Сводка работы воркера">
        <div>
          <dt>В работе</dt>
          <dd>{activeCount ?? '—'}</dd>
        </div>
        <div>
          <dt>В очереди</dt>
          <dd>{OCW ? (service.data?.rows.length ?? '—') : tasks ? queue.length : '—'}</dd>
        </div>
        <div>
          <dt>Ожидают условий запуска</dt>
          <dd>{snapshot ? (snapshot.waiting?.filter((item) => item.status === 'blocked').length ?? '—') : '—'}</dd>
        </div>
      </dl>
      {snapshot && primary ? (
        <ExecutorWorkspace
          key={primary.id}
          instance={primary}
          snapshot={snapshot}
          tasks={tasks}
          error={snapshotError}
          onQueueChanged={onChanged}
          onOpen={onOpen}
          activityAside={workerCard}
        />
      ) : snapshot ? (
        <>
          <p className={styles.hint}>
            Основной исполнитель не указан в снимке. Текущую задачу нельзя привязать к нему.
          </p>
          {workerCard}
        </>
      ) : null}
      {secondary && (
        <section aria-label="Второй исполнитель" className={styles.workerCard}>
          <h2 className={styles.heading}>
            <Link to="/dev/executor/freellmapi">{secondary.name}</Link>
          </h2>
          <p className={styles.hint}>
            {providerLabel(secondary.provider)} · {secondary.statusText} · В ожидании: {secondary.queueLen}
          </p>
          {secondary.current && (
            <Button size="sm" variant="ghost" onClick={() => onOpen(secondary.current!.devId)}>
              {title(secondary.current.devId)}
            </Button>
          )}
          {secondary.model && <p className={styles.hint}>Модель текущей задачи: {secondary.model}</p>}
        </section>
      )}
      {snapshotError && !primary && <ErrorBox>Не удалось обновить состояние воркера: {snapshotError}</ErrorBox>}
      {!snapshot && loaded && !snapshotError && <p className={styles.hint}>Воркер ещё не публиковал состояние.</p>}
      {!snapshot && !loaded && (
        <p className={styles.hint} role="status">
          <DotMatrix active pattern="pulse" size={16} /> Загружаю состояние воркера…
        </p>
      )}
      {queueView}
      {migration && (
        <details className={styles.workerCard}>
          <summary className={styles.heading}>Сверка миграции · {migration.rows.length} записей</summary>
          <p className={styles.hint}>
            Срез от {fmtDateTime(migration.cutCreatedAt)}, не текущая очередь. Архивировано записей:{' '}
            {migration.archivedRecords}.{migration.globalHold ? ' Исторический HOLD действует.' : ''}
          </p>
          <ul aria-label="Зафиксированные записи миграции">
            {migration.rows.map((row) => (
              <li key={row.devId}>
                <strong>{title(row.devId)}</strong> · {row.project ?? 'Без проекта'} · поколение {row.generation} ·{' '}
                {row.disposition}
              </li>
            ))}
          </ul>
        </details>
      )}
      {snapshot && (
        <div className={styles.workerBottom} aria-label="Общая история воркера">
          <WorkerHistory
            snapshot={snapshot}
            tasks={tasks}
            title={title}
            onOpen={onOpen}
            onRequeue={readOnly ? undefined : requeueTask}
          />
        </div>
      )}
    </div>
  );
}
