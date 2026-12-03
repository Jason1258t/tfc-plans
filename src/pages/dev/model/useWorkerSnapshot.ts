import { useEffect, useState } from 'react';
import { devApi, type WorkerSnapshot } from './api';

/**
 * Живой снимок воркера — один опрос на всех подписчиков (панель очереди и карточки задач): воркер публикует
 * раз в несколько секунд, чаще читать незачем. Свежесть проверяет WORKER_STALE_MS — три пропущенных такта
 * публикации (воркер бьётся не реже раза в 30 секунд).
 */
let cached: WorkerSnapshot | null = null;
let loaded = false;
let pending: Promise<WorkerSnapshot | null> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let subscribers = 0;
const listeners = new Set<(s: WorkerSnapshot | null) => void>();
const POLL_MS = 10_000;
/** Нет свежего снимка дольше этого — связи с воркером нет (воркер остановлен или сервер сборки недоступен) */
export const WORKER_STALE_MS = 90_000;

async function poll() {
  pending ??= devApi
    .workerSnapshot()
    .catch(() => null)
    .finally(() => {
      pending = null;
    });
  const next = await pending;
  if (next !== null) {
    cached = next;
    loaded = true;
  }
  listeners.forEach((l) => l(cached));
}

export function useWorkerSnapshot(): { snapshot: WorkerSnapshot | null; loaded: boolean } {
  // Начальное значение — кеш на момент монтирования; дальше обновляет общий опрос через listeners
  const [snapshot, setSnapshot] = useState<WorkerSnapshot | null>(cached);
  useEffect(() => {
    subscribers++;
    listeners.add(setSnapshot);
    const tick = () => document.visibilityState === 'visible' && void poll();
    if (subscribers === 1) {
      void poll();
      timer = setInterval(tick, POLL_MS);
      document.addEventListener('visibilitychange', tick);
    }
    return () => {
      subscribers--;
      listeners.delete(setSnapshot);
      if (!subscribers && timer) {
        clearInterval(timer);
        timer = null;
        document.removeEventListener('visibilitychange', tick);
      }
    };
  }, []);
  return { snapshot, loaded };
}

/** Снимок устарел: воркер давно не публиковал состояние */
export const workerStale = (snapshot: WorkerSnapshot) => Date.now() - snapshot.publishedAt > WORKER_STALE_MS;
