import { ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Button, Segmented } from '@/shared/ui';
import { fmtDuration, fmtStart, presentWorkerHistory } from '../../model/workerFormat';
import { WorkerAttemptReport } from '../WorkerSession';
import type { ActivityProps } from './WorkerActivity';
import styles from './WorkerActivity.module.css';

/** Каждая строка — отдельная попытка; отчёт читается лениво и строго по ключу этой попытки. */
export function WorkerHistory({ snapshot, tasks, title, onOpen, onRequeue }: ActivityProps) {
  const [filter, setFilter] = useState('all');
  const [all, setAll] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [requeueing, setRequeueing] = useState<number | null>(null);
  const history = presentWorkerHistory(snapshot.history ?? [], tasks).sort(
    (a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0),
  );
  const filtered = history.filter((h) => filter === 'all' || h.presentation.outcome === filter);
  const shown = all ? filtered : filtered.slice(0, 5);
  return (
    <section className={styles.history} aria-label="История попыток воркера">
      <div className={styles.head}>
        <h2>История попыток</h2>
        <span className={styles.meta}>{history.length} в последнем снимке</span>
      </div>
      <Segmented
        className={styles.historyFilters}
        label="Результат попыток"
        value={filter}
        onChange={(v) => {
          setFilter(v);
          setExpanded(null);
          setAll(false);
        }}
        options={[
          { value: 'all', label: 'Все', count: history.length },
          { value: 'failed', label: 'Сбои', count: history.filter((h) => h.presentation.outcome === 'failed').length },
          {
            value: 'warning',
            label: 'С оговоркой',
            count: history.filter((h) => h.presentation.outcome === 'warning').length,
          },
          {
            value: 'completed',
            label: 'Готово',
            count: history.filter((h) => h.presentation.outcome === 'completed').length,
          },
          {
            value: 'cancelled',
            label: 'Отменены',
            count: history.filter((h) => h.presentation.outcome === 'cancelled').length,
          },
        ]}
      />
      {!shown.length && (
        <p className={styles.meta}>
          {history.length ? 'Попыток с таким результатом нет.' : 'Завершённых попыток пока нет.'}
        </p>
      )}
      <ul className={styles.historyList}>
        {shown.map((h) => {
          const key = `${h.queueId}#${h.number}`;
          const open = expanded === key;
          const duration = h.finishedAt ? fmtDuration(h.finishedAt - h.startedAt) : 'в работе';
          return (
            <li key={key} className={styles.entry} data-outcome={h.presentation.outcome}>
              <div className={styles.head}>
                <span className={styles.outcome} data-outcome={h.presentation.outcome} title={h.presentation.note}>
                  {h.presentation.label}
                </span>
                <button
                  className={styles.historyName}
                  onClick={() => onOpen(h.devId)}
                  aria-label={`Открыть задачу ${title(h.devId)}`}
                >
                  {title(h.devId)}
                </button>
                <span className={styles.historyTime}>
                  начало {fmtStart(h.startedAt)} · {duration}
                </span>
                {h.presentation.outcome === 'failed' && !h.taskDone && onRequeue && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={requeueing === h.devId || requeueing !== null}
                    onClick={() => {
                      const requeue = onRequeue;
                      if (!requeue) return;
                      setRequeueing(h.devId);
                      void requeue(h.devId).finally(() => setRequeueing(null));
                    }}
                    aria-label={`Вернуть задачу #${h.devId} в очередь`}
                  >
                    {requeueing === h.devId ? (
                      'Вернуть…'
                    ) : (
                      <>
                        <RefreshCw size={14} /> Вернуть в очередь
                      </>
                    )}
                  </Button>
                )}
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-expanded={open}
                aria-controls={`worker-report-${key}`}
                onClick={() => setExpanded(open ? null : key)}
              >
                {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                {open ? 'Скрыть отчёт' : 'Открыть отчёт'}
              </Button>
              {open && (
                <div id={`worker-report-${key}`} className={styles.report}>
                  <WorkerAttemptReport key={key} taskId={h.devId} attempt={key} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {filtered.length > 5 && (
        <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>
          {all ? 'Показать последние 5' : `Показать все (${filtered.length})`}
        </Button>
      )}
    </section>
  );
}
