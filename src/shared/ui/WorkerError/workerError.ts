/**
 * Безопасное представление ошибки воркера для UI.
 *
 * Сырьё приходит из GET /dev/worker (поля error / syncError) — обычно простая строка,
 * реже структурированный JSON с кодом, HTTP-статусом и идентификаторами. Классификация
 * детерминированная: мы не угадываем причину по произвольному тексту, а опираемся на
 * HTTP-статус и набор надёжных маркеров. В коротком сообщении для пользователя нет URL,
 * секресов и внутренних адресов. Полный технический текст попадает только в «Подробности»
 * после очистки.
 *
 * Категории:
 *   timeout — сеть не ответила вовремя
 *   unavailable — сервис недоступен (включая 503 перегрузку провайдера)
 *   auth — нет или неверная авторизация (401/403)
 *   quota — квота исчерпана (429)
 *   unknown — причина не определена
 */

export type WorkerErrorCategory = 'timeout' | 'unavailable' | 'auth' | 'quota' | 'unknown';

export interface WorkerError {
  /** Категория — determine tone и следующее действие. */
  category: WorkerErrorCategory;
  /** HTTP-статус, если удалось извлечь (иначе null). */
  httpStatus: number | null;
  /** Короткое сообщение для пользователя по-русски, без URL и секретов. */
  message: string;
  /** Следующее действие по-русски. */
  nextStep: string;
  /** Очищенный технический текст для иконки «Подробности» (null — ничего показывать не надо). */
  safeDetails: string | null;
  /** Сохранённое время события (опublikования снимка), если есть. */
  timestamp: number | null;
  /** ID корреляции/попытки, если встретился в сырье. */
  correlationId: string | null;
  /** ID попытки, если встретился в сырье. */
  attemptId: string | null;
}

/** Маркер секресоподобного значения, которое надо убрать из безопасного текста. */
const SECRET_PATTERNS: RegExp[] = [
  /sk-[A-Za-z0-9]{8,}/g, // OpenAI-подобные ключи
  /sk-cp-[A-Za-z0-9]{8,}/g, // FreeLLMAPI client-profile ключи
  /Bearer\s+[A-Za-z0-9._-]+/g, // Bearer-токены
  /(?:api[_-]?key|token|secret|password)\s*[:=]\s*[^\s&;]+/gi,
];
/** Внутренние URL/домены и их параметры — убираем хост, оставляем путь без query. */
const URL_PATTERN = /https?:\/\/[^\s<>"')]+/g;
/** Стек-трейс начинается со строки вида "at " или "Error:". */
const STACK_START = /(?:^|\n)(?:at\s|\s+at\s|Error:)/;

/** Надёжные маркеры по категориям (регистр не важен). */
const MARKERS: Record<WorkerErrorCategory, RegExp[]> = {
  timeout: [
    /\btimeout\b/i,
    /ETIMEDOUT/i,
    /aborted/i,
    /AbortSignal/i,
    /timed.?out/i,
    /не ответил вовремя/i,
    /время истекло/i,
  ],
  unavailable: [/\b503\b/, /overloaded/i, /max_wait_ms/i, /unavailable/i, /сервис.?недоступен/i, /недоступен/i],
  auth: [
    /\b401\b/,
    /\b403\b/,
    /unauthorized/i,
    /forbidden/i,
    /проверка подлинности/i,
    /нет доступа/i,
    /доступ запрещен/i,
  ],
  quota: [/\b429\b/, /quota/i, /rate.?limit/i, /лимит.?исчерпан/i, /квота/i],
  unknown: [],
};

/** Извлечь первый подходящий HTTP-статус из текста (100–599). */
function extractHttpStatus(text: string): number | null {
  const match = text.match(/\b([1-5][0-9]{2})\b/);
  if (!match) return null;
  const code = Number(match[1]);
  return code >= 100 && code <= 599 ? code : null;
}

/** Детерминированная классификация legacy-строки без структуры. */
function classifyLegacy(raw: string, httpStatus: number | null): WorkerErrorCategory {
  const order: WorkerErrorCategory[] = ['timeout', 'unavailable', 'auth', 'quota'];
  for (const cat of order) {
    const hasMarker = MARKERS[cat].some((re) => re.test(raw));
    const matchesStatus =
      (cat === 'unavailable' && httpStatus === 503) ||
      (cat === 'auth' && httpStatus != null && (httpStatus === 401 || httpStatus === 403)) ||
      (cat === 'quota' && httpStatus === 429);
    if (hasMarker || matchesStatus) return cat;
  }
  return 'unknown';
}

/** Убрать секресы, внутренние URL и стек-трейс; оставить только безопасный технический текст. */
function sanitizeDetails(raw: string): string {
  let text = raw;
  // Сначала URL — целиком, включая секресы и параметры внутри, чтобы внутренние домены не остались.
  text = text.replace(URL_PATTERN, '[URL]');
  // Секресы — без пробелов, чтобы не ломать последующие совпадения.
  for (const re of SECRET_PATTERNS) text = text.replace(re, '[секрет]');
  // Стек-трейс — отрезаем, начиная с первой строки at/Error.
  const stackIdx = text.search(STACK_START);
  if (stackIdx >= 0) text = text.slice(0, stackIdx);
  return text.trim();
}

/** Короткое сообщение и следующее действие по категории. */
function categoryText(
  category: WorkerErrorCategory,
  httpStatus: number | null,
): {
  message: string;
  nextStep: string;
} {
  switch (category) {
    case 'timeout':
      return {
        message: 'Трекер не ответил вовремя.',
        nextStep: 'Попробуйте ещё раз или проверьте соединение.',
      };
    case 'unavailable':
      if (httpStatus === 503)
        return {
          message: 'Очередь провайдера перегружена.',
          nextStep: 'Попробуйте позже.',
        };
      return {
        message: 'Сервис временно недоступен.',
        nextStep: 'Попробуйте позже.',
      };
    case 'auth':
      return {
        message: 'Нет доступа к сервису.',
        nextStep: 'Проверьте ключ и вход на сайт.',
      };
    case 'quota':
      return {
        message: 'Квота исчерпана.',
        nextStep: 'Подождите сброса лимита или смените провайдера.',
      };
    case 'unknown':
      return {
        message: 'Произошла ошибка.',
        nextStep: 'Попробуйте ещё раз.',
      };
  }
}

/**
 * Распарсить сырьё ошибки в безопасное представление.
 * При отсутствии сырья возвращает null — при успешном снимке старая ошибка считается убраной.
 */
export function formatWorkerError(raw: string | null, publishedAt?: number): WorkerError | null {
  if (raw === null || raw === undefined || raw === '') return null;

  let httpStatus: number | null = null;
  let correlationId: string | null = null;
  let attemptId: string | null = null;
  let timestamp: number | null = publishedAt ?? null;
  let category: WorkerErrorCategory = 'unknown';
  let safeDetails: string | null = null;

  // Попытка прочитать структурированную ошибку (JSON).
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      httpStatus =
        typeof parsed.status === 'number'
          ? parsed.status
          : typeof parsed.code === 'number'
            ? parsed.code
            : extractHttpStatus(String(parsed.message ?? parsed.error ?? ''));
      correlationId =
        typeof parsed.correlationId === 'string'
          ? parsed.correlationId
          : typeof parsed.cid === 'string'
            ? parsed.cid
            : null;
      attemptId =
        typeof parsed.attemptId === 'string'
          ? parsed.attemptId
          : typeof parsed.attempt === 'string'
            ? parsed.attempt
            : null;
      if (typeof parsed.timestamp === 'number') timestamp = parsed.timestamp;
      else if (typeof parsed.publishedAt === 'number') timestamp = parsed.publishedAt;
      const msg =
        typeof parsed.message === 'string' ? parsed.message : typeof parsed.error === 'string' ? parsed.error : '';
      safeDetails = sanitizeDetails(JSON.stringify(parsed));
      if (httpStatus != null || msg) {
        category =
          httpStatus === 503 || MARKERS.unavailable.some((re) => re.test(msg))
            ? 'unavailable'
            : httpStatus === 401 || httpStatus === 403 || MARKERS.auth.some((re) => re.test(msg))
              ? 'auth'
              : httpStatus === 429 || MARKERS.quota.some((re) => re.test(msg))
                ? 'quota'
                : MARKERS.timeout.some((re) => re.test(msg))
                  ? 'timeout'
                  : 'unknown';
      } else {
        category = 'unknown';
      }
      const { message, nextStep } = categoryText(category, httpStatus);
      return { category, httpStatus, message, nextStep, safeDetails, timestamp, correlationId, attemptId };
    }
  } catch {
    // Не JSON — классифицируем как legacy-строку ниже.
  }

  httpStatus = extractHttpStatus(raw);
  category = classifyLegacy(raw, httpStatus);
  safeDetails = sanitizeDetails(raw);
  const { message, nextStep } = categoryText(category, httpStatus);
  return { category, httpStatus, message, nextStep, safeDetails, timestamp, correlationId, attemptId };
}
