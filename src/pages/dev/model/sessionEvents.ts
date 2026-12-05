import type { SessionEvent } from './api';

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
