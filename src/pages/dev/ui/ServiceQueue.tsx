import { workerStale } from '../model/useWorkerSnapshot';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { QueueRowControls } from './QueueRowControls';
import { Button, ErrorBox, Select } from '@/shared/ui';
import {
  controlGate,
  serviceQueue,
  serviceQueueCapabilities,
  KINDS,
  STATUSES,
  PRIORITY_LABEL,
  serviceQueueCommand,
  serviceDetail,
  type DevTask,
  type WorkerSnapshot,
  type ServiceDetail,
} from '../model/api';
import { serviceNumber, type ServiceTask } from '../model/ocw';
import { onIdTokenChanged } from 'firebase/auth';
import { auth } from '@/shared/api';
import { providerLabel } from '../model/executorProvider';
import { migrationProjection } from '../model/migrationQueue';
import { queueExecutorLabel } from '../model/queueExecutorTransfer';
import {
  candidateMatches,
  queueCandidate,
  validPriority,
  placementOrder,
  type CandidateFilter,
} from '../model/serviceQueueSelection';
import {
  canQueueAction,
  commandProject,
  makeQueueCommand,
  moveQueue,
  queueEntry,
  queueStamp,
  reorderProject,
  type QueueCapabilities,
  type QueueCommand,
  type QueueRow,
  type QueueReceipt,
} from '../model/serviceQueueCommands';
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
  onChanged: () => void;
}
export function ServiceQueue({
  service: { data, error, busy, reload },
  native,
  tasks,
  snapshot,
  onService,
  onOpen,
  onChanged,
}: Props) {
  const [project, setProject] = useState('');
  const [executor, setExecutor] = useState('');
  const [admin, setAdmin] = useState(false);
  const gate = useSyncExternalStore(controlGate.subscribe, controlGate.blocked);
  const [caps, setCaps] = useState<QueueCapabilities | null>(null);
  const [capError, setCapError] = useState('');
  const [capVersion, setCapVersion] = useState(0);
  const [filters, setFilters] = useState<CandidateFilter>({
    query: '',
    project: '',
    status: 'active',
    kind: '',
    priority: '',
    eligibility: '',
  });
  const [resultLimit, setResultLimit] = useState(60);
  const [position, setPosition] = useState('end');
  const filter = (key: keyof CandidateFilter, value: string) => {
    setFilters((old) => ({ ...old, [key]: value }));
    setResultLimit(60);
  };
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [notice, setNotice] = useState('');
  const [commandError, setCommandError] = useState('');
  const [uncertain, setUncertain] = useState<QueueCommand | null>(null);
  const actor = useRef<string | null>(null);
  const drag = useRef<{ id: string; stamp: string } | null>(null);
  useEffect(() => {
    if (!auth) return;
    let version = 0;
    const stop = onIdTokenChanged(auth, (user) => {
      const current = ++version;
      setAdmin(false);
      setCaps(null);
      setCapError('');
      if (actor.current !== (user?.uid ?? null)) {
        setUncertain(null);
        setSelected(new Set());
      }
      actor.current = user?.uid ?? null;
      if (!user) return;
      void user
        .getIdTokenResult()
        .then(async ({ claims }) => {
          if (version !== current || claims.player !== true || claims.role !== 'admin') return;
          setAdmin(true);
          try {
            const permissions = await serviceQueueCapabilities();
            if (version === current) setCaps(permissions);
          } catch {
            if (version === current) setCapError('Сервер не подтвердил разрешённые операции очереди.');
          }
        })
        .catch(() => undefined);
    });
    return () => {
      version++;
      stop();
    };
  }, [capVersion]);
  const rows = data?.rows ?? [];
  const projects = [...new Set(rows.map((t) => t.project).filter((p): p is string => !!p))].sort();
  const executors = [...new Set(rows.map((t) => t.executor).filter((v): v is string => !!v))].sort();
  const matches = rows
    .map((task, i) => ({ task, position: i + 1 }))
    .filter(
      ({ task }) =>
        (!project || (project === '-' ? !task.project : task.project === project.slice(1))) &&
        (!executor || (executor === '-' ? !task.executor : task.executor === executor.slice(1))),
    );
  const queued = new Set(rows.map((t) => t.id));
  const other = native.filter((t) => t.state !== 'queued' && !queued.has(t.id));
  const known = new Map(tasks?.map((t) => [t.id, t.serviceRef]));
  const enabled = admin && !!caps && !gate && !busy && !saving && !uncertain && !!data && !error;
  const reorderScope = reorderProject(caps, rows);
  const migration = migrationProjection(snapshot);
  const positions = new Map(rows.map((t, i) => [t.id, i + 1]));
  const candidates = (tasks ?? []).map((t) => queueCandidate(t, positions, caps));
  const results = candidates.filter((t) => candidateMatches(t, filters));
  const eligibleSelected = [...selected].flatMap((id) => {
    const row = candidates.find((c) => c.task.serviceRef === id && c.action);
    return row ? [row] : [];
  });
  const candidateProjects = [...new Set((tasks ?? []).map((t) => t.project).filter((p): p is string => !!p))].sort();
  const canPlace =
    !!caps?.globalReorder &&
    caps.actions.includes('reorder') &&
    rows.length + eligibleSelected.length <= 200 &&
    rows.every((r) => {
      try {
        queueEntry(r);
        return true;
      } catch {
        return false;
      }
    });
  const execute = async (command: QueueCommand, caller: string) => {
    try {
      const receipt = await serviceQueueCommand(command);
      if (actor.current !== caller) return null;
      if (receipt.actor !== caller) throw Error('Квитанция от другого оператора.');
      setUncertain(null);
      setNotice('Команда подтверждена источником очереди.');
      return receipt;
    } catch (e) {
      if (actor.current !== caller) return null;
      const status = (e as { status?: number }).status;
      if (!status || status >= 500) setUncertain(command);
      else setUncertain(null);
      setCommandError(
        status === 409
          ? 'Очередь или задача изменилась. Обновили список: повторите действие только после проверки.'
          : !status || status >= 500
            ? 'Нет достоверной квитанции. Можно перепроверить только исходную команду с тем же ID.'
            : 'Операция отклонена сервером. Проверьте права, допуск и зависимости.',
      );
      return null;
    }
  };
  const run = async (commands: QueueCommand[], placement?: string) => {
    const caller = actor.current;
    if (!admin || !caller || gate || savingRef.current || !commands.length) return;
    savingRef.current = true;
    setSaving(true);
    setCommandError('');
    setNotice('');
    try {
      const receipts: QueueReceipt[] = [];
      for (const command of commands) {
        if (actor.current !== caller) break;
        const receipt = await execute(command, caller);
        if (!receipt) break;
        receipts.push(receipt);
        setSelected((old) => new Set([...old].filter((id) => !command.tasks.some((t) => t.id === id))));
      }
      if (placement !== undefined && actor.current === caller) {
        const confirmed = receipts.reduce((n, r) => n + r.tasks.length, 0);
        const total = commands.reduce((n, c) => n + c.tasks.length, 0);
        if (confirmed !== total) setNotice(`Постановка подтверждена: ${confirmed} из ${total}. Позицию не меняли.`);
        else if (placement === 'end') setNotice(`Добавлено: ${confirmed}. Место определил источник очереди.`);
        else {
          try {
            const fresh = await serviceQueue();
            if (actor.current !== caller) return;
            const next = placementOrder(fresh.rows, receipts, placement);
            if (next === fresh.rows) setNotice(`Добавлено: ${confirmed}. Выбранная позиция уже подтверждена.`);
            else {
              const scope = reorderProject(caps, fresh.rows);
              if (!scope) throw Error('Источник не подтвердил возможность изменения общего порядка.');
              const reordered = await execute(makeQueueCommand('reorder', scope, next), caller);
              if (actor.current === caller)
                setNotice(
                  reordered
                    ? `Добавлено: ${confirmed}; выбранная позиция подтверждена.`
                    : `Добавлено: ${confirmed}; новая позиция не подтверждена.`,
                );
            }
          } catch (e) {
            if (actor.current === caller) {
              setNotice(`Добавлено: ${confirmed}. Позицию не меняли.`);
              setCommandError((e as Error).message);
            }
          }
        }
      }
      await reload(true);
      onChanged();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const move = (id: string, target: string) => {
    if (!enabled || !reorderScope) return;
    const next = moveQueue(rows, id, target);
    if (next !== rows) void run([makeQueueCommand('reorder', reorderScope, next)]);
  };
  const addSelected = () => {
    if (!enabled) return;
    if (!caps) return;
    const groups: { action: 'enqueue' | 'requeue'; project: string; rows: QueueRow[] }[] = [];
    for (const c of eligibleSelected) {
      const t = c.task;
      const action = c.action!;
      const project = commandProject(caps, t.project);
      const group = groups.at(-1);
      if (
        group &&
        group.action === action &&
        group.project === project &&
        action === 'enqueue' &&
        caps.batchEnqueue &&
        group.rows.length < 200
      )
        group.rows.push({ ...t, id: t.serviceRef! });
      else groups.push({ action, project, rows: [{ ...t, id: t.serviceRef! }] });
    }
    const commands = groups.map(({ action, project, rows }) => makeQueueCommand(action, project, rows));
    if (position !== 'end' && (!canPlace || (position.startsWith('before:') && !positions.has(position.slice(7))))) {
      setCommandError('Выбранная позиция больше недоступна. Выберите заново.');
      return;
    }
    void run(commands, position);
  };
  const toggle = (id: string, checked: boolean) =>
    setSelected((old) => {
      const next = new Set(old);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <section className={styles.queue} aria-label="Очередь TaskService">
      <div className={styles.tools}>
        <h2>
          Общая очередь <span>({rows.length})</span>
        </h2>
        <Button
          size="sm"
          disabled={busy || saving || !!uncertain}
          onClick={() => {
            setCapVersion((v) => v + 1);
            void reload(true);
          }}
        >
          Обновить очередь
        </Button>
      </div>
      <p className={styles.hint}>
        {gate ||
          (!admin
            ? 'Просмотр очереди. Изменения разрешены администратору.'
            : capError ||
              (!caps
                ? 'Проверяю возможности управления…'
                : 'Порядок общий: стрелки или перетаскивание. Снятие не останавливает выполняющуюся задачу.'))}
      </p>
      {admin && caps && !reorderScope && rows.length > 1 && (
        <p className={styles.hint}>Источник не разрешил менять весь текущий порядок.</p>
      )}
      {reorderScope && (project || executor) && <p className={styles.hint}>Для изменения порядка сбросьте фильтры.</p>}
      {notice && <p role="status">{notice}</p>}
      {commandError && <ErrorBox>{commandError}</ErrorBox>}
      {uncertain && (
        <Button disabled={!admin || !caps || saving || !!gate} onClick={() => void run([uncertain])}>
          Проверить исходную команду
        </Button>
      )}
      {admin && caps?.actions.some((a) => a === 'enqueue' || a === 'requeue') && (
        <details className={styles.add}>
          <summary>Добавить задачи из Dev-трекера</summary>
          <label className={styles.search}>
            Поиск по номеру, названию, описанию или проекту
            <input type="search" value={filters.query} onChange={(e) => filter('query', e.target.value)} />
          </label>
          <div className={styles.filters}>
            <label>
              Проект
              <Select value={filters.project} onChange={(e) => filter('project', e.target.value)}>
                <option value="">Все проекты</option>
                <option value="-">Без проекта</option>
                {candidateProjects.map((p) => (
                  <option key={p} value={'+' + p}>
                    {p}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Статус
              <Select value={filters.status} onChange={(e) => filter('status', e.target.value)}>
                <option value="active">Незакрытые</option>
                <option value="">Все</option>
                <option value="unknown">Не подтверждён</option>
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Тип
              <Select value={filters.kind} onChange={(e) => filter('kind', e.target.value)}>
                <option value="">Все типы</option>
                <option value="-">Не указан</option>
                {KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Приоритет
              <Select value={filters.priority} onChange={(e) => filter('priority', e.target.value)}>
                <option value="">Все</option>
                <option value="-">Не передан</option>
                {PRIORITY_LABEL.map((p, i) => (
                  <option key={i} value={String(i)}>
                    {p}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Доступность
              <Select value={filters.eligibility} onChange={(e) => filter('eligibility', e.target.value)}>
                <option value="">Все</option>
                <option value="available">Доступна постановка</option>
                <option value="queued">Уже в очереди</option>
                <option value="blocked">Недоступна</option>
              </Select>
            </label>
          </div>
          <p className={styles.hint}>
            Источник: TaskService. Совместимость и запуск проверяет воркер. Смена проекта, приоритета или назначения не
            поддерживается прямым API очереди.
          </p>
          <div className={styles.candidates}>
            {results.slice(0, resultLimit).map((c) => {
              const t = c.task;
              return (
                <label key={t.serviceRef ?? t.id}>
                  <input
                    type="checkbox"
                    checked={!!t.serviceRef && selected.has(t.serviceRef)}
                    disabled={!enabled || !c.action}
                    onChange={(e) => {
                      if (t.serviceRef) toggle(t.serviceRef, e.target.checked);
                    }}
                  />
                  <span>
                    #{t.id} · {t.title}
                    <small>
                      {t.project || 'Без проекта'} ·{' '}
                      {STATUSES.find((s) => s.value === c.status)?.label ?? 'Статус не подтверждён'} ·{' '}
                      {KINDS.find((k) => k.value === t.kind)?.label ?? 'Тип не указан'} ·{' '}
                      {validPriority(t.priority) ? PRIORITY_LABEL[t.priority] : 'Приоритет не передан'}
                    </small>
                    <small>{c.reason}</small>
                  </span>
                </label>
              );
            })}
            {!results.length && <p>Нет задач по запросу.</p>}
          </div>
          {results.length > resultLimit && (
            <Button size="sm" onClick={() => setResultLimit((n) => n + 60)}>
              Показать ещё ({results.length - resultLimit})
            </Button>
          )}
          <label className={styles.search}>
            Позиция после постановки
            <Select value={position} onChange={(e) => setPosition(e.target.value)}>
              <option value="end">В конец (порядок источника)</option>
              <option value="start" disabled={!canPlace}>
                В начало
              </option>
              {rows.map((t) => (
                <option key={t.id} value={'before:' + t.id} disabled={!canPlace}>
                  Перед {t.title}
                </option>
              ))}
              {position.startsWith('before:') && !positions.has(position.slice(7)) && (
                <option value={position} disabled>
                  Позиция исчезла
                </option>
              )}
            </Select>
          </label>
          <p className={styles.hint}>
            Позиция, кроме конца, устанавливается отдельной командой после подтверждения постановки и свежей сверки
            всего списка. При отказе постановка сохраняется, место не подтверждается.
          </p>
          <div className={styles.actions}>
            <Button disabled={!enabled || !eligibleSelected.length} onClick={addSelected}>
              Добавить выбранные ({eligibleSelected.length})
            </Button>
            <Button size="sm" disabled={!selected.size} onClick={() => setSelected(new Set())}>
              Сбросить выбор
            </Button>
          </div>
          {selected.size !== eligibleSelected.length && (
            <p className={styles.hint}>Часть выбора больше недоступна и не будет отправлена.</p>
          )}
          {eligibleSelected.some((c) => !results.some((r) => r.task.serviceRef === c.task.serviceRef)) && (
            <p className={styles.hint}>Часть выбранных задач скрыта фильтрами, но остаётся в выборе.</p>
          )}
        </details>
      )}
      <div className={styles.filters}>
        <label>
          Проект
          <Select value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">Все проекты</option>
            <option value="-">Без проекта</option>
            {project.startsWith('+') && !projects.includes(project.slice(1)) && (
              <option value={project}>{project.slice(1)}</option>
            )}
            {projects.map((p) => (
              <option key={p} value={'+' + p}>
                {p}
              </option>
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
              const historical = migration?.rows.find((r) => r.devId === id && r.generation === generation);
              let exact = false;
              try {
                queueEntry(t);
                exact = true;
              } catch {
                /* Cannot mutate incomplete row. */
              }
              const canMove = enabled && !!reorderScope && !project && !executor;
              const canWithdraw = enabled && exact && canQueueAction(caps, 'withdraw', t.project);
              return (
                <li
                  key={t.id}
                  value={position}
                  className={styles.row}
                  onDragOver={(e) => {
                    if (canMove && drag.current) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const current = drag.current;
                    drag.current = null;
                    if (!canMove || !current) return;
                    if (current.stamp !== queueStamp(rows)) {
                      setCommandError('Порядок изменился. Повторите перетаскивание.');
                      return;
                    }
                    move(current.id, t.id);
                  }}
                >
                  <div className={styles.rowMain}>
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
                    <p>
                      Поколение {generation ?? 'не известно'} · Ревизия {t.rev} · Допуск{' '}
                      {t.workerMayTake === true ? 'разрешён' : t.workerMayTake === false ? 'запрещён' : 'неизвестен'}
                    </p>
                    <p>
                      Исполнитель: {slot?.executorId || 'не назначен'} · Провайдер:{' '}
                      {slot?.provider ? providerLabel(slot.provider) : 'не назначен'}
                    </p>
                    <p>
                      Назначенный слот:{' '}
                      {slot?.requestedExecutorId
                        ? queueExecutorLabel(snapshot, slot.requestedExecutorId)
                        : 'не подтверждён'}
                    </p>
                    <p>
                      Совместимые исполнители:{' '}
                      {slot?.eligibleExecutorIds
                        ?.map((id) =>
                          id === 'main' || id === 'freellmapi' || id === 'shared'
                            ? queueExecutorLabel(snapshot, id)
                            : id,
                        )
                        .join(', ') || 'не подтверждены'}
                    </p>
                    {(slot?.reason || slot?.providerReason || t.blockedReason) && (
                      <p>{[slot?.reason, slot?.providerReason, t.blockedReason].filter(Boolean).join(' · ')}</p>
                    )}
                    {historical && (
                      <p>Исторический срез миграции: {historical.disposition}. Изменение порядка не снимает HOLD.</p>
                    )}
                  </div>
                  {admin && caps && (
                    <QueueRowControls
                      title={t.title}
                      canMove={canMove}
                      canMoveUp={position > 1}
                      canMoveDown={position < rows.length}
                      canWithdraw={canWithdraw}
                      onFirst={() => move(t.id, rows[0].id)}
                      onLast={() => move(t.id, rows[rows.length - 1].id)}
                      onUp={() => move(t.id, rows[position - 2].id)}
                      onDown={() => move(t.id, rows[position].id)}
                      onWithdraw={() => void run([makeQueueCommand('withdraw', commandProject(caps, t.project), [t])])}
                      onDragStart={(e) => {
                        if (!canMove) {
                          e.preventDefault();
                          return;
                        }
                        drag.current = { id: t.id, stamp: queueStamp(rows) };
                        e.dataTransfer.setData('text/plain', t.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => {
                        drag.current = null;
                      }}
                    />
                  )}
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
