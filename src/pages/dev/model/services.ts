import type { DevTask, WorkerActiveAgent, WorkerSnapshot } from './api';
import { fmtDuration, fmtSince } from './workerFormat';
import { workerStale } from './useWorkerSnapshot';
import { PROVIDER_LABEL } from './agents';

/** Состояние службы/агента по подтверждённому снимку воркера. Устаревшие статусы не живы. */
export type ServiceState = 'working' | 'waiting' | 'degraded' | 'off' | 'unknown';

/** Привязанный агент к службе. Агент из конфига/шаблона ≠ запущенному — источник хранится отдельно. */
export interface ServiceAgent {
  agentId: string;
  name: string;
  /** 'running' — подтверждён живым снимком, 'config' — из конфигурации/шаблона, 'template' — шаблон. */
  source: 'running' | 'config' | 'template';
  /** Последний запуск этого агента (если известен). */
  lastRun?: { startedAt: number | null; devId?: number; outcome?: string } | null;
}

/** Одна строка реестра служб и агентов cabinets «Службы и агенты». */
export interface ServiceView {
  serviceId: string;
  /** 'service' — долгоживущая служба/исполнитель, 'agent' — агент слота воркера. */
  kind: 'service' | 'agent';
  name: string;
  /** Роль / источник компонента. */
  role: string;
  state: ServiceState;
  stateText: string;
  /** Момент последнего подтверждения состояния (публикация снимка). */
  observedAt: number;
  /** Uptime службы, если известен. Снимок сайта не публикует uptime процесса — null. */
  uptimeMs: number | null;
  /** Привязанные агенты отдельно от самой службы. Может быть пустым (служба без агента). */
  agents: ServiceAgent[];
  /** Последний запуск службы и его результат. */
  lastRun: {
    startedAt: number | null;
    devId?: number;
    outcome?: string;
    title?: string;
  } | null;
  problems: string[];
  /** Готова взять работу (не занята, не на паузе, связь есть). */
  ready: boolean;
}

const STATE_LABEL: Record<ServiceState, string> = {
  working: 'Работает',
  waiting: 'Ожидает',
  degraded: 'Деградировал',
  off: 'Выключен',
  unknown: 'Неизвестно',
};

function stateOf(instanceStatus: string | null | undefined, stale: boolean): ServiceState {
  if (stale) return 'unknown';
  switch (instanceStatus) {
    case 'busy':
      return 'working';
    case 'idle':
      return 'waiting';
    case 'paused':
      return 'off';
    case 'offline':
      return 'unknown';
    default:
      return 'unknown';
  }
}

/** Последняя попытка службы из истории снимка по devId. */
function lastAttemptOf(
  snapshot: WorkerSnapshot | null,
  devId: number,
): { startedAt: number | null; finishedAt: number | null; outcome: string } | undefined {
  const history = snapshot?.history ?? [];
  let best: { startedAt: number | null; finishedAt: number | null; outcome: string } | undefined;
  for (const entry of history) {
    if (entry.devId !== devId) continue;
    const time = entry.startedAt ?? entry.finishedAt ?? 0;
    if (!best || time > (best.startedAt ?? best.finishedAt ?? 0)) {
      best = { startedAt: entry.startedAt, finishedAt: entry.finishedAt, outcome: entry.outcome };
    }
  }
  return best;
}

/** Название активной задачи по devId. */
function taskTitle(tasks: DevTask[] | null, devId: number): string | undefined {
  return tasks?.find((task) => task.id === devId)?.title;
}

/** Агент слота FreeLLMAPI из снимка, если слот объявлен. */
function freellmapiAgent(snapshot: WorkerSnapshot): ServiceAgent | null {
  const fl = snapshot.freellmapi;
  if (!fl) return null;
  const agent: ServiceAgent = {
    agentId: 'freellmapi',
    name: PROVIDER_LABEL.freellmapi,
    source: 'running',
    lastRun: fl.model ? { startedAt: fl.checkedAt ?? null, devId: undefined, outcome: undefined } : null,
  };
  return agent;
}

/** Состояние агента-слота из activeByProvider / freellmapi. */
function slotState(provider: string, snapshot: WorkerSnapshot, active: WorkerActiveAgent | null): ServiceState {
  if (workerStale(snapshot)) return 'unknown';
  if (active) return 'working';
  if (provider === 'freellmapi') {
    const fl = snapshot.freellmapi;
    if (!fl) return 'unknown';
    if (!fl.enabled) return 'off';
    if (fl.failed) return 'off';
    if (!fl.ready) return 'waiting';
    return 'waiting';
  }
  if (provider === 'nvidia') {
    if (snapshot.modelReady === false) return 'off';
    if (snapshot.modelReady === null) return 'waiting';
    return 'waiting';
  }
  return 'unknown';
}

function slotProblems(provider: string, snapshot: WorkerSnapshot): string[] {
  const problems: string[] = [];
  if (workerStale(snapshot)) problems.push('Нет свежего снимка воркера');
  if (snapshot.paused) problems.push('Воркер на паузе');
  if (snapshot.error) problems.push(`Ошибка воркера: ${snapshot.error}`);
  if (provider === 'freellmapi') {
    const fl = snapshot.freellmapi;
    if (!fl) problems.push('Нет данных о слоте FreeLLMAPI');
    else {
      if (!fl.enabled) problems.push('Слот FreeLLMAPI выключен в конфигурации воркера');
      else if (fl.failed) problems.push(fl.error || 'Слот FreeLLMAPI нерабочий');
      else if (!fl.ready) problems.push('Слот FreeLLMAPI ещё не готов');
      const cooldown = fl.cooldownUntil && fl.cooldownUntil > Date.now();
      if (cooldown) problems.push('Пауза после сбоя');
    }
  } else if (provider === 'nvidia') {
    if (snapshot.modelReady === false) problems.push('Модель NVIDIA не готова (нет токенов или проверка не пройдена)');
  }
  return problems;
}

/** Построить представления всех подтверждённых служб и агентов из снимка воркера. */
export function buildServiceViews(snapshot: WorkerSnapshot | null, tasks: DevTask[] | null): ServiceView[] {
  if (!snapshot) return [];
  const stale = workerStale(snapshot);
  const views: ServiceView[] = [];
  const seenAgents = new Set<string>();

  // 1. Инстансы исполнителя из реестра воркера (§5, #680) — долгоживущие службы.
  const instances = snapshot.instances ?? [];
  for (const inst of instances) {
    const state = stateOf(inst.status, stale);
    const last = lastAttemptOf(snapshot, inst.current?.devId ?? 0);
    const currentDev = inst.current?.devId;
    const lastRun = currentDev
      ? {
          startedAt: last ? last.startedAt : null,
          devId: currentDev,
          outcome: last ? last.outcome : undefined,
          title: taskTitle(tasks, currentDev),
        }
      : last
        ? {
            startedAt: last.startedAt,
            devId: undefined,
            outcome: last.outcome,
            title: undefined,
          }
        : null;
    const role = `${inst.role === 'primary' ? 'Основной' : 'Тестовый'} исполнитель · ${inst.provider}`;
    const problems: string[] = [];
    if (stale) problems.push('Нет свежего снимка воркера');
    if (snapshot.paused) problems.push('Воркер на паузе');
    if (snapshot.error) problems.push(`Ошибка воркера: ${snapshot.error}`);
    views.push({
      serviceId: inst.id,
      kind: 'service',
      name: inst.name,
      role,
      state,
      stateText: STATE_LABEL[state],
      observedAt: snapshot.publishedAt,
      uptimeMs: null,
      agents: [],
      lastRun,
      problems,
      ready: state === 'waiting' && problems.length === 0 && !stale,
    });
    // Агент этого инстанса — активный слот провайдера, если совпадает текущая задача.
    const candidates = snapshot.activeByExecutor
      ? [snapshot.activeByExecutor[inst.id]]
      : Object.values(snapshot.activeByProvider ?? {});
    const slot = candidates.find(
      (a) =>
        a &&
        a.provider === inst.provider &&
        a.devId === currentDev &&
        a.queueId &&
        inst.current?.queueId &&
        a.queueId === inst.current.queueId,
    );
    const identity = snapshot.activeByExecutor ? inst.id : slot?.provider;
    if (slot && identity && !seenAgents.has(identity)) {
      seenAgents.add(identity);
      views.push({
        serviceId: `agent:${identity}`,
        kind: 'agent',
        name: PROVIDER_LABEL[slot.provider as keyof typeof PROVIDER_LABEL] ?? slot.provider,
        role: `Агент слота воркера · ${slot.provider}`,
        state: slotState(slot.provider, snapshot, slot),
        stateText: STATE_LABEL[slotState(slot.provider, snapshot, slot)],
        observedAt: snapshot.publishedAt,
        uptimeMs: null,
        agents: [
          {
            agentId: identity,
            name: PROVIDER_LABEL[slot.provider as keyof typeof PROVIDER_LABEL] ?? slot.provider,
            source: 'running',
            lastRun:
              slot.startedAt != null ? { startedAt: slot.startedAt, devId: slot.devId, outcome: undefined } : null,
          },
        ],
        lastRun:
          slot.startedAt != null
            ? { startedAt: slot.startedAt, devId: slot.devId, title: taskTitle(tasks, slot.devId) }
            : null,
        problems: slotProblems(slot.provider, snapshot),
        ready:
          slotState(slot.provider, snapshot, slot) === 'waiting' && slotProblems(slot.provider, snapshot).length === 0,
      });
    }
  }

  if (snapshot.activeByExecutor) return views;

  // 2. Агенты-слоты без соответствующей службы (агент без службы).
  const providers: Array<{ provider: string; active: WorkerActiveAgent | null }> = [
    { provider: 'nvidia', active: snapshot.activeByProvider?.nvidia ?? null },
    { provider: 'freellmapi', active: snapshot.activeByProvider?.freellmapi ?? null },
  ];
  for (const { provider, active } of providers) {
    if (seenAgents.has(provider)) continue;
    const hasInstance = instances.some((inst) => inst.provider === provider);
    if (hasInstance) continue; // уже представлен через инстанс
    views.push({
      serviceId: `agent:${provider}`,
      kind: 'agent',
      name: PROVIDER_LABEL[provider as keyof typeof PROVIDER_LABEL] ?? provider,
      role: `Агент слота воркера · ${provider}`,
      state: slotState(provider, snapshot, active),
      stateText: STATE_LABEL[slotState(provider, snapshot, snapshot.activeByProvider?.[provider] ?? null)],
      observedAt: snapshot.publishedAt,
      uptimeMs: null,
      agents: [
        {
          agentId: provider,
          name: PROVIDER_LABEL[provider as keyof typeof PROVIDER_LABEL] ?? provider,
          source: 'running',
          lastRun:
            active?.startedAt != null ? { startedAt: active.startedAt, devId: active.devId, outcome: undefined } : null,
        },
      ],
      lastRun:
        active?.startedAt != null
          ? { startedAt: active.startedAt, devId: active.devId, title: taskTitle(tasks, active.devId) }
          : null,
      problems: slotProblems(provider, snapshot),
      ready: slotState(provider, snapshot, active) === 'waiting' && slotProblems(provider, snapshot).length === 0,
    });
  }

  // 3. Агент FreeLLMAPI как отдельная строка, если слот объявлен, но не представлен выше.
  const fl = snapshot.freellmapi;
  if (fl && !seenAgents.has('freellmapi') && !instances.some((i) => i.provider === 'freellmapi')) {
    views.push({
      serviceId: 'agent:freellmapi',
      kind: 'agent',
      name: PROVIDER_LABEL.freellmapi,
      role: 'Агент слота воркера · freellmapi',
      state: slotState('freellmapi', snapshot, snapshot.activeByProvider?.freellmapi ?? null),
      stateText: STATE_LABEL[slotState('freellmapi', snapshot, snapshot.activeByProvider?.freellmapi ?? null)],
      observedAt: snapshot.publishedAt,
      uptimeMs: null,
      agents: [
        freellmapiAgent(snapshot) ?? {
          agentId: 'freellmapi',
          name: PROVIDER_LABEL.freellmapi,
          source: 'config',
          lastRun: null,
        },
      ],
      lastRun: fl.model ? { startedAt: fl.checkedAt ?? null, devId: undefined, outcome: undefined } : null,
      problems: slotProblems('freellmapi', snapshot),
      ready: slotState('freellmapi', snapshot, snapshot.activeByProvider?.freellmapi ?? null) === 'waiting',
    });
  }

  return views;
}

/** Короткий текст состояния службы для бейджа. */
export function serviceStateText(state: ServiceState): string {
  return STATE_LABEL[state];
}

/** uptime в человекоподобном виде, или null. */
export function serviceUptime(uptimeMs: number | null): string | null {
  return uptimeMs == null ? null : fmtDuration(uptimeMs);
}

/** Наблюдаемое состояние: «обновлено X назад» или «снимок устарел». */
export function serviceFreshness(snapshot: WorkerSnapshot | null): string {
  if (!snapshot) return 'Состояние не опубликовано';
  if (workerStale(snapshot)) return `Нет свежего снимка · ${fmtSince(snapshot.publishedAt)}`;
  return `Состояние обновлено ${fmtSince(snapshot.publishedAt)}`;
}
