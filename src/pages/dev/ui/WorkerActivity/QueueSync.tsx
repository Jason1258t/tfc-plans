import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/shared/ui';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { WorkerSnapshot } from '../../model/api';
import { queuesMatch } from '../../model/queueSync';
import { workerStale } from '../../model/useWorkerSnapshot';
import styles from './WorkerActivity.module.css';

interface Props {
  snapshot: WorkerSnapshot;
  /** devId задач сайта в статусе queued — в том порядке, в котором их возьмёт воркер; null — задачи не загружены */
  queue: number[] | null;
  title: (devId: number) => string;
  onOpen: (id: number) => void;
}

/**
 * Синхронизация очереди: сайт хранит редактируемую очередь, воркер — свою (снимок; выполняет он её в том же
 * порядке, по queued_at). Совпали по составу и порядку — зелёный индикатор; разошлись — жёлтый и кнопка с очередью,
 * которая сейчас в воркере. Очередь неизвестна (нет связи — снимок старый; задачи сайта не загружены) — кнопки нет:
 * воркер мог уйти вперёд, а сравнивать не с чем. Матрица и текст — один блок: на узкой карточке текст переносится
 * внутри него. Текущую принятую задачу исключаем из очереди сайта: подготовка окружения идёт до статуса doing.
 */
export function QueueSync({ snapshot, queue, title, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  const stale = workerStale(snapshot);
  const waiting = snapshot.waiting ?? [];
  const synced = queuesMatch(snapshot, queue);
  const unknown =
    queue === null ? 'Очередь сайта не загружена' : stale ? 'Нет связи — очередь воркера неизвестна' : null;
  const state = unknown ? 'unknown' : synced ? 'synced' : 'outdated';
  const shown = state === 'outdated';
  return (
    <>
      <div className={styles.sync} data-state={state}>
        <span className={styles.syncState}>
          <DotMatrix
            active={!unknown}
            pattern={synced ? 'plasma' : 'orbit'}
            lattice={synced ? 'circle' : 'square'}
            grid={synced ? 13 : 9}
            size={48}
          />
          <span className={styles.syncText}>
            {unknown ??
              (synced ? 'Очередь воркера совпадает с очередью сайта' : 'Очередь воркера расходится с очередью сайта')}
          </span>
        </span>
        {shown && (
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={open}
            aria-controls="worker-own-queue"
            onClick={() => setOpen(!open)}
          >
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            {open ? 'Скрыть очередь воркера' : 'Показать очередь воркера'}
          </Button>
        )}
      </div>
      {shown && open && (
        <ul id="worker-own-queue" className={styles.workerQueue} aria-label="Очередь воркера">
          {waiting.length ? (
            waiting.map((entry, i) => (
              <li key={entry.queueId}>
                <span className={styles.workerQueuePos}>{i + 1}</span>
                <button className={styles.task} onClick={() => onOpen(entry.devId)}>
                  {title(entry.devId)}
                </button>
                <span className={styles.workerQueueReason}>
                  {entry.reason || (entry.status === 'blocked' ? 'Ждёт ресурсов' : 'Ждёт запуска')}
                </span>
              </li>
            ))
          ) : (
            <li className={styles.meta}>Очередь воркера пуста.</li>
          )}
        </ul>
      )}
    </>
  );
}
