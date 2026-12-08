import type { WorkerSnapshot } from './api';
import type { WorkerTokens } from './api';

/** Короткие человекочитаемые форматы для снимка воркера (панель очереди и карточка задачи) */

const compact = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });

/** 12345 → «12,3 тыс.»; числа до тысячи — как есть */
export const fmtCount = (n?: number | null): string | null =>
  n === undefined || n === null ? null : compact.format(n);

/** Токены одной строкой: «вход 12,3 тыс. · выход 5,6 тыс.» */
export function fmtTokens(t?: WorkerTokens | null): string | null {
  if (!t) return null;
  const parts: string[] = [];
  if (t.input !== undefined) parts.push(`вход ${compact.format(t.input)}`);
  if (t.output !== undefined) parts.push(`выход ${compact.format(t.output)}`);
  return parts.join(' · ') || null;
}

/** Миллисекунды → «5 мин», «1 ч 20 мин» */
export function fmtDuration(ms?: number | null): string | null {
  if (ms === undefined || ms === null || ms < 0) return null;
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'меньше минуты';
  const h = Math.floor(min / 60);
  return h ? `${h} ч ${min % 60} мин` : `${min} мин`;
}

/** Сколько прошло с момента: «15 мин» (Date.now здесь, чтобы в рендере компонентов его не было) */
export const fmtSince = (ts?: number | null): string | null => (ts ? fmtDuration(Date.now() - ts) : null);

/** МиБ → «8,2 ГиБ» (десятичная запятая — как в остальных числах сайта) */
export const fmtGiB = (mib?: number | null): string | null =>
  mib === undefined || mib === null ? null : `${(mib / 1024).toFixed(1).replace('.', ',')} ГиБ`;

/** Режим ресурсов снимка по-русски */
export const RESOURCE_MODE: Record<string, string> = {
  normal: 'ресурсы в норме',
  pressure: 'нагрузка на память',
  stand: 'ждёт стенд Minecraft',
  critical: 'критическая нехватка памяти',
  unknown: 'состояние неизвестно',
};

/** Исход попытки воркера по-русски; неизвестный — как есть */
export const fmtOutcome = (v?: string | null): string =>
  ({
    completed: 'готово',
    failed: 'сбой',
    cancelled: 'отменена',
    timeout: 'превышено время',
    idle: 'нет активности',
    memory: 'не хватает памяти',
    'start-failure': 'ошибка запуска',
  })[v ?? ''] ??
  v ??
  '';

/** Момент события транскрипта: «21:40:05» */
export const fmtTime = (t?: number | null): string => (t ? new Date(t).toLocaleTimeString('ru-RU') : '');

/** Время начала попытки: «21:40» */
export const fmtStart = (t?: number | null): string =>
  t ? new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '';

/** Начало или конец попытки: «3 дек, 21:40» */
export const fmtDateTime = (t?: number | null): string =>
  t ? new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

/** Доступность API и возможность выполнять задачи — независимые состояния. */
export function workerExecutionStatus(snapshot: WorkerSnapshot, stale: boolean) {
  if (stale) return { state: 'offline', text: 'Состояние неизвестно — нет свежего снимка' };
  if (snapshot.resources?.mode === 'critical')
    return { state: 'critical', text: 'Выполнение заморожено — критическая нехватка памяти' };
  if (['pressure', 'stand'].includes(snapshot.resources?.mode ?? ''))
    return { state: 'warning', text: snapshot.current ? 'Работает с ограничением памяти' : 'Ожидает свободную память' };
  if (snapshot.error) return { state: 'critical', text: 'Ошибка воркера — проверьте подробности' };
  if (snapshot.paused)
    return {
      state: 'paused',
      text: snapshot.current ? 'Пауза очереди — текущая задача ещё выполняется' : 'Пауза — новые задачи не запускаются',
    };
  if (snapshot.modelReady === false) return { state: 'warning', text: 'Ожидает настройки модели' };
  if (snapshot.resources?.mode !== 'normal') return { state: 'offline', text: 'Состояние ресурсов неизвестно' };
  if (snapshot.current) return { state: 'running', text: 'Выполняет задачу' };
  return { state: 'idle', text: snapshot.waiting?.length ? 'Ожидает запуска задачи' : 'Ожидает задач' };
}
