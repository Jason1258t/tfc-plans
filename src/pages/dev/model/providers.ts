import type { WorkerModel, WorkerModelStat, WorkerSnapshot } from './api';
import { agentViews, type ProviderId } from './agents';
import { modelLink, subProviderOf } from './models';

/** Окно в миллисекундах: сутки. */
const DAY_MS = 24 * 60 * 60 * 1000;
/** Окно в миллисекундах: неделя. */
const WEEK_MS = 7 * DAY_MS;

/** Состояние провайдера для списка провайдеров. */
export interface ProviderSummary {
  /** Идентификатор провайдера (nvidia, freellmapi и т. п.) */
  provider: ProviderId;
  /** Человекочитаемое имя провайдера. */
  label: string;
  /** Готов ли провайдер к работе. */
  ready: boolean;
  /** Человекочитаемое состояние для бейджа. */
  statusText: string;
  /** Причины недоступности (пусто, если готов). */
  problems: string[];
  /** Число моделей провайдера в снимке. */
  modelsCount: number;
  /** Попыток за сутки по моделям провайдера. */
  attemptsDay: number;
  /** Попыток за неделю по моделям провайдеру. */
  attemptsWeek: number;
}

/** Сводка по всем интегрированным провайдерам для списка /dev/providers. */
export function providerSummaries(snapshot: WorkerSnapshot | null): ProviderSummary[] {
  const views = snapshot ? agentViews(snapshot) : [];
  const stats = snapshot?.stats ?? [];
  const models = snapshot?.models ?? [];
  const now = Date.now();

  const statsByModel = new Map<string, WorkerModelStat>();
  for (const s of stats) statsByModel.set(s.model, s);

  const attemptsInWindow = (modelId: string, windowMs: number): number => {
    const s = statsByModel.get(modelId);
    if (!s || s.lastAt == null || now - s.lastAt > windowMs) return 0;
    return s.attempts;
  };

  return views.map((view) => {
    const providerModels = models.filter((m) => m.provider === view.provider);
    const attemptsDay = providerModels.reduce((sum, m) => sum + attemptsInWindow(m.id, DAY_MS), 0);
    const attemptsWeek = providerModels.reduce((sum, m) => sum + attemptsInWindow(m.id, WEEK_MS), 0);
    return {
      provider: view.provider,
      label: view.label,
      ready: view.ready,
      statusText: view.statusText,
      problems: view.problems,
      modelsCount: providerModels.length,
      attemptsDay,
      attemptsWeek,
    };
  });
}

/** Детальное состояние провайдера для его страницы. */
export interface ProviderDetail {
  provider: ProviderId;
  label: string;
  ready: boolean;
  statusText: string;
  problems: string[];
  /** Модель провайдера (из активного слота или снимка). */
  model: string | null;
  tier: string | null;
  /** Момент последней проверки каталога. */
  checkedAt: number | null;
  /** Число моделей в каталоге провайдера. */
  modelsCount: number;
  /** Модели провайдера с доступностью. */
  models: ProviderModelRow[];
  /** Агрегированная статистика по провайдеру за окна. */
  usage: ProviderUsage;
  /** Задачи провайдера за окна. */
  tasks: ProviderTaskInfo;
}

/** Одна модель провайдера для таблицы на странице провайдера. */
export interface ProviderModelRow {
  id: string;
  name: string;
  /** Подпровайдер / шлюз (для FreeLLMAPI — шлюз) */
  subProvider: string | null;
  tier: string | null;
  enabled: boolean;
  status: string | null;
  reason: string | null;
  checkedAt: number | null;
  speedMsPerAttempt: number | null;
  stability: number | null;
  qualityTokensPerAttempt: number | null;
  attempts: number;
  completed: number;
  failed: number;
  lastAt: number | null;
  /** Ссылка на страницу модели. */
  link: string;
}

/** Агрегированное использование провайдера. */
export interface ProviderUsage {
  attemptsDay: number;
  attemptsWeek: number;
  completedDay: number;
  completedWeek: number;
  failedDay: number;
  failedWeek: number;
  tokensDay: { input: number; output: number; reasoning: number; cacheRead: number; cacheWrite: number };
  tokensWeek: { input: number; output: number; reasoning: number; cacheRead: number; cacheWrite: number };
  durationMsDay: number;
  durationMsWeek: number;
  /** Средняя скорость: токены в секунду (выходные токены / время, с). */
  tokensPerSecondDay: number | null;
  tokensPerSecondWeek: number | null;
}

/** Информация о задачах провайдера. */
export interface ProviderTaskInfo {
  tasksDay: number;
  tasksWeek: number;
  activeTask: { devId: number; title: string | null; startedAt: number | null } | null;
  queued: number;
}

/** Детальная информация о провайдере для его страницы. */
export function providerDetail(
  snapshot: WorkerSnapshot | null,
  provider: ProviderId = 'nvidia',
): ProviderDetail | null {
  const views = snapshot ? agentViews(snapshot) : [];
  const view = views.find((v) => v.provider === provider);
  if (!view) return null;

  const stats = snapshot?.stats ?? [];
  const models = snapshot?.models ?? [];
  const now = Date.now();

  const statsByModel = new Map<string, WorkerModelStat>();
  for (const s of stats) statsByModel.set(s.model, s);

  const providerModels = models.filter((m) => m.provider === provider);

  const modelRows: ProviderModelRow[] = providerModels.map((m) => {
    const stat = statsByModel.get(m.id);
    const speedMs = stat && stat.attempts > 0 && stat.durationMs != null ? stat.durationMs / stat.attempts : null;
    const tokensOut = stat?.tokens?.output ?? null;
    return {
      id: m.id,
      name: m.name,
      subProvider: subProviderOf(m.provider),
      tier: m.tier ?? null,
      enabled: m.enabled,
      status: m.status ?? null,
      reason: m.reason ?? null,
      checkedAt: m.checkedAt ?? null,
      speedMsPerAttempt: speedMs,
      stability: stat && stat.attempts > 0 ? stat.completed / stat.attempts : null,
      qualityTokensPerAttempt: stat && stat.attempts > 0 && tokensOut != null ? tokensOut / stat.attempts : null,
      attempts: stat?.attempts ?? 0,
      completed: stat?.completed ?? 0,
      failed: stat?.failed ?? 0,
      lastAt: stat?.lastAt ?? null,
      link: modelLink(m.provider, subProviderOf(m.provider), m.id),
    };
  });

  const usage = aggregateUsage(providerModels, statsByModel, now);
  const taskInfo = aggregateTasks(view);

  return {
    provider: view.provider,
    label: view.label,
    ready: view.ready,
    statusText: view.statusText,
    problems: view.problems,
    model: view.model,
    tier: view.tier,
    checkedAt: snapshot?.models?.find((m) => m.provider === provider)?.checkedAt ?? null,
    modelsCount: providerModels.length,
    models: modelRows,
    usage,
    tasks: taskInfo,
  };
}

/** Агрегирует использование по моделям провайдера за сутки и неделю. */
function aggregateUsage(
  providerModels: WorkerModel[],
  statsByModel: Map<string, WorkerModelStat>,
  now: number,
): ProviderUsage {
  const sum = (windowMs: number) => {
    let attempts = 0;
    let completed = 0;
    let failed = 0;
    let tokensIn = 0;
    let tokensOut = 0;
    let tokensReasoning = 0;
    let cacheRead = 0;
    let cacheWrite = 0;
    let durationMs = 0;
    for (const m of providerModels) {
      const s = statsByModel.get(m.id);
      if (!s || s.lastAt == null || now - s.lastAt > windowMs) continue;
      attempts += s.attempts;
      completed += s.completed;
      failed += s.failed;
      durationMs += s.durationMs;
      const t = s.tokens;
      tokensIn += t?.input ?? 0;
      tokensOut += t?.output ?? 0;
      tokensReasoning += t?.reasoning ?? 0;
      cacheRead += t?.cacheRead ?? 0;
      cacheWrite += t?.cacheWrite ?? 0;
    }
    return {
      attempts,
      completed,
      failed,
      tokens: { input: tokensIn, output: tokensOut, reasoning: tokensReasoning, cacheRead, cacheWrite },
      durationMs,
    };
  };

  const day = sum(DAY_MS);
  const week = sum(WEEK_MS);

  const tokensPerSecond = (duration: number, tokensOut: number) =>
    duration > 0 && tokensOut > 0 ? tokensOut / (duration / 1000) : null;

  return {
    attemptsDay: day.attempts,
    attemptsWeek: week.attempts,
    completedDay: day.completed,
    completedWeek: week.completed,
    failedDay: day.failed,
    failedWeek: week.failed,
    tokensDay: day.tokens,
    tokensWeek: week.tokens,
    durationMsDay: day.durationMs,
    durationMsWeek: week.durationMs,
    tokensPerSecondDay: tokensPerSecond(day.durationMs, day.tokens.output),
    tokensPerSecondWeek: tokensPerSecond(week.durationMs, week.tokens.output),
  };
}

/** Агрегирует задачи провайдера за окна. */
function aggregateTasks(view: {
  provider: ProviderId;
  queued: number;
  active: { devId: number; startedAt: number | null } | null;
}): ProviderTaskInfo {
  return {
    tasksDay: 0,
    tasksWeek: 0,
    activeTask: view.active
      ? {
          devId: view.active.devId,
          title: null,
          startedAt: view.active.startedAt,
        }
      : null,
    queued: view.queued,
  };
}

/** Форматирует скорость в токенах в секунду. */
export function fmtTokensPerSecond(v: number | null): string {
  if (v == null || !Number.isFinite(v) || v <= 0) return '—';
  return `${v.toFixed(1)} токен/с`;
}

/** Форматирует процент стабильности. */
export function fmtStabilityPct(v: number | null): string {
  if (v === null) return '—';
  return `${Math.round(v * 100)} %`;
}
