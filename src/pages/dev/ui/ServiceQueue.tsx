import { workerStale } from '../model/useWorkerSnapshot';
import { useEffect, useState } from 'react';
import { Button, ErrorBox, Select } from '@/shared/ui';
import { serviceDetail, type DevTask, type WorkerSnapshot, type ServiceDetail } from '../model/api';
import { serviceNumber, type ServiceTask } from '../model/ocw';
import type { useServiceQueue } from '../model/useServiceQueue';
import styles from './ServiceQueue.module.css';

const states = new Map([
  ['open', 'Открыта'],
  ['queued', 'В очереди'],
  ['claimed', 'Взята в работу'],
  ['in-progress', 'В работе'],
  ['review', 'На проверке'],
  ['finished', 'Готово'],
  ['done', 'Готово'],
  ['dropped', 'Снята'],
  ['released', 'Освобождена'],
]);

export function ServiceDetails({ id }: { id: string }) {
  const [task, setTask] = useState<ServiceDetail | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    serviceDetail(id).then(
      (data) => {
        if (active) setTask(data);
      },
      (e) => {
        if (active) setError(e.message);
      },
    );
    return () => {
      active = false;
    };
  }, [id, version]);
  return (
    <section className={styles.detail} aria-label="Данные TaskService">
      <div className={styles.tools}>
        <code>{id}</code>
        <Button
          size="sm"
          disabled={!task && !error}
          onClick={() => {
            setTask(null);
            setError('');
            setVersion((n) => n + 1);
          }}
        >
          Обновить задачу
        </Button>
      </div>
      {error ? (
        <ErrorBox>{error}</ErrorBox>
      ) : !task ? (
        <p role="status">Загружаю задачу…</p>
      ) : (
        <>
          <h3>{task.title}</h3>
          <p>
            {states.get(task.state) ?? 'Состояние неизвестно'} · Ревизия {task.rev} ·{' '}
            {task.project || 'Проект не указан'}
          </p>
          <p>Назначение — {task.executor || 'не указано'}</p>
          {task.claimHolder && <p>Задачу взял {task.claimHolder}</p>}
          {task.workerMayTake === false && <p>Запуск воркером запрещён</p>}
          {task.body && <p className={styles.body}>{task.body}</p>}
          {!!task.dependsOn?.length && <p>Зависимости — {task.dependsOn.join(', ')}</p>}
          {!!task.notes?.length && (
            <details>
              <summary>Журнал задачи ({task.notes.length})</summary>
              {task.notes.map((note, index) => (
                <p key={index} className={styles.body}>
                  {note.author && <strong>{note.author} · </strong>}
                  {note.text}
                </p>
              ))}
            </details>
          )}
        </>
      )}
    </section>
  );
}

interface Props {
  service: ReturnType<typeof useServiceQueue>;
  native: ServiceTask[];
  tasks: DevTask[] | null;
  snapshot: WorkerSnapshot | null;
  onService: (ref: string) => void;
  onOpen: (id: number) => void;
}
export function ServiceQueue({
  service: { data, error, busy, reload },
  native,
  tasks,
  snapshot,
  onService,
  onOpen,
}: Props) {
  const [project, setProject] = useState('');
  const [executor, setExecutor] = useState('');
  const rows = data?.rows ?? [];
  const projects = [...new Set(rows.map((t) => t.project).filter((p): p is string => !!p))].sort();
  const executors = [...new Set(rows.map((t) => t.executor).filter((v): v is string => !!v))].sort();
  const matches = rows
    .map((task, i) => ({ task, position: i + 1 }))
    .filter(
      ({ task }) =>
        (!project || task.project === project) &&
        (!executor || (executor === '-' ? !task.executor : task.executor === executor.slice(1))),
    );
  const queued = new Set(rows.map((t) => t.id));
  const other = native.filter((t) => t.state !== 'queued' && !queued.has(t.id));
  const known = new Map(tasks?.map((t) => [t.id, t.serviceRef]));
  return (
    <section className={styles.queue} aria-label="Очередь TaskService">
      <div className={styles.tools}>
        <h2>Очередь TaskService</h2>
        <Button size="sm" disabled={busy} onClick={() => void reload()}>
          Обновить очередь
        </Button>
      </div>
      <p className={styles.hint}>
        В этой панели можно проверить очередь и назначения. Постановка, снятие, смена порядка и исполнителя, повторный
        запуск недоступны.
      </p>
      <div className={styles.filters}>
        <label>
          Проект
          <Select value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">Все проекты</option>
            {project && !projects.includes(project) && <option>{project}</option>}
            {projects.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </label>
        <label>
          Назначение
          <Select value={executor} onChange={(e) => setExecutor(e.target.value)}>
            <option value="">Все назначения</option>
            <option value="-">Без назначения</option>
            {executor.startsWith('+') && !executors.includes(executor.slice(1)) && (
              <option value={executor}>{executor.slice(1)}</option>
            )}
            {executors.map((v) => (
              <option key={v} value={'+' + v}>
                {v}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {error ? (
        <ErrorBox>Не удалось прочитать очередь. {error}</ErrorBox>
      ) : !data ? (
        <p role="status">Загружаю очередь…</p>
      ) : (
        <>
          <p role="status">
            {!rows.length
              ? 'Очередь пуста.'
              : !matches.length
                ? 'Нет задач с выбранными фильтрами.'
                : `Показано ${matches.length} из ${rows.length}. Номера соответствуют общей очереди.`}
          </p>
          <ol className={styles.list}>
            {matches.map(({ task: t, position }) => {
              const id = serviceNumber(t);
              const linked = id !== null && known.get(id) === t.id;
              const generation = t.queueGeneration ?? t._queueGeneration;
              const waiting =
                linked && generation != null && snapshot && !workerStale(snapshot)
                  ? snapshot?.waiting?.filter((w) => w.devId === id && w.queueGeneration === generation)
                  : null;
              const slot = waiting?.length === 1 ? waiting[0] : null;
              return (
                <li key={t.id} value={position}>
                  <button
                    className={styles.title}
                    type="button"
                    onClick={() => (linked ? onOpen(id) : onService(t.id))}
                  >
                    {linked ? '#' + id + ' · ' : ''}
                    {t.title}
                  </button>
                  <p>
                    {t.project || 'Проект не указан'} · {t.executor ? 'Назначение — ' + t.executor : 'Без назначения'}
                  </p>
                  {slot?.executorId && <p>Исполнитель воркера — {slot.executorId}</p>}
                  {slot?.reason && <p>{slot.reason}</p>}
                  {t.workerMayTake === false && <p>Запуск воркером запрещён</p>}
                </li>
              );
            })}
          </ol>
        </>
      )}
      {other.length > 0 && (
        <details>
          <summary>Другие задачи без номера сессии ({other.length})</summary>
          {other.map((t) => (
            <p key={t.id}>
              <button className={styles.title} type="button" onClick={() => onService(t.id)}>
                {t.title}
              </button>
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
