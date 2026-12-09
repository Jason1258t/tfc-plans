import type { WorkerActiveAgent, WorkerSnapshot } from './api';
import { RESOURCE_MODE } from './workerFormat';
import { workerStale } from './useWorkerSnapshot';

/** Параллельные слоты воркера: основной NVIDIA и второй слот FreeLLMAPI. */
export const PROVIDERS = ['nvidia', 'freellmapi'] as const;
export type ProviderId = (typeof PROVIDERS)[number];

export const PROVIDER_LABEL: Record<ProviderId, string> = {
  nvidia: 'NVIDIA',
  freellmapi: 'FreeLLMAPI',
};

export const isProviderId = (v: string | undefined): v is ProviderId => v === 'nvidia' || v === 'freellmapi';

export type AgentState = 'working' | 'ready' | 'paused' | 'error' | 'unavailable';

export interface AgentView {
  provider: ProviderId;
  label: string;
  /** Слот готов к работе (модель/квота проверены, паузы и сбоев нет) */
  ready: boolean;
  state: AgentState;
  /** Строка базового статуса для бейджа */
  statusText: string;
  /** Активная задача слота, если слот занят */
  active: WorkerActiveAgent | null;
  /** Модель: из активного слота, иначе из снимка/каталога моделей */
  model: string | null;
  tier: string | null;
  /** Сколько ждущих задач относится к провайдеру (или всего, если провайдер не указан) */
  queued: number;
  /** Проблемы: ошибка воркера, пауза, нерабочий слот, исчерпанная квота и т. п. */
  problems: string[];
}

/** Сколько ждущих задач показывать агенту: по провайдеру, если он указан в снимке, иначе общее число. */
export function queuedFor(snapshot: WorkerSnapshot, provider: ProviderId): number {
  const waiting = snapshot.waiting ?? [];
  const withProvider = waiting.filter((w) => w.provider);
  if (!withProvider.length) return waiting.length;
  return waiting.filter((w) => w.provider === provider).length;
}

/** Момент окончания паузы слота FreeLLMAPI, если она действует сейчас. */
const cooldownLeft = (until: number | null | undefined): number | null => (until && until > Date.now() ? until : null);

/**
 * Базовое состояние агента по снимку воркера: доступен ли слот, есть ли токены/готовая модель,
 * работает ли он сейчас, сколько задач ждёт и какие проблемы видны.
 */
export function agentViews(snapshot: WorkerSnapshot): AgentView[] {
  const stale = workerStale(snapshot);
  const byProvider = snapshot.activeByProvider ?? {};

  const globalProblems: string[] = [];
  if (snapshot.error) globalProblems.push(`Ошибка воркера: ${snapshot.error}`);
  if (snapshot.syncError) globalProblems.push('Не удалось сверить очередь с сервером');
  if (snapshot.maintenance?.status === 'maintenance') globalProblems.push('Технические работы');
  if (snapshot.maintenance?.status === 'update') globalProblems.push('Идёт обновление');
  const resourceMode = snapshot.resources?.mode;
  if (resourceMode && resourceMode !== 'normal')
    globalProblems.push(RESOURCE_MODE[resourceMode] ?? `Ресурсы: ${resourceMode}`);
  if (stale) globalProblems.push('Нет свежего снимка воркера');

  const models = snapshot.models ?? [];
  const modelFor = (provider: ProviderId): string | null =>
    models.find((m) => m.provider === provider && m.enabled)?.name ??
    models.find((m) => m.provider === provider)?.name ??
    null;

  return PROVIDERS.map((provider) => {
    const active = byProvider[provider] ?? null;
    const problems = [...globalProblems];
    if (snapshot.paused) problems.push('Воркер на паузе');

    let ready = false;
    let model: string | null = active?.model ?? null;
    let tier: string | null = active?.tier ?? null;

    if (provider === 'nvidia') {
      ready = snapshot.modelReady === true;
      if (!model) model = snapshot.model ?? modelFor('nvidia');
      if (snapshot.modelReady === false)
        problems.push('Модель NVIDIA не готова (нет токенов или проверка не пройдена)');
    } else {
      const fl = snapshot.freellmapi ?? null;
      if (!fl) {
        problems.push('Нет данных о слоте FreeLLMAPI');
      } else {
        ready = !!(fl.enabled && fl.ready && !fl.failed);
        if (!model) model = fl.model ?? modelFor('freellmapi');
        if (!tier) tier = fl.tier ?? null;
        if (!fl.enabled) problems.push('Слот FreeLLMAPI выключен в конфигурации воркера');
        else if (fl.failed) problems.push(fl.error || 'Слот FreeLLMAPI нерабочий (контрольный запрос не прошёл)');
        else if (!fl.ready) problems.push('Слот FreeLLMAPI ещё не готов');
        const cooldown = cooldownLeft(fl.cooldownUntil);
        if (cooldown)
          problems.push(
            `Пауза после сбоя до ${new Date(cooldown).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`,
          );
        const quota = fl.quota;
        if (quota && quota.limit != null && quota.remaining === 0 && !quota.unknownRemaining)
          problems.push('Лимит квоты FreeLLMAPI исчерпан');
      }
    }

    const queued = queuedFor(snapshot, provider);

    let state: AgentState;
    let statusText: string;
    if (active) {
      state = 'working';
      statusText = 'Работает';
    } else if (snapshot.paused) {
      state = 'paused';
      statusText = 'Пауза';
    } else if (problems.length) {
      state = 'error';
      statusText = 'Есть проблемы';
    } else if (ready) {
      state = 'ready';
      statusText = 'Готов к работе';
    } else {
      state = 'unavailable';
      statusText = 'Недоступен';
    }

    return {
      provider,
      label: PROVIDER_LABEL[provider],
      ready,
      state,
      statusText,
      active,
      model,
      tier,
      queued,
      problems,
    };
  });
}
