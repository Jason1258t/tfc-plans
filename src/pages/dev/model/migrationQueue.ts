import type { WorkerSnapshot } from './api';

const dispositions: Record<string, string> = {
  'held-unassigned': 'Проект не назначен',
  'held-global-audit': 'Исторический HOLD',
  'held-no-seed': 'Нет подтверждённой локальной записи',
  'held-not-released': 'Не допущена к запуску',
  'scoped-awaiting-supervisor': 'Ожидает допуска supervisor',
  'held-stale-cut': 'Срез требует повторной сверки',
  'new-origin-awaiting-supervisor': 'Новая задача, ожидает допуска supervisor',
  'new-origin-held-stale-cut': 'Новая задача, срез требует повторной сверки',
};
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const record = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Migration projection is a pinned historical cut, never the active queue. */
export function migrationProjection(snapshot: WorkerSnapshot | null) {
  const view = record(snapshot?.migrationQueue);
  if (
    !view ||
    view.schema !== 1 ||
    typeof view.globalHold !== 'boolean' ||
    !positive(view.cutCreatedAt) ||
    view.cutCreatedAt > 8.64e15 ||
    typeof view.archivedRecords !== 'number' ||
    !Number.isSafeInteger(view.archivedRecords) ||
    view.archivedRecords < 0 ||
    !Array.isArray(view.canonical) ||
    view.canonical.length >= 1000
  )
    return null;
  const ids = new Set<number>();
  const rows = [];
  for (const [index, value] of view.canonical.entries()) {
    const item = record(value);
    if (
      !item ||
      item.queueOrder !== index ||
      !positive(item.devId) ||
      ids.has(item.devId) ||
      !positive(item.generation) ||
      !(item.project === null || typeof item.project === 'string') ||
      typeof item.disposition !== 'string'
    )
      return null;
    ids.add(item.devId);
    rows.push({
      devId: item.devId,
      project: item.project,
      generation: item.generation,
      disposition: Object.hasOwn(dispositions, item.disposition)
        ? dispositions[item.disposition]
        : 'Состояние не уточнено',
    });
  }
  return { globalHold: view.globalHold, cutCreatedAt: view.cutCreatedAt, archivedRecords: view.archivedRecords, rows };
}
