import type { SessionEvent, SessionTokenUsage } from './api';

/** v2 — полные снимки блока по id; строки старых попыток дописываются без преобразования. */
export function mergeSessionEvents(previous: SessionEvent[], updates: SessionEvent[]): SessionEvent[] {
  const result = [...previous];
  const positions = new Map(
    result.flatMap((event, index) => (event.v === 2 && event.id ? [[event.id, index] as const] : [])),
  );
  for (const event of updates) {
    const index = event.v === 2 && event.id ? positions.get(event.id) : undefined;
    if (index !== undefined) result[index] = event;
    else {
      if (event.v === 2 && event.id) positions.set(event.id, result.length);
      result.push(event);
    }
  }
  return result.sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
}

/** Расход токенов одной сессии: всего и сколько шагов (запросов к модели) учтено */
export interface SessionUsage {
  /** Всего токенов сессии; null — шагов с токенами нет (старая попытка: токены тогда не считали) */
  tokens: number | null;
  /** Сколько шагов (запросов к модели) попало в сумму */
  steps: number;
}

/**
 * Расход токенов сессии по её транскрипту: в событии шага `tokens` — уже итог шага
 * (вход + выход + рассуждения + кэш), поэтому расход сессии — сумма её шагов.
 * Считается по одной сессии: шаги разных сессий не смешиваются.
 */
export function sumSessionTokens(events: SessionEvent[]): SessionUsage {
  let tokens = 0;
  let steps = 0;
  for (const event of events) {
    if (typeof event.tokens !== 'number' || !Number.isFinite(event.tokens)) continue;
    tokens += event.tokens;
    steps += 1;
  }
  return { tokens: steps ? tokens : null, steps };
}

/** Сумма токенов и шагов по итогу сервера (usage[] одной попытки). */
export function sumServerUsage(usage: SessionTokenUsage[]): SessionUsage {
  let tokens = 0;
  let steps = 0;
  let any = false;
  for (const u of usage) {
    tokens += Object.values(u.tokens).reduce((a, b) => a + b, 0);
    steps += u.steps;
    any = true;
  }
  return { tokens: any ? tokens : null, steps };
}

export const SESSION_STATUS: Record<string, string> = {
  starting: 'Запускается',
  generating: 'Генерирует ответ',
  reasoning: 'Обдумывает ответ',
  tool: 'Выполняет инструмент',
  idle: 'Ожидает следующий шаг',
  reconnecting: 'Восстанавливает поток',
  pending: 'Подготовка',
  running: 'Выполняется',
  completed: 'Готово',
  error: 'Ошибка',
};
