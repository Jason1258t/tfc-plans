import { useMemo, useState } from 'react';
import { useSearchTrack } from '@/shared/api';
import { AREAS, type DevStatus, type DevTask } from './api';

type View = 'open' | 'doing' | 'closed' | 'all';
const VIEWS: Record<Exclude<View, 'all'>, DevStatus[]> = {
  open: ['backlog', 'todo', 'queued', 'doing', 'review'],
  doing: ['doing', 'review'],
  closed: ['done', 'dropped'],
};
const RANK: Record<DevStatus, number> = { doing: 0, review: 1, todo: 2, queued: 3, backlog: 4, done: 5, dropped: 6 };

/** Фильтры остаются активными при переключении между задачами и отчётами. */
export function useDevTaskFilters(tasks: DevTask[] | null) {
  const [view, setView] = useState<View>('open');
  const [kind, setKind] = useState('');
  const [area, setArea] = useState('');
  const [query, setQuery] = useState('');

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
      for (const v of ['open', 'doing', 'closed'] as const) if (VIEWS[v].includes(t.status)) c[v]++;
    return c;
  }, [tasks]);

  const list = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const want = view === 'all' ? null : VIEWS[view];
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

  return {
    view,
    setView,
    kind,
    setKind,
    area,
    setArea,
    query,
    setQuery,
    customAreas,
    areaOptions,
    counts,
    current,
    later,
    empty: list.length === 0,
  };
}
