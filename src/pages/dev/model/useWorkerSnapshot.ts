import { useEffect, useState } from 'react';
import { devApi, type QueueExecutorTransferReceipt, type WorkerSnapshot } from './api';
import { overlayTransfer } from './queueExecutorTransfer';

/** Один опрос снимка для панели и окон задач; кеш сохраняется между подписчиками. */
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

async function poll() {
  if (pending) return;
  pending = devApi.workerSnapshot();
  try {
    let snapshot = await pending;
    if (snapshot) {
      for (const [id, receipt] of confirmations) {
        const updated = overlayTransfer(snapshot, receipt);
        if (updated === snapshot) confirmations.delete(id);
        else snapshot = updated;
      }
    } else confirmations.clear();
    cached = { snapshot, loaded: true, error: null };
  } catch (e) {
    cached = { ...cached, loaded: true, error: (e as Error).message };
  } finally {
    pending = null;
  }
  listeners.forEach((listener) => listener(cached));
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

export function useWorkerSnapshot(): State {
  const [state, setState] = useState(cached);
  useEffect(() => {
    listeners.add(setState);
    if (listeners.size === 1) {
      void poll();
      timer = setInterval(tick, POLL_MS);
      document.addEventListener('visibilitychange', tick);
    }
    return () => {
      listeners.delete(setState);
      if (!listeners.size && timer) {
        clearInterval(timer);
        timer = null;
        document.removeEventListener('visibilitychange', tick);
      }
    };
  }, []);
  return state;
}

/** Снимок устарел: воркер давно не публиковал состояние. */
export const workerStale = (snapshot: WorkerSnapshot) => Date.now() - snapshot.publishedAt > WORKER_STALE_MS;
