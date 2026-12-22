import { ServiceDetails } from '../ui/ServiceQueue';
import { OCW } from '../model/ocw';
import { DevSessions } from '../ui/DevSessions';
import { parseRef } from '@tfc/pack-server/dev-refs';
import { MessageSquare, Plus, Search as SearchIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { firebaseEnabled, useSearchTrack } from '@/shared/api';
import { cx, timeAgo } from '@/shared/lib';
import { Modal, Button, ErrorBox, Search, Segmented, Select } from '@/shared/ui';
import { AREAS, devApi, KINDS, label, STATUSES, type DevStatus, type DevTask } from '../model/api';
import { useDevTasks, useWorkerTasks } from '../model/useDevTasks';
import { DevReports } from '../ui/DevReports';
import { DevStandReports } from '../ui/DevStandReports';
import { DailyReportList } from '../ui/DailyReportList';
import { WorkerQueuePanel } from '../ui/WorkerQueuePanel';
import { WorkerOverviewSurface } from '../ui/WorkerNavigation';
import { QueueAction } from '../ui/QueueAction';
import { CopyRef } from '../ui/CopyRef';
import { DevDocDialog } from '../ui/DevDocDialog';
import { DevTaskDialog } from '../ui/DevTaskDialog';
import { DevPriority } from '../ui/DevPriority';
import { DevProgress } from '../ui/DevProgress';
import styles from './DevPage.module.css';

/**
 * «Разработка» — задачи и журнал работ агентов и хоста. Данные — на сервере сборки (не Firestore),
 * см. docs/plans/dev-tracker.md. Открытая задача — в адресе (?task=12), так на неё ссылаются агенты.
 * ?ref=<ссылка> (#175, #175.3, doc:12#Раздел, note:881) разворачивается в задачу или документ.
 */

type View = 'open' | 'doing' | 'closed' | 'all';
const VIEWS: Record<View, DevStatus[] | null> = {
  open: ['backlog', 'todo', 'queued', 'doing', 'review'],
  doing: ['doing', 'review'],
  closed: ['done', 'dropped'],
  all: null,
};
// В очереди воркера — после «Надо»: задача уже пристроена, но по ней ещё никто не работает
const RANK: Record<DevStatus, number> = { doing: 0, review: 1, todo: 2, queued: 3, backlog: 4, done: 5, dropped: 6 };
const STATUS_CLASS: Record<DevStatus, string | undefined> = {
  backlog: undefined,
  todo: undefined,
  queued: styles.queued,
  doing: styles.doing,
  review: styles.review,
  done: styles.done,
  dropped: styles.dropped,
};

export function DevPage() {
  const [params] = useSearchParams();
  const direct = !!OCW && params.get('section') === 'queue';
  return <Development key={String(direct)} direct={direct} />;
}
function Development({ direct }: { direct: boolean }) {
  const useTasks = direct ? useWorkerTasks : useDevTasks;
  const { native, tasks, error, refreshing, reload, put, drop } = useTasks();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [view, setView] = useState<View>('open');
  const [kind, setKind] = useState('');
  const [area, setArea] = useState('');
  const [query, setQuery] = useState('');

  // Список файлов Firestore (отчёты игроков) подписывается только во вкладках отчётов, не у задач
  const section =
    params.get('section') === 'log'
      ? 'log'
      : params.get('section') === 'stand'
        ? 'stand'
        : params.get('section') === 'daily-reports'
          ? 'daily-reports'
          : params.get('section') === 'queue'
            ? 'queue'
            : params.get('section') === 'crash' || params.has('report')
              ? 'crash'
              : 'tasks';
  const open = params.get('task');
  const setOpen = (id: number | 'new' | null) =>
    setParams(
      (p) => {
        p.delete('focus');
        if (id === null) p.delete('task');
        else p.set('task', String(id));
        return p;
      },
      { replace: id === null },
    );

  const openRef = (ref: string) =>
    setParams((p) => {
      p.set('ref', ref);
      return p;
    });
  const ref = direct ? null : params.get('ref');
  const serviceRef = direct ? params.get('taskRef') : null;
  const openService = (id: string | null) =>
    setParams(
      (p) => {
        p.delete('task');
        if (id) p.set('taskRef', id);
        else p.delete('taskRef');
        return p;
      },
      { replace: id === null },
    );
  const selected = direct ? tasks?.find((t) => t.id === Number(open)) : undefined;
  const [refError, setRefError] = useState<string | null>(null);
  useEffect(() => {
    if (!ref) return;
    const go = (fill: (p: URLSearchParams) => void) =>
      setParams(
        (p) => {
          p.delete('ref');
          fill(p);
          return p;
        },
        { replace: true },
      );
    const leaveDoc = (p: URLSearchParams) => {
      p.delete('doc');
      p.delete('section');
    };
    const r = parseRef(ref);
    setRefError(null);
    if (r?.type === 'task' || r?.type === 'check')
      go((p) => {
        leaveDoc(p);
        p.set('task', String(r.task));
        if (r.type === 'check') p.set('focus', `item-${r.num}`);
        else p.delete('focus');
      });
    else if (r?.type === 'doc')
      go((p) => {
        p.set('doc', String(r.doc));
        if (r.section) p.set('section', r.section);
        else p.delete('section');
      });
    else if (r?.type === 'note')
      devApi.noteTask(ref).then(
        (task) =>
          go((p) => {
            leaveDoc(p);
            p.set('task', String(task));
            p.set('focus', `note-${r.note}`);
          }),
        (e: Error) => {
          setRefError(`${ref}: ${e.message}`);
          go(() => undefined);
        },
      );
    else {
      setRefError(`Не понял ссылку «${ref}»`);
      go(() => undefined);
    }
  }, [ref, setParams]);
  const docId = direct ? null : Number(params.get('doc')) || null;

  // Область — свободный ярлык: в подсказках частые области и те, что уже встречаются в задачах
  const customAreas = useMemo(
    () =>
      [
        ...new Set(
          (tasks ?? []).map((t) => t.area).filter((a): a is string => !!a && !AREAS.some((x) => x.value === a)),
        ),
      ].sort((a, b) => a.localeCompare(b, 'ru')),
    [tasks],
  );
  const areaOptions = useMemo(() => [...AREAS.map((a) => a.value), ...customAreas], [customAreas]);

  const counts = useMemo(() => {
    const c: Record<View, number> = { open: 0, doing: 0, closed: 0, all: tasks?.length ?? 0 };
    for (const t of tasks ?? [])
      for (const v of ['open', 'doing', 'closed'] as const) if (VIEWS[v]!.includes(t.status)) c[v]++;
    return c;
  }, [tasks]);

  const list = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const want = VIEWS[view];
    return (tasks ?? [])
      .filter((t) => !want || want.includes(t.status))
      .filter((t) => !kind || t.kind === kind)
      .filter((t) => !area || t.area === area)
      .filter((t) => {
        if (!words.length) return true;
        const hay = `#${t.id} ${t.title} ${t.body} ${t.assignee ?? ''} ${t.branch ?? ''}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .sort((a, b) =>
        view === 'closed'
          ? (b.doneAt ?? b.updatedAt) - (a.doneAt ?? a.updatedAt)
          : RANK[a.status] - RANK[b.status] || b.priority - a.priority || b.updatedAt - a.updatedAt,
      );
  }, [tasks, view, kind, area, query]);
  useSearchTrack('dev', query, tasks ? list.length : undefined);
  // В «Открытых» отложенные задачи — отдельным тихим блоком под основным списком: статус уже назван в его заголовке
  const later = view === 'open' ? list.filter((t) => t.status === 'backlog') : [];
  const current = later.length ? list.filter((t) => t.status !== 'backlog') : list;

  if (!firebaseEnabled)
    return (
      <main className={styles.page} data-section={section}>
        <ErrorBox>Задачи разработки доступны только с подключённым Firebase (нужен вход сайта).</ErrorBox>
      </main>
    );

  return (
    <main className={styles.page} data-section={section}>
      <div className={styles.head}>
        <h1>Разработка</h1>
        <span className={styles.hint}>задачи сайта, MCP, аддонов и сервера · журнал работ агентов</span>
        <span className="grow" />
        {!direct && (
          <Button variant="primary" onClick={() => setOpen('new')}>
            <Plus size={15} /> Новая задача
          </Button>
        )}
      </div>

      <Segmented
        className={styles.sections}
        tabs
        label="Подраздел разработки"
        value={section}
        onChange={(value) => setParams(value === 'tasks' ? {} : { section: value })}
        options={[
          { value: 'tasks', label: 'Задачи' },
          { value: 'queue', label: 'Воркер' },
          { value: 'crash', label: 'Краш-репорты' },
          { value: 'log', label: 'Логи' },
          { value: 'stand', label: 'Отчёты стенда' },
          { value: 'daily-reports', label: 'Ежедневные сводки' },
        ]}
      />
      {section === 'stand' ? (
        <DevStandReports focusId={params.get('report')} />
      ) : section === 'daily-reports' ? (
        <DailyReportList focusId={params.get('daily')} onOpen={(id) => void navigate(`/dev/daily-reports/${id}`)} />
      ) : section === 'queue' ? (
        <WorkerOverviewSurface>
          {direct && error && <ErrorBox>{error}</ErrorBox>}
          <WorkerQueuePanel
            native={native}
            onService={openService}
            tasks={tasks}
            onChanged={() => void reload()}
            onOpen={(id) => setOpen(id)}
          />
        </WorkerOverviewSurface>
      ) : section !== 'tasks' ? (
        <DevReports
          kind={section}
          focusId={params.get('report')}
          onKind={(k) =>
            setParams(
              (p) => {
                p.set('section', k);
                return p;
              },
              { replace: true },
            )
          }
        />
      ) : (
        <>
          <p className={styles.hint} role="status">
            {refreshing ? 'Обновляю…' : error ? 'Не удалось обновить данные' : 'Автообновление каждые 10 секунд'}
          </p>

          <div className={styles.filters}>
            <Segmented
              className={styles.views}
              label="Какие задачи"
              value={view}
              onChange={setView}
              options={[
                { value: 'open', label: 'Открытые', count: counts.open },
                { value: 'doing', label: 'В работе', count: counts.doing },
                { value: 'closed', label: 'Закрытые', count: counts.closed },
                { value: 'all', label: 'Все', count: counts.all },
              ]}
            />
            <Select className={styles.filter} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Вид">
              <option value="">Любой вид</option>
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </Select>
            <Select
              className={styles.filter}
              value={area}
              onChange={(e) => setArea(e.target.value)}
              aria-label="Область"
            >
              <option value="">Любая область</option>
              {AREAS.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
              {customAreas.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </Select>
            <Search className={styles.search}>
              <SearchIcon size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск: слова, #номер, ветка"
                aria-label="Поиск задач разработки"
              />
            </Search>
          </div>

          {error && (
            <ErrorBox>
              {error}{' '}
              <Button size="sm" variant="ghost" onClick={() => void reload()}>
                Повторить
              </Button>
            </ErrorBox>
          )}
          {!tasks && !error && <p className={styles.empty}>Загружаю…</p>}
          {tasks && !list.length && <p className={styles.empty}>Задач не найдено.</p>}

          {!!current.length && (
            <ul className={styles.list}>
              {current.map((t) => (
                <DevRow key={t.id} task={t} onChanged={put} onOpen={() => setOpen(t.id)} />
              ))}
            </ul>
          )}
          {!!later.length && (
            <section className={styles.later} aria-labelledby="dev-later">
              <h2 id="dev-later" className={styles.laterHead}>
                Потом · {later.length}
              </h2>
              <ul className={cx(styles.list, styles.laterList)}>
                {later.map((t) => (
                  <DevRow key={t.id} task={t} quiet onChanged={put} onOpen={() => setOpen(t.id)} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {serviceRef && (
        <Modal key={serviceRef} title="Задача TaskService" onClose={() => openService(null)}>
          <ServiceDetails id={serviceRef} />
        </Modal>
      )}
      {open && !serviceRef && direct && Number.isSafeInteger(Number(open)) && Number(open) > 0 && (
        <Modal key={open} title={selected?.title ?? 'Задача №' + open} onClose={() => setOpen(null)}>
          {selected?.serviceRef && <ServiceDetails key={selected.serviceRef} id={selected.serviceRef} />}
          <DevSessions taskId={Number(open)} task={selected} />
        </Modal>
      )}
      {open && !direct && (
        <DevTaskDialog
          key={open}
          id={open === 'new' ? null : Number(open)}
          focus={params.get('focus')}
          areaOptions={areaOptions}
          onOpenRef={openRef}
          onClose={() => setOpen(null)}
          onSaved={(t, created) => {
            put(t);
            if (created) setOpen(t.id);
          }}
          onDeleted={(id) => {
            drop(id);
            setOpen(null);
          }}
        />
      )}
      {refError && <ErrorBox>{refError}</ErrorBox>}
      {docId && (
        <DevDocDialog
          key={docId}
          id={docId}
          section={params.get('section')}
          onOpenRef={openRef}
          onClose={() =>
            setParams(
              (p) => {
                p.delete('doc');
                p.delete('section');
                return p;
              },
              { replace: true },
            )
          }
        />
      )}
    </main>
  );
}

function DevRow({
  task: t,
  quiet,
  onChanged,
  onOpen,
}: {
  task: DevTask;
  quiet?: boolean;
  onChanged: (task: DevTask) => void;
  onOpen: () => void;
}) {
  const done = t.checklist.filter((c) => c.done).length;
  return (
    <li className={styles.item}>
      <button
        className={cx(
          styles.row,
          quiet && styles.quiet,
          (t.status === 'done' || t.status === 'dropped') && styles.closed,
        )}
        onClick={onOpen}
      >
        <span className={styles.num}>#{t.id}</span>
        {!quiet && (
          // Колонка статуса узкая: длинное «В очереди воркера» здесь сокращаем, целиком — в карточке
          <span className={cx(styles.status, STATUS_CLASS[t.status])}>
            {t.status === 'queued' ? 'В очереди' : label(STATUSES, t.status)}
          </span>
        )}
        <span className={styles.title}>
          <DevPriority value={t.priority} />
          {t.title}
        </span>
        <span className={styles.meta}>
          <DevProgress done={done} total={t.checklist.length} />
          {!!t.notes && (
            <span>
              <MessageSquare size={12} /> {t.notes}
            </span>
          )}
          {t.assignee && <span className={styles.who}>{t.assignee}</span>}
          {t.blockedReason && (
            <span className={styles.blocked} title={t.blockedReason}>
              🔒︎ {t.blockedReason}
            </span>
          )}
          {t.reportGaps && (
            <span className={styles.reportGaps} title="В отчёте задачи есть неисполненный остаток">
              ⚠ Есть остаток в отчёте
            </span>
          )}
          <span>{timeAgo(t.updatedAt)}</span>
        </span>
      </button>
      {/* Рядом с кнопкой строки, а не внутри: кнопка в кнопке недопустима */}
      <span className={styles.actions}>
        <QueueAction task={t} onChanged={onChanged} />
        <CopyRef task={t} className={styles.copy} />
      </span>
    </li>
  );
}
