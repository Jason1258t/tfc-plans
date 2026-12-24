import type { CanonicalQueueState, WorkerSnapshot } from './api';
import { workerStale } from './snapshotCache';

export const QUEUE_OBSERVATION_TTL_MS = 30_000;
/** Exact legacy string published by the migration-era worker; only this one can be superseded. */
export const LEGACY_MIGRATION_SYNC_ERROR = 'Инженерная очередь удержана до сверки миграции';
const POLICY_HOLD_TEXT: Record<string, string> = {
  'Очередь supervisor удержана до сверки': 'Очередь supervisor удержана до сверки',
  'Инженерная очередь удержана до сверки миграции': 'Инженерная очередь удержана до сверки миграции',
};

const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const nonNegative = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

export interface CanonicalQueueView {
  present: boolean;
  valid: boolean;
  fresh: boolean;
  state: CanonicalQueueState;
  canonicalCount: number | null;
  archivalLocalPending: number | null;
  contradiction: boolean;
  notice: string | null;
  suppressLegacySyncError: boolean;
}

function runningDevIds(snapshot: WorkerSnapshot) {
  const ids = new Set<number>();
  const add = (entry: { devId?: unknown } | null | undefined) => {
    if (entry && positive(entry.devId)) ids.add(entry.devId);
  };
  add(snapshot.current);
  for (const entry of Object.values(snapshot.currentByExecutor ?? {})) add(entry);
  for (const entry of Object.values(snapshot.activeByExecutor ?? {})) add(entry);
  for (const entry of Object.values(snapshot.activeByProvider ?? {})) add(entry);
  for (const instance of snapshot.instances ?? []) add(instance.current);
  return ids;
}

function contradicts(snapshot: WorkerSnapshot, queue: number[] | null) {
  const running = runningDevIds(snapshot);
  if (Array.isArray(queue) && queue.some((id) => !running.has(id))) return true;
  if (Array.isArray(snapshot.waiting) && snapshot.waiting.some((row) => !running.has(row.devId))) return true;
  return false;
}

function policyHoldReason(snapshot: WorkerSnapshot): string | null {
  for (const raw of [snapshot.syncError, snapshot.error]) {
    if (typeof raw === 'string' && Object.hasOwn(POLICY_HOLD_TEXT, raw)) return POLICY_HOLD_TEXT[raw];
  }
  const migration = record(snapshot.migrationQueue);
  if (migration?.schema === 1 && migration.globalHold === true) return 'Исторический HOLD миграции';
  if (snapshot.paused) return 'Воркер на паузе';
  return null;
}

/** Validate and project the display-only canonical queue observation; never an authority. */
export function canonicalQueueView(
  snapshot: WorkerSnapshot | null | undefined,
  queue: number[] | null = null,
  { now = Date.now(), stale }: { now?: number; stale?: boolean } = {},
): CanonicalQueueView {
  const emptyView: CanonicalQueueView = {
    present: false,
    valid: false,
    fresh: false,
    state: 'unknown',
    canonicalCount: null,
    archivalLocalPending: null,
    contradiction: false,
    notice: null,
    suppressLegacySyncError: false,
  };
  if (!snapshot || !Object.hasOwn(snapshot, 'canonicalQueueObservation')) return emptyView;
  if (snapshot.canonicalQueueObservation === undefined) return emptyView;
  const raw = record(snapshot.canonicalQueueObservation);
  const base = { ...emptyView, present: true };
  if (!raw || raw.schema !== 1 || !['empty', 'held', 'ready', 'unknown'].includes(raw.state as string))
    return { ...base, notice: 'Каноническая очередь не подтверждена.' };
  const state = raw.state as CanonicalQueueState;
  if (state === 'unknown') return { ...base, state, notice: 'Состояние канонической очереди неизвестно.' };
  if (
    stale ||
    workerStale(snapshot, now) ||
    !positive(raw.updatedAt) ||
    !positive(now) ||
    raw.updatedAt > now ||
    now - raw.updatedAt > QUEUE_OBSERVATION_TTL_MS ||
    !nonNegative(raw.canonicalCount) ||
    !nonNegative(raw.archivalLocalPending) ||
    (state === 'empty' ? raw.canonicalCount !== 0 : raw.canonicalCount <= 0)
  )
    return { ...base, state, notice: 'Данные канонической очереди устарели или некорректны.' };
  const canonicalCount = raw.canonicalCount;
  const archivalLocalPending = raw.archivalLocalPending;
  if (state === 'empty') {
    const contradiction = contradicts(snapshot, queue);
    if (contradiction)
      return {
        ...base,
        valid: true,
        fresh: true,
        state: 'unknown',
        canonicalCount,
        archivalLocalPending,
        contradiction: true,
        notice:
          'Каноническая очередь сообщает о пустоте, но доступный список задач это опровергает — требуется сверка.',
      };
    return {
      ...base,
      valid: true,
      fresh: true,
      state,
      canonicalCount,
      archivalLocalPending,
      notice: 'Текущая очередь пуста.',
      suppressLegacySyncError: true,
    };
  }
  if (state === 'held') {
    const reason = policyHoldReason(snapshot);
    return {
      ...base,
      valid: true,
      fresh: true,
      state,
      canonicalCount,
      archivalLocalPending,
      notice: reason
        ? `Очередь удержана политикой запуска: ${reason}. Задачи ждут подтверждённого допуска.`
        : 'Очередь удержана политикой запуска — нужен подтверждённый допуск. Это не сетевая ошибка.',
    };
  }
  return {
    ...base,
    valid: true,
    fresh: true,
    state,
    canonicalCount,
    archivalLocalPending,
    notice: `Каноническая очередь подтверждена: ${canonicalCount} задач. Это не гарантирует запуск.`,
  };
}

/** Suppress only the exact legacy migration syncError when a fresh canonical empty observation supersedes it. */
export function effectiveWorkerSyncError(
  snapshot: WorkerSnapshot | null | undefined,
  queue: number[] | null = null,
  now = Date.now(),
): string | null {
  const raw = snapshot?.syncError ?? null;
  if (!raw) return null;
  if (raw !== LEGACY_MIGRATION_SYNC_ERROR) return raw;
  const view = canonicalQueueView(snapshot, queue, { now });
  return view.suppressLegacySyncError ? null : raw;
}

/** Уже принятую задачу не считаем ожидающей: подготовка окружения предшествует статусу doing на сайте. */
export function queuesMatch(snapshot: WorkerSnapshot, queue: number[] | null): boolean {
  if (queue === null) return false;
  const expected = queue.filter((id) => id !== snapshot.current?.devId);
  const waiting = snapshot.waiting ?? [];
  return waiting.length === expected.length && waiting.every((entry, i) => entry.devId === expected[i]);
}
