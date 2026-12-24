import { OCW } from '../../model/ocw';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/shared/ui';
import { DotMatrix, moon } from '@/shared/ui/DotMatrix';
import type { WorkerSnapshot } from '../../model/api';
import { canonicalQueueView, queuesMatch } from '../../model/queueSync';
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
 * порядке, по queued_at). Совпали по составу и порядку — фиолетовый Focus; разошлись — голубой Orbit и кнопка с очередью,
 * которая сейчас в воркере. Очередь неизвестна (нет связи — снимок старый; задачи сайта не загружены) — кнопки нет:
 * воркер мог уйти вперёд, а сравнивать не с чем. Матрица и текст — один блок: на узкой карточке текст переносится
 * внутри него. Текущую принятую задачу исключаем из очереди сайта: подготовка окружения идёт до статуса doing.
 */
export function QueueSync({ snapshot, queue, title, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  const stale = workerStale(snapshot);
  const waiting = snapshot.waiting ?? [];
  const canonical = canonicalQueueView(snapshot, queue, { stale });
  const synced = !canonical.contradiction && queuesMatch(snapshot, queue);
  const unknown =
    queue === null
      ? OCW
        ? 'Сверка очереди недоступна без полного списка номеров задач'
        : 'Очередь сайта не загружена'
      : stale
        ? 'Очередь воркера недоступна'
        : canonical.present && !canonical.fresh
          ? 'Нет свежего подтверждения канонической очереди'
          : null;
  const state = unknown ? 'unknown' : synced ? 'synced' : 'outdated';
  const shown = state === 'outdated';
  return (
    <>
      <div className={styles.sync} data-state={state}>
        <span className={styles.syncState}>
          <DotMatrix
            active
            pattern={unknown ? moon : synced ? 'plasma' : 'orbit'}
            shape={!unknown && synced ? 'circle' : 'square'}
            grid={!unknown && synced ? 13 : 9}
            size={48}
          />
          <span className={styles.syncText}>
            {unknown ??
              (canonical.contradiction
                ? 'Данные очереди расходятся — ожидаем сверку'
                : synced
                  ? 'Очередь синхронизирована'
                  : 'Ожидаем синхронизацию очереди')}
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
      {canonical.notice && (
        <div data-canonical-queue={canonical.state}>
          <p className={styles.meta} role="status">
            {canonical.notice}
          </p>
          {canonical.state === 'empty' &&
            canonical.archivalLocalPending != null &&
            canonical.archivalLocalPending > 0 && (
              <p className={styles.meta}>
                Архивные локальные pending: {canonical.archivalLocalPending} — историческое число, не активные задачи.
              </p>
            )}
        </div>
      )}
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
