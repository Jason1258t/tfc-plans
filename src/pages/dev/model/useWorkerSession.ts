import { OCW } from './ocw';
import { useCallback, useEffect, useState } from 'react';
import { subscribeEvents, type ServerEvent } from '@/shared/api';
import { mergeSessionEvents } from './sessionEvents';
import { WORKER_BASE, devApi, headers, type SessionEvent, type SessionLive, type SessionSnapshot } from './api';

/**
 * Сообщения сессии воркера по задаче (dev #491): живой транскрипт попытки — трансляция сессии
 * (GET /dev/session?task=…), чтение fetch-стримом с обычным заголовком Authorization. Воркер шлёт хвост, только
 * пока задачу смотрят; трансляция не входит в опрос снимка. Завершённые сессии — devApi.sessions/session.
 */

/** Живой транскрипт: gen сменился — список начат заново (новый зритель, другая попытка) */
export interface LiveSession {
  attempt: number;
  gen: number;
  /** Сколько событий ушло раньше показанных (кольцо сервера и предел списка здесь) */
  cut: number;
  events: SessionEvent[];
}
/** «Свежий лог»: ждём ответа воркера / журнал получен / воркер или сервер отказали */
export type LogState = { state: 'pending' } | { state: 'done'; text: string } | { state: 'error'; text: string } | null;

/** Длинее список не растёт: старейшие уходят, счётчик cut их считает */
const MAX_EVENTS = 1000;
export function useWorkerSession(taskId: number) {
  const [live, setLive] = useState<LiveSession | null>(null);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<LogState>(null);

  const onEvent = useCallback(({ event, data }: ServerEvent) => {
    const msg = JSON.parse(data);
    if (event === 'snapshot') {
      const s: SessionSnapshot = msg;
      setLive(s.live);
      setOnline(s.online);
      // Чужой незакрытый запрос показываем как ожидание; свой журнал после переподключения не теряем
      setLog((cur) => (s.request ? { state: 'pending' } : cur?.state === 'pending' ? null : cur));
      setError(null);
    } else if (event === 'connection') {
      setOnline(msg.online === true);
    } else if (event === 'live') {
      const m: SessionLive = msg;
      setLive((prev) => {
        if (m.reset || !prev || prev.gen !== m.gen)
          return { attempt: m.attempt, gen: m.gen, cut: m.cut, events: m.events };
        const events = mergeSessionEvents(prev.events, m.events);
        const extra = Math.max(0, events.length - MAX_EVENTS);
        return {
          attempt: prev.attempt,
          gen: prev.gen,
          cut: m.cut + extra,
          events: extra ? events.slice(extra) : events,
        };
      });
    } else if (event === 'request') setLog({ state: 'pending' });
    else if (event === 'log') setLog({ state: 'done', text: String(msg.text ?? '') });
    else if (event === 'log-error') setLog({ state: 'error', text: String(msg.error ?? 'Воркер не ответил') });
  }, []);

  useEffect(
    () =>
      subscribeEvents(`${WORKER_BASE}/dev/session?task=${taskId}&v=2`, {
        redirect: OCW ? 'error' : 'follow',
        headers,
        onEvent,
        onError: (e) => setError(e.message),
        // Скрытая вкладка не держит трансляцию: воркер перестаёт слать хвост в никуда
        active: () => document.visibilityState === 'visible',
      }),
    [taskId, onEvent],
  );

  /**
   * «Свежий лог»: попросить у воркера последние 256 КиБ журнала попытки; ответ придёт в трансляцию — и может
   * прийти раньше ответа самого запроса, поэтому ждём с первого шага и ответ запроса ничего не перезаписывает.
   */
  const requestLog = useCallback(async () => {
    setLog({ state: 'pending' });
    try {
      await devApi.requestLog(taskId);
      setError(null);
    } catch (e) {
      setLog((cur) => (cur?.state === 'pending' ? { state: 'error', text: (e as Error).message } : cur));
    }
  }, [taskId]);

  return { live, online, error, log, requestLog };
}
