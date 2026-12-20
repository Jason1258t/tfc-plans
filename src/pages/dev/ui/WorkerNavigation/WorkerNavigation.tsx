import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { timeAgo } from '@/shared/lib';
import { Button, ErrorBox } from '@/shared/ui';
import { refreshWorkerSnapshot, useWorkerSnapshot, workerStale } from '../../model/useWorkerSnapshot';
import styles from './WorkerNavigation.module.css';
import surface from './WorkerSurface.module.css';

/** Общая навигация и свежесть показаний всех разделов управления воркером. */
export function WorkerNavigation() {
  const { pathname } = useLocation();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await refreshWorkerSnapshot();
    } finally {
      setRefreshing(false);
    }
  };
  const { snapshot, loaded, error } = useWorkerSnapshot();
  const section =
    pathname === '/dev/services' || pathname.startsWith('/dev/services/')
      ? 'services'
      : pathname === '/dev/freellmapi' || pathname.startsWith('/dev/providers')
        ? 'gateways'
        : pathname.startsWith('/dev/models')
          ? 'models'
          : pathname.startsWith('/dev/executor')
            ? 'executors'
            : 'overview';
  const links = [
    ['overview', '/dev?section=queue', 'Обзор и очередь'],
    ['executors', '/dev/executors', 'Исполнители'],
    ['services', '/dev/services', 'Службы и агенты'],
    ['models', '/dev/models', 'Модели'],
    ['gateways', '/dev/providers', 'Шлюзы'],
  ];
  return (
    <div className={styles.root}>
      <div className={styles.head}>
        <b>Управление воркером</b>
        <Link to="/dev">Задачи разработки</Link>
      </div>
      <nav className={styles.nav} aria-label="Разделы воркера">
        {links.map(([key, to, label]) => (
          <Link key={key} to={to} aria-current={section === key ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <div className={styles.update}>
        <p className={styles.freshness} role="status" data-stale={snapshot ? workerStale(snapshot) : true}>
          {snapshot
            ? `${workerStale(snapshot) ? 'Нет свежей связи · последнее состояние' : 'На связи · состояние обновлено'} ${timeAgo(snapshot.publishedAt)}`
            : loaded
              ? 'Состояние ещё не опубликовано'
              : 'Получаю состояние воркера…'}
        </p>
        <Button size="sm" variant="ghost" onClick={() => void refresh()} disabled={refreshing}>
          {refreshing ? 'Обновляю…' : 'Обновить состояние'}
        </Button>
      </div>
      {error && (
        <ErrorBox>
          Не удалось обновить состояние: {error}.
          {snapshot ? ' Показаны последние полученные данные.' : ' Попробуйте обновить ещё раз.'}
        </ErrorBox>
      )}
    </div>
  );
}

/** Общая ширина и ритм страниц моделей, провайдеров и исполнителей. */
export function WorkerFrame({ children }: { children: ReactNode }) {
  return (
    <main className={`${styles.frame} ${surface.graphite}`}>
      <WorkerNavigation />
      {children}
    </main>
  );
}

/** Dark worker-only surface; the DevPage tabs and task dialogs retain the site theme. */
export function WorkerOverviewSurface({ children }: { children: ReactNode }) {
  return <div className={`${surface.graphite} ${surface.overview}`}>{children}</div>;
}
