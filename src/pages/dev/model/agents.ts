import type { ModelCatalogRow, WorkerActiveAgent, WorkerSnapshot } from './api';
import { RESOURCE_MODE } from './workerFormat';
import { workerStale } from './useWorkerSnapshot';
import { activeExecutionPhaseAssessment, attemptPhase, instancePhase } from './executorPhase';
import { canonicalQueueView, effectiveWorkerSyncError } from './queueSync';

import {
  PROVIDER_LABEL,
  scopedInstance,
  snapshotProviders,
  scopedActiveForProvider,
  type ProviderId,
} from './executorProvider';
export { PROVIDERS, PROVIDER_LABEL, isProviderId, type ProviderId } from './executorProvider';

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

function expectedExecutorFor(snapshot: WorkerSnapshot, provider: ProviderId): string | undefined {
  const instances = (snapshot.instances ?? [])
    .map((instance) => scopedInstance(snapshot, instance))
    .filter((instance) => instance.provider === provider);
  if (instances.length === 1) return instances[0].id;
  if (snapshot.activeByExecutor) {
    const matched = Object.entries(snapshot.activeByExecutor).filter(
      ([, entry]) => entry?.provider === provider && (entry.queueId || entry.devId),
    );
    if (matched.length === 1) return matched[0][0];
  }
  if (provider === 'nvidia') return 'main';
  if (provider === 'freellmapi' || provider === 'sybil') return 'freellmapi';
  return undefined;
}

/**
 * Базовое состояние агента по снимку воркера: доступен ли слот, есть ли токены/готовая модель,
 * работает ли он сейчас, сколько задач ждёт и какие проблемы видны.
 */
export function agentViews(snapshot: WorkerSnapshot, canonicalIds: number[] | null = null): AgentView[] {
  const stale = workerStale(snapshot);

  const globalProblems: string[] = [];
  if (snapshot.error) globalProblems.push(`Ошибка воркера: ${snapshot.error}`);
  const queue = canonicalQueueView(snapshot, canonicalIds);
  const held = queue.fresh && queue.state === 'held';
  const syncError = effectiveWorkerSyncError(snapshot, canonicalIds);
  if (held) globalProblems.push(queue.notice ?? 'Очередь удержана политикой запуска');
  if (queue.contradiction) globalProblems.push(queue.notice ?? 'Данные очереди расходятся');
  if (
    syncError &&
    (!held ||
      !['Очередь supervisor удержана до сверки', 'Инженерная очередь удержана до сверки миграции'].includes(syncError))
  )
    globalProblems.push('Не удалось сверить очередь с сервером');
  if (snapshot.maintenance?.status === 'maintenance') globalProblems.push('Технические работы');
  if (snapshot.maintenance?.status === 'update') globalProblems.push('Идёт обновление');
  const resourceMode = snapshot.resources?.mode;
  if (resourceMode && resourceMode !== 'normal')
    globalProblems.push(RESOURCE_MODE[resourceMode] ?? `Ресурсы: ${resourceMode}`);
  if (stale) globalProblems.push('Нет свежего снимка воркера');

  return snapshotProviders(snapshot).map((provider) => {
    const rawActive = scopedActiveForProvider(snapshot, provider);
    const phaseAssessment = rawActive
      ? activeExecutionPhaseAssessment(snapshot, rawActive, expectedExecutorFor(snapshot, provider))
      : null;
    const active = rawActive && (!phaseAssessment || phaseAssessment.identityMatches) ? rawActive : null;
    const problems = [...globalProblems];
    if (snapshot.paused) problems.push('Воркер на паузе');

    let ready = false;
    let scopedPaused = false;
    let model: string | null = active?.model ?? null;
    let tier: string | null = active?.tier ?? null;

    if (provider === 'nvidia') {
      ready = snapshot.modelReady === true;
      if (!model) model = snapshot.model ?? null;
      if (snapshot.modelReady === false)
        problems.push('Модель NVIDIA не готова (нет токенов или проверка не пройдена)');
    } else if (provider === 'freellmapi') {
      const fl = snapshot.freellmapi ?? null;
      if (!fl) {
        problems.push('Нет данных о слоте FreeLLMAPI');
      } else {
        ready = !!(fl.enabled && fl.ready && !fl.failed);
        if (!model) model = fl.model ?? null;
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

    if (provider === 'sybil') {
      const instance = (snapshot.instances ?? [])
        .map((item) => scopedInstance(snapshot, item))
        .find((item) => item.id === 'freellmapi' && item.provider === 'sybil');
      ready = Boolean(
        active || (instance && !instance.paused && (instance.status === 'idle' || instance.status === 'busy')),
      );
      scopedPaused = instance?.paused === true || instance?.status === 'paused';
      if (scopedPaused) problems.push('Исполнитель Sybil на паузе');
      if (!active && instance?.status === 'busy') problems.push('Текущая попытка Sybil не подтверждена');
      if (!active && (!instance || instance.status === 'offline')) problems.push('Нет подтверждённой готовности Sybil');
    }
    const queued = queuedFor(snapshot, provider);

    ready = ready && problems.length === 0 && (!phaseAssessment || phaseAssessment.confirmed);
    let state: AgentState;
    let statusText: string;
    if (stale) {
      state = 'unavailable';
      statusText = 'Нет связи';
    } else if (active && (!phaseAssessment || phaseAssessment.confirmed)) {
      state = 'working';
      statusText = phaseAssessment?.text ?? 'Работает';
    } else if (phaseAssessment) {
      state = 'unavailable';
      statusText = phaseAssessment.text;
    } else if (snapshot.paused || scopedPaused) {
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

/** Один инстанс исполнителя из живого снимка воркера (§5, #680) с данными для строки сводки. */
export interface InstanceView {
  id: string;
  name: string;
  role: 'primary' | 'test';
  provider: string;
  status: 'idle' | 'busy' | 'paused' | 'offline' | 'occupied' | 'reconciling' | 'restricted';
  current: { devId: number; queueId?: string } | null;
  queueLen: number;
  model: string | null;
  tier: string | null;
  /** Человекочитаемый статус для бейджа строки */
  statusText: string;
  /** Проблемы: нет связи, пауза, сбой модели и т. п. */
  problems: string[];
  /** Инстанс готов взять задачу (не занят, не на паузе, связь есть) */
  ready: boolean;
  /** Оценки модели из каталога (#683): скорость, стабильность, качество — null, если ещё нет замеров. */
  speedMsPerAttempt: number | null;
  stability: number | null;
  qualityTokensPerAttempt: number | null;
}

/**
 * Строит сводку исполнителей из списка инстансов снимка (#680).
 * Если в снимке нет реестра инстансов (старые воркеры) — возвращает прежние два слота
 * через `agentViews`, приведённые к виду инстанса.
 * `catalog` — строки каталога моделей (modelCatalog()), для оценок скорости и качества.
 */
export function instanceViews(
  snapshot: WorkerSnapshot,
  catalog: ModelCatalogRow[] = [],
  canonicalIds: number[] | null = null,
): InstanceView[] {
  const stale = workerStale(snapshot);
  const instances = snapshot.instances ?? [];
  const catalogFor = (provider: string, model: string | null) =>
    catalog.find((row) => row.provider === provider && row.id === model);

  if (instances.length === 0) {
    // Fallback на старые два слота провайдеров.
    return agentViews(snapshot, canonicalIds).map((v) => {
      const cat = catalogFor(v.provider, v.model);
      const current = snapshot.current;
      const assessed = v.active
        ? activeExecutionPhaseAssessment(snapshot, v.active, expectedExecutorFor(snapshot, v.provider))
        : null;
      const activePhase =
        stale && v.active
          ? { state: 'offline' as const, text: 'Нет свежих данных' }
          : (assessed ??
            (v.active
              ? attemptPhase(
                  current && current.devId === v.active.devId && current.queueId === v.active.queueId ? current : null,
                  stale,
                  Date.now(),
                  expectedExecutorFor(snapshot, v.provider),
                )
              : null));
      return {
        id: v.provider === 'sybil' ? 'freellmapi' : v.provider,
        name: v.label,
        role: v.provider === 'nvidia' ? 'primary' : 'test',
        provider: v.provider,
        status:
          activePhase?.state ??
          (v.state === 'paused' ? 'paused' : v.state === 'error' ? 'restricted' : v.ready ? 'idle' : 'offline'),
        current: v.active ? { devId: v.active.devId, queueId: v.active.queueId } : null,
        queueLen: v.queued,
        model: v.model,
        tier: cat?.tier ?? null,
        statusText: activePhase?.text ?? v.statusText,
        problems: v.problems,
        ready: v.ready,
        speedMsPerAttempt: cat?.speedMsPerAttempt ?? null,
        stability: cat?.stability ?? null,
        qualityTokensPerAttempt: cat?.qualityTokensPerAttempt ?? null,
      };
    });
  }

  return instances.map((raw) => {
    const inst = scopedInstance(snapshot, raw);
    const problems: string[] = [];
    if (!stale && inst.paused && !snapshot.paused) problems.push('Исполнитель на паузе');
    if (!stale && inst.provider === 'nvidia' && snapshot.modelReady === false) problems.push('Модель NVIDIA не готова');
    if (!stale && inst.provider === 'freellmapi') {
      const fl = snapshot.freellmapi;
      if (fl?.enabled === false) problems.push('Слот FreeLLMAPI выключен');
      else if (fl?.failed) problems.push('Контрольный запрос FreeLLMAPI не прошёл');
      else if (fl?.ready === false) problems.push('Модель FreeLLMAPI не готова');
      if (fl?.quota?.limit != null && fl.quota.remaining === 0 && !fl.quota.unknownRemaining)
        problems.push('Лимит квоты FreeLLMAPI исчерпан');
    }

    const rawActive = snapshot.activeByExecutor
      ? snapshot.activeByExecutor[inst.id]
      : snapshot.activeByProvider?.[inst.provider];
    const matches =
      rawActive &&
      rawActive.provider === inst.provider &&
      inst.current?.queueId &&
      rawActive.queueId === inst.current.queueId &&
      rawActive.devId === inst.current.devId;
    const phaseAssessment = rawActive ? activeExecutionPhaseAssessment(snapshot, rawActive, inst.id) : null;
    const active = matches && (!phaseAssessment || phaseAssessment.identityMatches) ? rawActive : null;
    const model = active ? active.model : null;
    const cat = catalogFor(inst.provider, model);
    const phase = instancePhase(snapshot, inst, stale, Date.now(), canonicalIds);
    const effectiveStatus = phase.state === 'idle' && problems.length ? 'restricted' : phase.state;
    const syncError = effectiveWorkerSyncError(snapshot, canonicalIds);

    return {
      id: inst.id,
      name: inst.name,
      role: inst.role,
      provider: inst.provider,
      status: effectiveStatus,
      current: inst.current,
      queueLen: inst.queueLen,
      model,
      tier: cat?.tier ?? null,
      statusText: effectiveStatus === 'restricted' ? 'Запуск ограничен' : phase.text,
      problems,
      ready:
        effectiveStatus === 'idle' &&
        problems.length === 0 &&
        !snapshot.error &&
        !syncError &&
        (!phaseAssessment || phaseAssessment.confirmed),
      speedMsPerAttempt: cat?.speedMsPerAttempt ?? null,
      stability: cat?.stability ?? null,
      qualityTokensPerAttempt: cat?.qualityTokensPerAttempt ?? null,
    };
  });
}
