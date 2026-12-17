import type { WorkerModelStat, WorkerSnapshot, ModelRating } from './api';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** Подпровайдер модели по провайдеру (такая же логика, как в строках каталога). */
export function subProviderOf(provider: string): string | null {
  return provider === 'freellmapi' ? 'шлюз' : null;
}

/** Ключ модели в URL: каждая часть кодируется отдельно — слэш в id модели и пустой подпроваридер не ломают маршрут. */
export function modelLink(provider: string, subProvider: string | null, modelId: string): string {
  return `/dev/models/${encodeURIComponent(provider)}/${encodeURIComponent(subProvider ?? '')}/${encodeURIComponent(modelId)}`;
}

/** Попытки модели попали в окно: последняя попытка не старше окна. */
export function inWindow(lastAt: number | null, windowMs: number): boolean {
  if (lastAt == null) return false;
  return Date.now() - lastAt <= windowMs;
}

/** Детальная статистика одной модели: снимок воркера + агрегированные попытки. */
export interface ModelDetail {
  id: string;
  name: string;
  provider: string;
  subProvider: string | null;
  tier: string | null;
  enabled: boolean;
  status: string | null;
  reason: string | null;
  checkedAt: number | null;
  /** Мс на одну попытку. */
  speedMsPerAttempt: number | null;
  /** Доля завершённых попыток 0..1. */
  stability: number | null;
  /** Среднее число выходных токенов на попытку. */
  qualityTokensPerAttempt: number | null;
  attempts: number;
  completed: number;
  failed: number;
  lastAt: number | null;
  tokens: { input: number; output: number; reasoning: number; cacheRead: number; cacheWrite: number };
  toolCalls: number;
  errors: number;
  toolErrors: number;
  /** Суммарные задержки между чанками, мс (данные зонда скорости #673). */
  delays: number;
  durationMs: number;
  /** Оценка качества Q/R/S — полная аналитика доступна только через OCW сервер (#761). */
  rating: ModelRating | null;
  source: { checkedAt: number | null };
}

/** Собирает детальную карточку модели по ключу «провайдер | подпровайдер | модель». */
export function modelDetail(
  snapshot: WorkerSnapshot | null,
  stats: WorkerModelStat[],
  provider: string,
  modelId: string,
): ModelDetail | null {
  const models = snapshot?.models ?? [];
  const m = models.find((mm) => mm.provider === provider && mm.id === modelId);
  if (!m) return null;

  const stat = stats.find((s) => s.model === m.id);
  const attempts = stat?.attempts ?? 0;
  const completed = stat?.completed ?? 0;
  const failed = stat?.failed ?? 0;
  const durationMs = stat?.durationMs ?? m.durationMs ?? 0;
  const tokens = stat?.tokens ?? {};
  const output = tokens.output ?? 0;

  return {
    id: m.id,
    name: m.name,
    provider: m.provider,
    subProvider: subProviderOf(m.provider),
    tier: m.tier ?? null,
    enabled: m.enabled,
    status: m.status ?? null,
    reason: m.reason ?? null,
    checkedAt: m.checkedAt ?? null,
    speedMsPerAttempt: attempts > 0 && durationMs > 0 ? durationMs / attempts : null,
    stability: attempts > 0 ? completed / attempts : null,
    qualityTokensPerAttempt: attempts > 0 && output > 0 ? output / attempts : null,
    attempts,
    completed,
    failed,
    lastAt: stat?.lastAt ?? null,
    tokens: {
      input: tokens.input ?? 0,
      output,
      reasoning: tokens.reasoning ?? 0,
      cacheRead: tokens.cacheRead ?? 0,
      cacheWrite: tokens.cacheWrite ?? 0,
    },
    toolCalls: stat?.toolCalls ?? 0,
    errors: stat?.errors ?? 0,
    toolErrors: stat?.toolErrors ?? 0,
    delays: stat?.delays ?? 0,
    durationMs,
    rating: null,
    source: { checkedAt: m.checkedAt ?? null },
  };
}

/** Показания модели за окно (сутки / неделя). Попытки учитываются, если последняя в окне. */
export function modelWindow(detail: ModelDetail, windowMs: number) {
  const hit = inWindow(detail.lastAt, windowMs) && detail.attempts > 0;
  return {
    attempts: hit ? detail.attempts : 0,
    completed: hit ? detail.completed : 0,
    failed: hit ? detail.failed : 0,
    tokens: hit ? detail.tokens : { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
    durationMs: hit ? detail.durationMs : 0,
    hasData: hit,
  };
}

export { DAY_MS, WEEK_MS };
