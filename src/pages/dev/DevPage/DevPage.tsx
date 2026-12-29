import { ExternalLink, MessageSquare, Plus, Search as SearchIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { firebaseEnabled } from '@/shared/api';
import { useDevNavigation } from '../model/useDevNavigation';
import { useDevTaskFilters } from '../model/useDevTaskFilters';
import { cx, timeAgo } from '@/shared/lib';
import { ButtonLink, Button, ErrorBox, Search, Segmented, Select } from '@/shared/ui';
import { AREAS, KINDS, label, STATUSES, type DevStatus, type DevTask } from '../model/api';
import { useDevTasks } from '../model/useDevTasks';
import { DevReports } from '../ui/DevReports';
import { DevStandReports } from '../ui/DevStandReports';
import { DailyReportList } from '../ui/DailyReportList';
import { CopyRef } from '../ui/CopyRef';
import { DevDocDialog } from '../ui/DevDocDialog';
import { DevTaskDialog } from '../ui/DevTaskDialog';
import { DevPriority } from '../ui/DevPriority';
import { DevProgress } from '../ui/DevProgress';
import styles from './DevPage.module.css';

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
  const { tasks, error, refreshing, reload, put, drop } = useDevTasks();

  const navigate = useNavigate();
  const nav = useDevNavigation();
  const { section, open, setOpen, docId } = nav;
  const filters = useDevTaskFilters(tasks);
  const { current, later, counts } = filters;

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
        <div className={styles.actions}>
          <ButtonLink
            href="https://forge-spirits.duckdns.org:28789/"
            target="_blank"
            rel="noopener noreferrer"
            title="Открыть панель Forge Spirits в новой вкладке"
          >
            Forge Spirits <ExternalLink size={15} aria-hidden="true" />
          </ButtonLink>
          <Button variant="primary" onClick={() => setOpen('new')}>
            <Plus size={15} /> Новая задача
          </Button>
        </div>
      </div>

      <Segmented
        className={styles.sections}
        tabs
        label="Подраздел разработки"
        value={section}
        onChange={nav.selectSection}
        options={[
          { value: 'tasks', label: 'Задачи' },
          { value: 'crash', label: 'Краш-репорты' },
          { value: 'log', label: 'Логи' },
          { value: 'stand', label: 'Отчёты стенда' },
          { value: 'daily-reports', label: 'Ежедневные сводки' },
        ]}
      />
      {section === 'stand' ? (
        <DevStandReports focusId={nav.reportId} />
      ) : section === 'daily-reports' ? (
        <DailyReportList focusId={nav.dailyId} onOpen={(id) => void navigate(`/dev/daily-reports/${id}`)} />
      ) : section !== 'tasks' ? (
        <DevReports kind={section} focusId={nav.reportId} onKind={nav.selectReportKind} />
      ) : (
        <>
          <p className={styles.hint} role="status">
            {refreshing ? 'Обновляю…' : error ? 'Не удалось обновить данные' : 'Автообновление каждые 10 секунд'}
          </p>

          <div className={styles.filters}>
            <Segmented
              className={styles.views}
              label="Какие задачи"
              value={filters.view}
              onChange={filters.setView}
              options={[
                { value: 'open', label: 'Открытые', count: counts.open },
                { value: 'doing', label: 'В работе', count: counts.doing },
                { value: 'closed', label: 'Закрытые', count: counts.closed },
                { value: 'all', label: 'Все', count: counts.all },
              ]}
            />
            <Select
              className={styles.filter}
              value={filters.kind}
              onChange={(e) => filters.setKind(e.target.value)}
              aria-label="Вид"
            >
              <option value="">Любой вид</option>
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </Select>
            <Select
              className={styles.filter}
              value={filters.area}
              onChange={(e) => filters.setArea(e.target.value)}
              aria-label="Область"
            >
              <option value="">Любая область</option>
              {AREAS.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
              {filters.customAreas.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </Select>
            <Search className={styles.search}>
              <SearchIcon size={15} />
              <input
                value={filters.query}
                onChange={(e) => filters.setQuery(e.target.value)}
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
          {tasks && filters.empty && <p className={styles.empty}>Задач не найдено.</p>}

          {!!current.length && (
            <ul className={styles.list}>
              {current.map((t) => (
                <DevRow key={t.id} task={t} onOpen={() => setOpen(t.id)} />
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
                  <DevRow key={t.id} task={t} quiet onOpen={() => setOpen(t.id)} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {open && (
        <DevTaskDialog
          key={open}
          id={open === 'new' ? null : Number(open)}
          focus={nav.focus}
          areaOptions={filters.areaOptions}
          onOpenRef={nav.openRef}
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
      {nav.refError && <ErrorBox>{nav.refError}</ErrorBox>}
      {docId && (
        <DevDocDialog key={docId} id={docId} section={nav.docSection} onOpenRef={nav.openRef} onClose={nav.closeDoc} />
      )}
    </main>
  );
}

function DevRow({ task: t, quiet, onOpen }: { task: DevTask; quiet?: boolean; onOpen: () => void }) {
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
        {!quiet && <span className={cx(styles.status, STATUS_CLASS[t.status])}>{label(STATUSES, t.status)}</span>}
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
      <CopyRef task={t} className={styles.copy} />
    </li>
  );
}
