import { workerTaskUrl } from '../../model/ocw';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, ErrorBox, Search, Select } from '@/shared/ui';
import { timeAgo } from '@/shared/lib';
import { useWorkerSnapshot } from '../../model/useWorkerSnapshot';
import { useWorkerTasks } from '../../model/useDevTasks';
import {
  buildServiceViews,
  type ServiceView,
  serviceStateText,
  serviceUptime,
  serviceFreshness,
} from '../../model/services';
import styles from './ServicesPage.module.css';
import { WorkspaceAuditPanel } from '../WorkspaceAuditPanel';

const STATE_OPTIONS: Array<{ value: ServiceView['state']; label: string }> = [
  { value: 'working', label: 'Работает' },
  { value: 'waiting', label: 'Ожидает' },
  { value: 'degraded', label: 'Деградировал' },
  { value: 'off', label: 'Выключен' },
  { value: 'unknown', label: 'Неизвестно' },
];

/** Кабинет «Службы и агенты»: реестр подтверждённых снимком воркера служб и привязанных к ним агентов. */
export function ServicesPage() {
  const [params] = useSearchParams();
  const { snapshot, loaded, error } = useWorkerSnapshot();
  const { tasks, error: tasksError } = useWorkerTasks();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [stateFilter, setStateFilter] = useState<ServiceView['state'] | ''>(
    (params.get('state') ?? '') as ServiceView['state'] | '',
  );

  const views = useMemo(() => buildServiceViews(snapshot ?? null, tasks ?? null), [snapshot, tasks]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = useMemo(() => {
    return views.filter((view) => {
      if (stateFilter && view.state !== stateFilter) return false;
      if (!words.length) return true;
      const hay =
        `${view.serviceId} ${view.name} ${view.role} ${view.agents.map((a) => a.agentId).join(' ')}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [views, stateFilter, words]);

  const counts = useMemo(() => {
    const c: Record<ServiceView['state'], number> = { working: 0, waiting: 0, degraded: 0, off: 0, unknown: 0 };
    for (const v of views) c[v.state]++;
    return c;
  }, [views]);

  if (error || tasksError)
    return (
      <section className={styles.page} aria-label="Службы и агенты">
        <ErrorBox>
          {error || tasksError}
          <Button size="sm" variant="ghost" onClick={() => window.location.reload()}>
            Повторить
          </Button>
        </ErrorBox>
      </section>
    );

  if (!loaded)
    return (
      <section className={styles.page} aria-label="Службы и агенты">
        <p role="status">Загружаю состояние воркера…</p>
      </section>
    );
  if (!snapshot)
    return (
      <section className={styles.page} aria-label="Службы и агенты">
        <p role="status">Воркер ещё не публиковал состояние.</p>
      </section>
    );

  return (
    <section className={styles.page} aria-label="Службы и агенты">
      <div className={styles.head}>
        <div>
          <h2>Службы и агенты</h2>
          <p className={styles.desc}>
            Реестр явно зарегистрированных компонентов воркера и привязанных к ним агентов. Данные — только из
            подтверждённого снимка воркера; хост не сканируется, в реестр не попадает технический инвентарь.
          </p>
          <p className={styles.fresh}>{serviceFreshness(snapshot)}</p>
        </div>
        <div className={styles.controls}>
          <Search className={styles.search}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по имени, службе, агенту"
              aria-label="Поиск служб и агентов"
            />
          </Search>
          <Select
            className={styles.filter}
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value as ServiceView['state'] | '')}
            aria-label="Состояние службы"
          >
            <option value="">Любое состояние</option>
            {STATE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className={styles.counts}>
        <span className={styles.count}>
          <strong>{views.length}</strong> всего
        </span>
        {STATE_OPTIONS.map((o) => (
          <span key={o.value} className={styles.count} data-state={o.value}>
            <strong>{counts[o.value]}</strong> {o.label}
          </span>
        ))}
      </div>

      {!filtered.length ? (
        <EmptyState>
          {!words.length && !stateFilter
            ? 'Служб и агентов не найдено в снимке воркера.'
            : 'Ничего не найдено по фильтру.'}
        </EmptyState>
      ) : (
        <div className={styles.grid}>
          {filtered.map((view) => (
            <ServiceCard key={view.serviceId} view={view} />
          ))}
        </div>
      )}
      <WorkspaceAuditPanel snapshot={snapshot} />
    </section>
  );
}

function ServiceCard({ view }: { view: ServiceView }) {
  const [open, setOpen] = useState(false);
  const stateColor: Record<ServiceView['state'], string> = {
    working: 'var(--success)',
    waiting: 'var(--text-2)',
    degraded: 'var(--imp-2)',
    off: 'var(--danger)',
    unknown: 'var(--text-3)',
  };
  return (
    <article className={styles.card} data-state={view.state}>
      <div className={styles.cardHead}>
        <div className={styles.nameWrap}>
          <span className={styles.nameLink}>{view.name}</span>
          <span className={styles.badge} data-state={view.state} style={{ color: stateColor[view.state] }}>
            {serviceStateText(view.state)}
          </span>
        </div>
        <button
          className={styles.toggle}
          aria-expanded={open}
          aria-label={open ? 'Скрыть подробности' : 'Показать подробности'}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? '▲' : '▼'}
        </button>
      </div>
      <dl className={styles.meta}>
        <div>
          <dt>Служба</dt>
          <dd className={styles.mono}>{view.serviceId}</dd>
        </div>
        <div>
          <dt>Источник / роль</dt>
          <dd>{view.role}</dd>
        </div>
        <div>
          <dt>Наблюдено</dt>
          <dd className={styles.mono}>{timeAgo(view.observedAt)}</dd>
        </div>
        {view.uptimeMs != null && (
          <div>
            <dt>Uptime</dt>
            <dd>{serviceUptime(view.uptimeMs)}</dd>
          </div>
        )}
        <div>
          <dt>Тип</dt>
          <dd>{view.kind === 'service' ? 'Долгоживущая служба' : 'Агент слота воркера'}</dd>
        </div>
      </dl>

      {view.agents.length ? (
        <section className={styles.agents}>
          <h3>Привязанные агенты</h3>
          <ul className={styles.agentList}>
            {view.agents.map((agent) => (
              <li key={agent.agentId} className={styles.agentItem}>
                <span className={styles.agentId}>{agent.agentId}</span>
                <span className={styles.agentSource}>[{agent.source === 'running' ? 'запущен' : 'конфиг/шаблон'}]</span>
                {agent.lastRun?.startedAt != null && (
                  <span className={styles.agentLast}>последний запуск {timeAgo(agent.lastRun.startedAt)}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className={styles.hint}>Агент не привязан — служба работает без агента.</p>
      )}

      {view.lastRun && (
        <section className={styles.lastRun}>
          <h3>Последний запуск</h3>
          <dl className={styles.runMeta}>
            <div>
              <dt>Задача</dt>
              <dd>
                {view.lastRun.devId ? (
                  <Link to={workerTaskUrl(view.lastRun.devId)}>
                    #{view.lastRun.devId} {view.lastRun.title ?? ''}
                  </Link>
                ) : (
                  <span>—</span>
                )}
              </dd>
            </div>
            <div>
              <dt>Начато</dt>
              <dd className={styles.mono}>{view.lastRun.startedAt != null ? timeAgo(view.lastRun.startedAt) : '—'}</dd>
            </div>
            {view.lastRun.outcome && (
              <div>
                <dt>Исход</dt>
                <dd className={styles.outcome}>{view.lastRun.outcome}</dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {view.problems.length > 0 && (
        <section className={styles.problems}>
          <h3>Проблемы</h3>
          <ul className={styles.problemList}>
            {view.problems.map((p) => (
              <li key={p} className={styles.problemItem}>
                {p}
              </li>
            ))}
          </ul>
        </section>
      )}

      {open && (
        <div className={styles.details}>
          <h3>Подробности</h3>
          <p className={styles.hint}>
            Состояние подтверждено снимком воркера от {timeAgo(view.observedAt)}. Агент из конфигурации или шаблона не
            равен запущенному — привязка показана отдельно.
          </p>
        </div>
      )}
    </article>
  );
}

export type { ServiceView };
