import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNick } from '@/entities/user';
import { timeAgo } from '@/shared/lib';
import { Button, ErrorBox, Tag } from '@/shared/ui';
import { AREAS, devApi, KINDS, label, type DevTask } from '../model/api';
import styles from './WorkerQueuePanel.module.css';

interface Props {
  tasks: DevTask[];
  /** Что-то изменилось (пересортировка, снятие) — перечитать список задач */
  onChanged: () => void;
  /** Открыть карточку задачи */
  onOpen: (id: number) => void;
}

/**
 * Панель очереди воркера: все queued-задачи трекера в порядке выполнения. Порядок хранит сервер
 * (queued_at), ↑/↓ пересортировывают его целиком, воркер забирает задачи по этому порядку — сверху вниз.
 */
export function WorkerQueuePanel({ tasks, onChanged, onOpen }: Props) {
  const nick = useNick();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
