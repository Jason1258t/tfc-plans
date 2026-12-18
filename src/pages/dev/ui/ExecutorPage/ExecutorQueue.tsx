import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useNick } from '@/entities/user';
import { ErrorBox } from '@/shared/ui';
import { devApi, DevError, type DevTask, type WorkerSnapshot, type WorkerWaiting } from '../../model/api';
import {
  canonicalQueue,
  laneStamp,
  queueStamp,
  reorderableRows,
  scopedQueueOrder,
  type ExecutorLane,
} from '../../model/executorQueueOrder';
import { refreshWorkerSnapshot, workerStale } from '../../model/useWorkerSnapshot';
import styles from './ExecutorQueue.module.css';

type Drag = { lane: ExecutorLane; id: number; stamp: string };
export function ExecutorQueue({
  snapshot,
  executorId,
  tasks,
  assigned,
  eligible,
  admin,
  unavailable,
  queueLen,
  onChanged,
  renderRow,
}: {
  snapshot: WorkerSnapshot;
  executorId: string;
  tasks: DevTask[] | null;
  assigned: WorkerWaiting[] | null;
  eligible: WorkerWaiting[] | null;
  admin: boolean;
  unavailable: boolean;
  queueLen: number;
  onChanged?: () => void;
  renderRow: (row: WorkerWaiting) => ReactNode;
}) {
  const nick = useNick();
  const saving = useRef(false);
  const drag = useRef<Drag | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<{ previous: string; tasks: DevTask[] } | null>(null);
  const queue = tasks && canonicalQueue(tasks);
  const inputStamp = queue ? queueStamp(queue) : '';
  const shown = confirmed?.previous === inputStamp ? confirmed.tasks : queue;
  const clearDrag = () => {
    drag.current = null;
    setDragging(null);
    setTarget(null);
  };
  const enabled = admin && !unavailable && !workerStale(snapshot) && !!shown?.length && shown.length <= 200;

  async function move(lane: ExecutorLane, id: number, to: number) {
    if (!shown || saving.current || !enabled) return;
    const original = reorderableRows(snapshot, shown, executorId, lane);
    const ids = scopedQueueOrder(
      shown.map((row) => row.id),
      original.map((row) => row.devId),
      id,
      to,
    );
    if (!ids) return;
    saving.current = true;
    clearDrag();
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const [current, fresh] = await Promise.all([devApi.queuedTasks(), devApi.workerSnapshot()]);
      if (
        !fresh ||
        workerStale(fresh) ||
        queueStamp(current) !== queueStamp(shown) ||
        laneStamp(reorderableRows(fresh, current, executorId, lane)) !== laneStamp(original)
      ) {
        setError('Очередь уже изменилась. Порядок не сохранён. Проверьте обновлённый список.');
        return;
      }
      const result = await devApi.reorderQueue(ids, nick);
      if (result.tasks?.map((row) => row.id).join(',') !== ids.join(',')) {
        setError('Сервер не подтвердил новый порядок. Перечитываю очередь.');
        return;
      }
      setConfirmed({ previous: inputStamp, tasks: result.tasks });
      setNotice(`Порядок сохранён. Задача #${id} перемещена.`);
    } catch (e) {
      setError(
        e instanceof DevError && e.status === 409
          ? `Порядок не сохранён. ${e.message}`
          : 'Не удалось сохранить порядок. Проверьте связь и попробуйте ещё раз.',
      );
    } finally {
      saving.current = false;
      setBusy(false);
      onChanged?.();
      void refreshWorkerSnapshot();
    }
  }

  function list(lane: ExecutorLane, rows: WorkerWaiting[], label: string) {
    const position = new Map(shown?.map((task, i) => [task.id, i]));
    const moveRows = enabled && shown ? reorderableRows(snapshot, shown, executorId, lane) : [];
    const stamp = `${shown ? queueStamp(shown) : ''}:${laneStamp(moveRows)}`;
    const sorted = rows
      .slice()
      .sort((a, b) => (position.get(a.devId) ?? Infinity) - (position.get(b.devId) ?? Infinity));
    return (
      <ul className={styles.list} aria-label={label} aria-busy={busy}>
        {sorted.map((row) => {
          const index = moveRows.indexOf(row);
          const reorderable = moveRows.length > 1 && index >= 0;
          return (
            <li
              key={row.queueId}
              className={styles.row}
              data-dragging={dragging === row.devId}
              data-drop={target === row.devId && reorderable}
              onDragOver={(event) => {
                if (!reorderable || !drag.current || drag.current.lane !== lane || drag.current.id === row.devId)
                  return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setTarget(row.devId);
              }}
              onDrop={(event) => {
                if (!reorderable || !drag.current || drag.current.lane !== lane) return;
                event.preventDefault();
                const current = drag.current;
                clearDrag();
                if (current.stamp !== stamp) {
                  setError('Очередь изменилась во время перетаскивания. Попробуйте ещё раз.');
                  return;
                }
                void move(lane, current.id, row.devId);
              }}
            >
              {reorderable && (
                <div className={styles.controls}>
                  <span
                    className={styles.grip}
                    draggable={!busy}
                    title="Перетащить внутри этой группы"
                    aria-hidden="true"
                    onDragStart={(event) => {
                      if (saving.current) {
                        event.preventDefault();
                        return;
                      }
                      drag.current = { lane, id: row.devId, stamp };
                      setDragging(row.devId);
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', String(row.devId));
                    }}
                    onDragEnd={clearDrag}
                  >
                    <GripVertical size={16} />
                  </span>
                  <button
                    type="button"
                    disabled={busy || index === 0}
                    aria-label={`Поднять задачу #${row.devId} в очереди исполнителя`}
                    onClick={() => void move(lane, row.devId, moveRows[index - 1].devId)}
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    type="button"
                    disabled={busy || index === moveRows.length - 1}
                    aria-label={`Опустить задачу #${row.devId} в очереди исполнителя`}
                    onClick={() => void move(lane, row.devId, moveRows[index + 1].devId)}
                  >
                    <ArrowDown size={15} />
                  </button>
                </div>
              )}
              <div className={styles.rowContent}>{renderRow(row)}</div>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      {admin && (
        <p className={styles.hint}>
          {enabled
            ? 'Стрелки и перетаскивание меняют порядок внутри группы. Позиции других исполнителей сохраняются.'
            : 'Чтобы менять порядок, нужны полный список задач и свежий снимок воркера.'}
        </p>
      )}
      <p className={styles.notice} role="status">
        {busy ? 'Сохраняю порядок…' : notice}
      </p>
      {error && <ErrorBox>{error}</ErrorBox>}
      {assigned === null ? (
        <p className={styles.hint}>Список не опубликован. Последнее известное число ожидающих задач: {queueLen}.</p>
      ) : assigned.length ? (
        list('assigned', assigned, 'Назначенные задачи')
      ) : (
        <p className={styles.hint}>Нет назначенных задач.</p>
      )}
      {!!eligible?.length && (
        <>
          <h3 className={styles.groupTitle}>Может взять, ещё не назначены</h3>
          {list('eligible', eligible, 'Совместимые неназначенные задачи')}
        </>
      )}
    </>
  );
}
