import { subscribeEvents } from '@/shared/api';
import { OCW, newerSnapshot, sendControl } from './ocw';
import { useEffect, useState } from 'react';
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
let cached: State = { snapshot: null, loaded: false, error: null };
let pending: Promise<WorkerSnapshot | null> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const confirmations = new Map<string, QueueExecutorTransferReceipt>();
const listeners = new Set<(s: State) => void>();
const POLL_MS = 10_000;
/** Нет свежего снимка дольше трёх тактов публикации — связи с воркером нет. */
export const WORKER_STALE_MS = 90_000;

let stopStream: (() => void) | undefined;
let revision = 0;
if (!OCW)
  controlGate.subscribe(() => {
    const error = controlGate.blocked();
    if (!error) return;
    revision++;
    confirmations.clear();
    cached = { snapshot: null, loaded: true, error };
    listeners.forEach((listener) => listener(cached));
  });
const statistics = statisticsReader(
  (epoch, signal) => readStatistics(epoch, signal),
  () => {
    if (!cached.snapshot) return;
    cached = { ...cached, snapshot: statistics.attach(cached.snapshot) };
    listeners.forEach((listener) => listener(cached));
  },
);
function syncStatistics(snapshot: WorkerSnapshot | null) {
  if (OCW) statistics.update(snapshot, listeners.size > 0 && document.visibilityState === 'visible');
}
function publish(snapshot: WorkerSnapshot | null) {
  if (OCW && !newerSnapshot(cached.snapshot, snapshot)) return;
  revision++;
  if (snapshot) {
    for (const [id, receipt] of confirmations) {
      const updated = overlayTransfer(snapshot, receipt);
      if (updated === snapshot) confirmations.delete(id);
      else snapshot = updated;
    }
  } else confirmations.clear();
  syncStatistics(snapshot);
  cached = { snapshot: OCW && snapshot ? statistics.attach(snapshot) : snapshot, loaded: true, error: null };

  listeners.forEach((listener) => listener(cached));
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
      cached = { ...cached, loaded: true, error: (e as Error).message };
      listeners.forEach((listener) => listener(cached));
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
      if (worker && typeof worker.publishedAt === 'number' && worker.publishedAt >= (cached.snapshot?.publishedAt ?? 0))
        publish(worker);
      else void refreshWorkerSnapshot();
      return { executorId, paused: worker?.paused };
    }
    if (
      cached.snapshot &&
      (cached.snapshot.workerEpoch !== snapshot.workerEpoch || cached.snapshot.stateVersion !== snapshot.stateVersion)
    )
      throw new Error('Состояние уже изменилось. Проверьте показания.');
    const result = await sendControl(workerCall, snapshot, pause, executorId).catch((error) => {
      void refreshWorkerSnapshot();
      throw error;
    });
    const current = cached.snapshot ?? snapshot;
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
  if (!cached.snapshot) return;
  const snapshot = overlayTransfer(cached.snapshot, receipt);
  if (snapshot === cached.snapshot) return;
  confirmations.set(receipt.queueId, receipt);
  cached = { ...cached, snapshot };
  listeners.forEach((listener) => listener(cached));
}

const tick = () => document.visibilityState === 'visible' && void poll();
const visible = () => {
  syncStatistics(cached.snapshot);
  stream();
  tick();
};

export function useWorkerSnapshot(): State {
  const [state, setState] = useState(cached);
  useEffect(() => {
    listeners.add(setState);
    if (listeners.size === 1) {
      syncStatistics(cached.snapshot);
      void poll();
      stream();
      timer = setInterval(tick, OCW ? 60_000 : POLL_MS);
      document.addEventListener('visibilitychange', visible);
    }
    return () => {
      listeners.delete(setState);
      if (!listeners.size && timer) {
        statistics.stop();
        stopStream?.();
        clearInterval(timer);
        timer = null;
        document.removeEventListener('visibilitychange', visible);
      }
    };
  }, []);
  return state;
}

/** Снимок устарел: воркер давно не публиковал состояние. */
export const workerStale = (snapshot: WorkerSnapshot) => Date.now() - snapshot.publishedAt > WORKER_STALE_MS;
