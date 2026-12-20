import { workerCatalogModels, workerModelProbe, workerModelStat } from './api';
import type { WorkerModel, WorkerModelStat, WorkerSnapshot, ModelRating, ModelProbe, WorkerModelStatus } from './api';

/** Подпровайдер модели по провайдеру (такая же логика, как в строках каталога). */
export function subProviderOf(model: Pick<WorkerModel, 'subprovider'>): string | null {
  return model.subprovider ?? null;
}

/** Ключ модели в URL: каждая часть кодируется отдельно — слэш в id модели и пустой подпроваридер не ломают маршрут. */
export function modelLink(provider: string, subProvider: string | null, modelId: string): string {
  return `/dev/models/${encodeURIComponent(provider)}/${encodeURIComponent(subProvider || '_')}/${encodeURIComponent(modelId)}`;
}

/** Детальная статистика одной модели: снимок воркера + агрегированные попытки. */
export interface ModelDetail {
  id: string;
  name: string;
  owner: string;
  provider: string;
  subProvider: string | null;
  tier: string | null;
  enabled: boolean;
  status: WorkerModelStatus | null;
  reason: string | null;
  checkedAt: number | null;
  probe: ModelProbe;
  /** Мс на одну попытку. */
  speedMsPerAttempt: number | null;
  /** Доля завершённых попыток 0..1. */
  stability: number | null;
  /** Среднее число выходных токенов на попытку. */
  qualityTokensPerAttempt: number | null;
  hasStats: boolean;
  hasTokens: boolean;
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
  subProvider?: string | null,
): ModelDetail | null {
  const models = workerCatalogModels(snapshot?.models ?? []);
  const matches = models.filter(
    (mm) =>
      mm.provider === provider &&
      mm.id === modelId &&
      (subProvider === undefined || (mm.subprovider ?? null) === subProvider),
  );
  const m = matches.length === 1 ? matches[0] : null;
  if (!m) return null;

  const stat = workerModelStat(models, stats, m);
  const attempts = stat?.attempts ?? 0;
  const completed = stat?.completed ?? 0;
  const failed = stat?.failed ?? 0;
  const durationMs = stat?.durationMs ?? 0;
  const tokens = stat?.tokens ?? {};
  const output = tokens.output ?? 0;

  return {
    id: m.id,
    name: m.name,
    owner: m.owner ?? m.provider,
    provider: m.provider,
    subProvider: subProviderOf(m),
    tier: m.tier ?? null,
    enabled: m.enabled,
    status: m.status ?? null,
    reason: m.reason ?? null,
    checkedAt: m.checkedAt ?? null,
    probe: workerModelProbe(m),
    speedMsPerAttempt: attempts > 0 && durationMs > 0 ? durationMs / attempts : null,
    stability: attempts > 0 ? completed / attempts : null,
    qualityTokensPerAttempt: attempts > 0 && output > 0 ? output / attempts : null,
    hasStats: stat != null,
    hasTokens: stat?.tokens != null,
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
