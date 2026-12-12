import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { devApi, type SessionMeta, type SessionTokenUsage } from './api';
import { sumSessionTokens, type SessionUsage, sumServerUsage } from './sessionEvents';

/** Состояние расхода по одной сессии (попытке) */
export type SessionUsageState =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'ready'; usage: SessionUsage }
  /** Итог уже есть на сервере — транскрипт скачивать не нужно */
  | { state: 'server'; usage: SessionTokenUsage[] }
  | { state: 'error'; error: string };

/** Ответ сервера сборки по сессиям задачи: список попыток и ошибка чтения */
interface SessionsState {
  /** задача, для которой пришли сессии */
  id: number;
  /** список попыток; null — не прочитан */
  list: SessionMeta[] | null;
  error: string | null;
}

/** Сколько сессий читаем одновременно: транскрипт каждой — до мегабайта */
const CONCURRENCY = 3;
/** Столько сессий считаем сразу; остальные — по кнопке (их транскрипты тяжёлые) */
const AUTO_LIMIT = 8;

/** Итог по всем сессиям задачи (основная + субагенты): сумма токенов и шагов */
export interface SessionTotals {
  /** Общая сумма токенов по всем сессиям задачи; null — ещё не считаны */
  tokens: number | null;
  /** Общее число шагов по всем сессиям */
  steps: number;
  /** Attempt основной (ведущей) сессии — первой попытки задачи */
  mainAttempt: string | null;
}

/** Очередь с ограничением: одновременно не больше limit запросов */
async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++];
      await fn(item);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
}

/**
 * Сессии воркера по задаче: список завершённых попыток и расход токенов в каждой.
 *
 * Если у попытки уже есть итог от воркера (`meta.usage`), он читается с сервера и
 * транскрипт не скачивается. Иначе расход считается по транскрипту самой сессии — свой
 * запрос на сессию. Считаем по одной сессии: шаги разных сессий в сумму не попадают.
 */
export function useTaskSessions(taskId: number) {
  const [state, setState] = useState<SessionsState | null>(null);
  const [usage, setUsage] = useState<Record<string, SessionUsageState>>({});
  /** Ручное обновление: пока идёт запрос, кнопка неактивна */
  const [refreshing, setRefreshing] = useState(false);
  /** Ответы прошлой задачи не должны переписать состояние текущей */
  const gen = useRef(0);
  // Ответ прошлой задачи не показываем: пока не пришёл новый — сессий ещё нет
  const sessions = state && state.id === taskId ? state.list : null;
  const error = state && state.id === taskId ? state.error : null;

  /** Расход одной сессии: её транскрипт — сумма её шагов */
  const countUsage = useCallback(async (id: number, attempt: string, mine: number) => {
    setUsage((cur) => ({ ...cur, [attempt]: { state: 'loading' } }));
    try {
      const info = await devApi.session(id, attempt);
      if (gen.current !== mine) return;
      setUsage((cur) => ({ ...cur, [attempt]: { state: 'ready', usage: sumSessionTokens(info.events) } }));
    } catch (e) {
      if (gen.current !== mine) return;
      setUsage((cur) => ({ ...cur, [attempt]: { state: 'error', error: (e as Error).message } }));
    }
  }, []);

  /** Список сессий и расход первых сессий */
  const load = useCallback(
    async (id: number, mine: number) => {
      let list: SessionMeta[] = [];
      let error: string | null = null;
      try {
        list = await devApi.sessions(id);
      } catch (e) {
        error = (e as Error).message;
      }
      if (gen.current !== mine) return;
      setState({ id, list: error ? null : list, error });
      if (error) return;
      // Попытки с итогом сервера — не скачиваем транскрипт; остальные — считаем по нему
      const initial: Record<string, SessionUsageState> = {};
      const toCount: SessionMeta[] = [];
      for (const meta of list) {
        if (meta.usage) {
          initial[meta.attempt] = { state: 'server', usage: meta.usage };
        } else {
          initial[meta.attempt] = { state: 'idle' as const };
          toCount.push(meta);
        }
      }
      setUsage(initial);
      await mapLimit(toCount.slice(0, AUTO_LIMIT), CONCURRENCY, (meta) => countUsage(id, meta.attempt, mine));
    },
    [countUsage],
  );

  /** Расход остальных сессий — по кнопке: их транскрипты тяжёлые */
  const loadRest = useCallback(async () => {
    const mine = gen.current;
    const rest = (sessions ?? []).filter((m) => !m.usage).filter((m) => usage[m.attempt]?.state === 'idle');
    if (!rest.length) return;
    await mapLimit(rest, CONCURRENCY, (meta) => countUsage(taskId, meta.attempt, mine));
  }, [sessions, usage, countUsage, taskId]);

  useEffect(() => {
    // taskId = 0 — компонент смонтирован без задачи (например, воркер простаивает): запрос не нужен
    if (!taskId) return;
    const mine = ++gen.current;
    // чтение асинхронное: состояние меняется после ответа, а не в теле эффекта
    void (async () => {
      await load(taskId, mine);
    })();
    return () => {
      // смена задачи или закрытие окна: ответы прошлой задачи состояние не трогают
      gen.current = -1;
    };
  }, [taskId, load]);

  /** Перечитать список и расход заново */
  const reload = useCallback(() => {
    setRefreshing(true);
    void load(taskId, gen.current).finally(() => setRefreshing(false));
  }, [taskId, load]);

  // Сессии, расход которых считаем по кнопке: их транскрипты тяжёлые, итога сервера нет
  const pending = (sessions ?? []).filter((m) => !m.usage).filter((m) => usage[m.attempt]?.state === 'idle').length;

  /** Общая сумма токенов по всем уже посчитанным сессиям (основная + субагенты) */
  const total = useMemo<SessionTotals>(() => {
    let tokens = 0;
    let steps = 0;
    let any = false;
    for (const state of Object.values(usage)) {
      if (state.state === 'ready' && state.usage.tokens !== null) {
        tokens += state.usage.tokens;
        steps += state.usage.steps;
        any = true;
      } else if (state.state === 'server') {
        const s = sumServerUsage(state.usage);
        if (s.tokens !== null) {
          tokens += s.tokens;
          steps += s.steps;
          any = true;
        }
      }
    }
    const main = sessions?.[0]?.attempt ?? null;
    return { tokens: any ? tokens : null, steps, mainAttempt: main };
  }, [usage, sessions]);

  return { sessions, usage, error, refreshing, pending, reload, loadRest, ...total };
}
