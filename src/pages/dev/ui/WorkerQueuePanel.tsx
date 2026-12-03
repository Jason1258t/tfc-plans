import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNick } from '@/entities/user';
import { cx, timeAgo } from '@/shared/lib';
import { Button, ErrorBox, Tag } from '@/shared/ui';
import { AREAS, devApi, KINDS, label, type DevTask, type WorkerSnapshot } from '../model/api';
import { fmtCount, fmtGiB, fmtSince, fmtTokens, RESOURCE_MODE } from '../model/workerFormat';
import { useWorkerSnapshot, workerStale } from '../model/useWorkerSnapshot';
import styles from './WorkerQueuePanel.module.css';

interface Props {
  tasks: DevTask[];
  /** Что-то изменилось (пересортировка, снятие) — перечитать список задач */
  onChanged: () => void;
  /** Открыть карточку задачи */
  onOpen: (id: number) => void;
}

const OUTCOME: Record<string, string> = { completed: 'готово', failed: 'сбой', cancelled: 'отменена' };

/** Название задачи для снимка: в нём только номера, заголовки берём из загруженного списка */
const useTitles = (tasks: DevTask[]) => {
  const titles = useMemo(() => new Map(tasks.map((t) => [t.id, t.title])), [tasks]);
  return (devId: number) => `#${devId}${titles.get(devId) ? ` ${titles.get(devId)}` : ''}`;
};

/**
 * Панель очереди воркера: все queued-задачи трекера в порядке выполнения. Порядок хранит сервер
 * (queued_at), ↑/↓ пересортировывают его целиком, воркер забирает задачи по этому порядку — сверху вниз.
 * Рядом — живой снимок воркера (он публикует его на сервер сборки): текущая задача с прогрессом попытки,
 * ждущие записи, недавние попытки, ресурсы и пауза.
 */
export function WorkerQueuePanel({ tasks, onChanged, onOpen }: Props) {
  const nick = useNick();
  const { snapshot, loaded } = useWorkerSnapshot();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const title = useTitles(tasks);

  const queue = useMemo(
    () =>
      tasks
        .filter((t) => t.status === 'queued')
        .sort((a, b) => (a.queuedAt ?? a.updatedAt) - (b.queuedAt ?? b.updatedAt)),
    [tasks],
  );

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const move = (i: number, dir: -1 | 1) => {
    const ids = queue.map((t) => t.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    void run(() => devApi.reorderQueue(ids, nick));
  };
  const release = (t: DevTask) => void run(() => devApi.update(t.id, t.rev, { status: 'todo' }, nick));

  return (
    <div>
      {snapshot ? <WorkerStatus snapshot={snapshot} title={title} onOpen={onOpen} /> : null}
      {!snapshot && loaded && <p className={styles.hint}>Воркер ещё не публиковал состояние.</p>}
      <p className={styles.hint} role="status">
        Порядок выполнения: воркер берёт задачи сверху вниз. Снять с очереди — «Надо», задача вернётся в общий список.
      </p>
      {error && <ErrorBox>{error}</ErrorBox>}
      {!queue.length ? (
        <p className={styles.empty}>Очередь пуста — задачи ставит кнопка «Передать воркеру» в карточке задачи.</p>
      ) : (
        <ul className={styles.list}>
          {queue.map((t, i) => (
            <li key={t.id} className={styles.row}>
              <span className={styles.pos}>{i + 1}</span>
              <span className={styles.arrows}>
                <button
                  aria-label={`Передвинуть выше задачу #${t.id}`}
                  disabled={busy || i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  aria-label={`Передвинуть ниже задачу #${t.id}`}
                  disabled={busy || i === queue.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown size={14} />
                </button>
              </span>
              <button className={styles.main} onClick={() => onOpen(t.id)}>
                <span className={styles.title}>
                  <b>#{t.id}</b> {t.title}
                </span>
              </button>
              <span className={styles.meta}>
                <Tag>{label(KINDS, t.kind)}</Tag>
                {t.area && <Tag>{label(AREAS, t.area)}</Tag>}
                <span>в очереди {timeAgo(t.queuedAt ?? t.updatedAt)}</span>
              </span>
              <Button
                className={styles.release}
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => release(t)}
                aria-label={`Снять с очереди задачу #${t.id}`}
              >
                <X size={14} /> Снять с очереди
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Живой снимок воркера: свежесть, текущая задача с прогрессом попытки, ждущие, недавние, ресурсы */
function WorkerStatus({
  snapshot,
  title,
  onOpen,
}: {
  snapshot: WorkerSnapshot;
  title: (devId: number) => string;
  onOpen: (id: number) => void;
}) {
  const stale = workerStale(snapshot);
  const { resources, current, waiting, history } = snapshot;
  const tokens = fmtTokens(current?.progress?.tokens);
  const tools = fmtCount(current?.progress?.toolCalls);
  const running = fmtSince(current?.startedAt);
  return (
    <section className={cx(styles.snapshot, stale && styles.stale)} aria-label="Состояние воркера">
      <p className={styles.snapshotHead}>
        <b>Воркер</b>
        {snapshot.host && <span>на {snapshot.host}</span>}
        <span className={stale ? styles.noLink : styles.fresh}>
          {stale ? `нет связи, снимок ${timeAgo(snapshot.publishedAt)}` : `снимок ${timeAgo(snapshot.publishedAt)}`}
        </span>
        {snapshot.paused && <Tag>Пауза — новые задачи не запускаются</Tag>}
        {snapshot.model && (
          <span className={styles.muted}>
            модель {snapshot.model}
            {snapshot.modelReady === false ? ' — ключ недоступен' : snapshot.modelReady ? '' : ' — не проверена'}
          </span>
        )}
      </p>
      {snapshot.error && <p className={styles.workerError}>Ошибка воркера: {snapshot.error}</p>}
      {resources && (
        <p className={styles.line}>
          Ресурсы: {RESOURCE_MODE[resources.mode ?? 'unknown'] ?? resources.mode}
          {fmtGiB(resources.availableMiB) && ` · свободно ${fmtGiB(resources.availableMiB)}`}
          {resources.minecraft ? ' · идёт Minecraft' : ''}
        </p>
      )}
      {current ? (
        <p className={styles.line}>
          Выполняет{' '}
          <button className={styles.ref} onClick={() => onOpen(current.devId)}>
            {title(current.devId)}
          </button>
          {current.attempt && ` · попытка ${current.attempt.number}`}
          {running && `, ${running}`}
          {tokens && ` · токены ${tokens}`}
          {tools && ` · вызовы инструментов: ${tools}`}
        </p>
      ) : (
        <p className={styles.line}>Сейчас ничего не выполняет.</p>
      )}
      {!!waiting?.length && (
        <p className={styles.line}>
          Ждут:{' '}
          {waiting.map((w, i) => (
            <span key={w.queueId}>
              {i > 0 && ', '}
              <button className={styles.ref} onClick={() => onOpen(w.devId)}>
                #{w.devId}
              </button>
              {w.status === 'blocked' ? ' (ждёт ресурсов)' : ''}
            </span>
          ))}
        </p>
      )}
      {!!history?.length && (
        <p className={styles.line}>
          Недавние попытки:{' '}
          {history.slice(0, 5).map((h, i) => (
            <span key={`${h.queueId}-${h.number}`}>
              {i > 0 && ' · '}
              <button className={styles.ref} onClick={() => onOpen(h.devId)}>
                #{h.devId}
              </button>{' '}
              — {OUTCOME[h.outcome] ?? h.outcome}
              {h.error ? ` (${h.error.slice(0, 60)})` : ''}
              {h.finishedAt ? `, ${timeAgo(h.finishedAt)}` : ''}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}
