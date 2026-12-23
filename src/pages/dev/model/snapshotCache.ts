/** Shared cache with one expiry notification, so independent consumers cannot miss an update. */
export const WORKER_STALE_MS = 90_000;
type Snapshot = { publishedAt: number };
export function workerStale(snapshot: Snapshot, now = Date.now()) {
  return !Number.isFinite(snapshot.publishedAt) || now - snapshot.publishedAt > WORKER_STALE_MS;
}

export function createSnapshotCache<T extends { snapshot: Snapshot | null }>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const notify = () => listeners.forEach((listen) => listen());
  const schedule = () => {
    clearTimeout(timer);
    timer = undefined;
    const timestamp = state.snapshot?.publishedAt;
    if (!listeners.size || timestamp == null || !Number.isFinite(timestamp)) return;
    const delay = timestamp + WORKER_STALE_MS + 1 - Date.now();
    if (delay <= 0) return;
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
