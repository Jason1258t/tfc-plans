import { subscribeEvents } from '@/shared/api';
import { OCW, newerSnapshot, sendControl } from './ocw';
import { useSyncExternalStore } from 'react';
import { createSnapshotCache, workerStale } from './snapshotCache';
export { workerStale, WORKER_STALE_MS } from './snapshotCache';
import { statisticsReader } from './workerStatistics';
import {
  devApi,
  controlGate,
  readStatistics,
  headers,
  workerCall,
  type QueueExecutorTransferReceipt,
  type WorkerSnapshot,
} from './api';
import { overlayTransfer } from './queueExecutorTransfer';

/** Общий поток снимков для панели и окон задач; кеш сохраняется между подписчиками. */
interface State {
  snapshot: WorkerSnapshot | null;
  loaded: boolean;
  error: string | null;
}
const cache = createSnapshotCache<State>({ snapshot: null, loaded: false, error: null });
let pending: Promise<WorkerSnapshot | null> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const confirmations = new Map<string, QueueExecutorTransferReceipt>();
const POLL_MS = 10_000;

let stopStream: (() => void) | undefined;
let revision = 0;
if (!OCW)
  controlGate.subscribe(() => {
    const error = controlGate.blocked();
    if (!error) return;
    revision++;
    confirmations.clear();
    cache.set({ snapshot: null, loaded: true, error });
  });
const statistics = statisticsReader(
  (epoch, signal) => readStatistics(epoch, signal),
  () => {
    const state = cache.get();
    if (!state.snapshot) return;
    cache.set({ ...state, snapshot: statistics.attach(state.snapshot) });
  },
);
function syncStatistics(snapshot: WorkerSnapshot | null) {
  if (OCW) statistics.update(snapshot, cache.size() > 0 && document.visibilityState === 'visible');
}
function publish(snapshot: WorkerSnapshot | null) {
  if (OCW && !newerSnapshot(cache.get().snapshot, snapshot)) return;
  revision++;
  if (snapshot) {
    for (const [id, receipt] of confirmations) {
      const updated = overlayTransfer(snapshot, receipt);
      if (updated === snapshot) confirmations.delete(id);
      else snapshot = updated;
    }
  } else confirmations.clear();
  syncStatistics(snapshot);
  cache.set({ snapshot: OCW && snapshot ? statistics.attach(snapshot) : snapshot, loaded: true, error: null });
}
async function poll() {
  if (pending) return;
  const start = revision;
  pending = devApi.workerSnapshot();
  try {
    const next = await pending;
    if (!OCW && start === revision && controlGate.blocked()) {
      if (!next || !Number.isFinite(next.publishedAt) || workerStale(next)) return;
      controlGate.acceptSnapshot();
    }
    if (OCW || start === revision) publish(next);
  } catch (e) {
    if (start === revision) {
      cache.set({ ...cache.get(), loaded: true, error: (e as Error).message });
    }
  } finally {
    pending = null;
  }
}

function stream() {
  stopStream?.();
  if (!OCW || document.visibilityState !== 'visible') return;
  stopStream = subscribeEvents(OCW + '/dev/worker/events', {
    redirect: 'error',
    onReconnect: () => void refreshWorkerSnapshot(),
    headers,
    onEvent: ({ event, data }) => {
      if (event === 'snapshot') publish(JSON.parse(data).worker);
    },
    onError: () => void poll(),
  });
}

const controls = new Set<string>();
export async function controlWorker(snapshot: WorkerSnapshot, pause: boolean, executorId = '') {
  if (controls.has(executorId)) throw new Error('Команда уже выполняется.');
  controls.add(executorId);
  try {
    if (!OCW) {
      if (executorId) return await devApi.executorControl(executorId, pause ? 'pause' : 'resume');
      const { worker } = await (pause ? devApi.workerPause() : devApi.workerResume());
      if (
        worker &&
        typeof worker.publishedAt === 'number' &&
        worker.publishedAt >= (cache.get().snapshot?.publishedAt ?? 0)
      )
        publish(worker);
      else void refreshWorkerSnapshot();
      return { executorId, paused: worker?.paused };
    }
    const latest = cache.get().snapshot;
    if (latest && (latest.workerEpoch !== snapshot.workerEpoch || latest.stateVersion !== snapshot.stateVersion))
      throw new Error('Состояние уже изменилось. Проверьте показания.');
    const result = await sendControl(workerCall, snapshot, pause, executorId).catch((error) => {
      void refreshWorkerSnapshot();
      throw error;
    });
    const current = cache.get().snapshot ?? snapshot;
    if (current.workerEpoch !== snapshot.workerEpoch || (current.stateVersion ?? -1) > result.stateVersion)
      throw new Error('Воркер уже изменил состояние. Проверьте актуальные показания.');
    if ((current.stateVersion ?? -1) < result.stateVersion) {
      publish({
        ...current,
        stateVersion: result.stateVersion,
        ...(executorId
          ? {
              instances: current.instances?.map((i) => (i.id === executorId ? { ...i, paused: result.paused } : i)),
            }
          : { paused: result.paused, manualPaused: result.manualPaused }),
      });
    }
    return result;
  } finally {
    controls.delete(executorId);
  }
}

/** Немедленно перечитать общий снимок после действия пользователя. */
export async function refreshWorkerSnapshot() {
  if (pending) await pending.catch(() => undefined);
  await poll();
}

/** Show only a server receipt, and never apply it to a new generation or a claimed row. */
export function confirmQueueExecutorTransfer(receipt: QueueExecutorTransferReceipt) {
  const state = cache.get();
  if (!state.snapshot) return;
  const snapshot = overlayTransfer(state.snapshot, receipt);
  if (snapshot === state.snapshot) return;
  confirmations.set(receipt.queueId, receipt);
  cache.set({ ...state, snapshot });
}

const tick = () => document.visibilityState === 'visible' && void poll();
const visible = () => {
  syncStatistics(cache.get().snapshot);
  stream();
  tick();
};

function subscribe(listener: () => void) {
  const stop = cache.subscribe(listener);
  if (cache.size() === 1) {
    syncStatistics(cache.get().snapshot);
    void poll();
    stream();
    timer = setInterval(tick, OCW ? 60_000 : POLL_MS);
    document.addEventListener('visibilitychange', visible);
  }
  return () => {
    stop();
    if (!cache.size() && timer) {
      statistics.stop();
      stopStream?.();
      clearInterval(timer);
      timer = null;
      document.removeEventListener('visibilitychange', visible);
    }
  };
}

export function useWorkerSnapshot(): State {
  return useSyncExternalStore(subscribe, cache.get, cache.get);
}
