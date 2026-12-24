/** Shared cache with one expiry notification, so independent consumers cannot miss an update. */
export const WORKER_STALE_MS = 90_000;
export const WORKER_OBSERVATION_TTL_MS = 30_000;
type PhaseCarrier = { executionPhase?: { observedAt?: unknown } | null; progress?: { updatedAt?: unknown } | null };
type Snapshot = {
  publishedAt: number;
  current?: PhaseCarrier | null;
  currentByExecutor?: Record<string, PhaseCarrier | null> | null;
  activeByProvider?: Record<string, PhaseCarrier | null> | null;
  activeByExecutor?: Record<string, PhaseCarrier | null> | null;
  canonicalQueueObservation?: { updatedAt?: unknown } | null;
};
export function workerStale(snapshot: Snapshot, now = Date.now()) {
  return !Number.isFinite(snapshot.publishedAt) || now - snapshot.publishedAt > WORKER_STALE_MS;
}

/** Deadlines whose passage changes freshness without any new publication. */
function freshnessDeadlines(snapshot: Snapshot | null): number[] {
  if (!snapshot) return [];
  const deadlines: number[] = [];
  const add = (timestamp: unknown, ttlMs: number) => {
    if (typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp > 0 && ttlMs > 0)
      deadlines.push(timestamp + ttlMs + 1);
  };
  if (Number.isFinite(snapshot.publishedAt)) deadlines.push(snapshot.publishedAt + WORKER_STALE_MS + 1);
  add(snapshot.canonicalQueueObservation?.updatedAt, WORKER_OBSERVATION_TTL_MS);
  const addPhase = (entry?: PhaseCarrier | null) => {
    add(entry?.executionPhase?.observedAt, WORKER_OBSERVATION_TTL_MS);
    add(entry?.progress?.updatedAt, WORKER_STALE_MS);
  };
  addPhase(snapshot.current);
  for (const group of [snapshot.currentByExecutor, snapshot.activeByProvider, snapshot.activeByExecutor])
    for (const entry of Object.values(group ?? {})) addPhase(entry);
  return deadlines;
}

export function createSnapshotCache<T extends { snapshot: Snapshot | null }>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const notify = () => listeners.forEach((listen) => listen());
  const schedule = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!listeners.size) return;
    const now = Date.now();
    const next = freshnessDeadlines(state.snapshot)
      .filter((deadline) => deadline > now)
      .sort((a, b) => a - b)[0];
    if (next === undefined) return;
    const delay = next - now;
    timer = setTimeout(
      () => {
        timer = undefined;
        // Preserve source data; only signal the time-dependent freshness transition.
        state = { ...state };
        notify();
        schedule();
      },
      Math.min(delay, 2_147_483_647),
    );
  };
  return {
    get: () => state,
    size: () => listeners.size,
    set(next: T) {
      state = next;
      schedule();
      notify();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      schedule();
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          clearTimeout(timer);
          timer = undefined;
        }
      };
    },
  };
}
