import type { ExecutionPhase, WorkerActiveAgent, WorkerCurrent, WorkerInstance, WorkerSnapshot } from './api';
import { effectiveWorkerSyncError } from './queueSync';
import { executorScope } from './executorScope';

export const EXECUTION_PHASE_TTL_MS = 30_000;

const PHASES: readonly ExecutionPhase[] = [
  'awaiting-dispatch',
  'dispatched',
  'physically-running',
  'drained-held',
  'held',
  'reconciling',
  'released',
  'unknown',
];

const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

export interface ExecutionPhaseAssessment {
  schemaValid: boolean;
  fresh: boolean;
  identityMatches: boolean;
  phase: ExecutionPhase | null;
  confirmed: boolean;
  state: 'busy' | 'occupied' | 'reconciling';
  text: string;
}

export interface ExecutionPhaseFacts {
  queueId?: unknown;
  devId?: unknown;
  generation?: unknown;
  attempt?: unknown;
  executorId?: unknown;
  expectedExecutorId?: string | null;
  now?: number;
}

/** Validate the display-only phase and bind it to one exact scoped attempt. */
export function assessExecutionPhase(raw: unknown, facts: ExecutionPhaseFacts): ExecutionPhaseAssessment {
  const now = facts.now ?? Date.now();
  const invalid = (
    text: string,
    patch: Partial<Pick<ExecutionPhaseAssessment, 'schemaValid' | 'fresh' | 'identityMatches' | 'phase'>> = {},
  ): ExecutionPhaseAssessment => ({
    schemaValid: false,
    fresh: false,
    identityMatches: false,
    phase: null,
    confirmed: false,
    state: 'occupied',
    text,
    ...patch,
  });
  const data = record(raw);
  if (!data || data.schema !== 1) return invalid('Этап работы не подтверждён');
  const { queueId, devId, generation, attempt, executorId, phase, observedAt } = data;
  if (
    !PHASES.includes(phase as ExecutionPhase) ||
    !nonEmpty(queueId) ||
    !positive(devId) ||
    !positive(generation) ||
    !positive(attempt) ||
    !nonEmpty(executorId)
  )
    return invalid('Этап работы не подтверждён', { schemaValid: true });
  const parsedPhase = phase as ExecutionPhase;
  const identityMatches =
    queueId === facts.queueId &&
    devId === facts.devId &&
    generation === facts.generation &&
    attempt === facts.attempt &&
    executorId === facts.executorId &&
    (facts.expectedExecutorId === undefined ||
      facts.expectedExecutorId === null ||
      executorId === facts.expectedExecutorId);
  const fresh =
    positive(observedAt) && positive(now) && observedAt <= now && now - observedAt <= EXECUTION_PHASE_TTL_MS;
  const base = { schemaValid: true, fresh, identityMatches, phase: parsedPhase, confirmed: false };

  if (parsedPhase === 'unknown') return { ...base, fresh: false, state: 'occupied', text: 'Этап работы неизвестен' };
  if (!identityMatches)
    return { ...base, fresh: false, state: 'occupied', text: 'Этап относится к другой попытке или исполнителю' };
  if (!fresh) return { ...base, state: 'occupied', text: 'Данные этапа устарели или некорректны' };
  switch (parsedPhase) {
    case 'physically-running':
      return {
        ...base,
        confirmed: true,
        state: 'busy',
        text: 'Работа подтверждена этапом исполнения',
      };
    case 'awaiting-dispatch':
      return { ...base, state: 'occupied', text: 'Ожидает передачи исполнителю' };
    case 'dispatched':
      return { ...base, state: 'occupied', text: 'Запуск передан · работа не подтверждена' };
    case 'held':
      return { ...base, state: 'occupied', text: 'Удержано до сверки · работа не подтверждена' };
    case 'drained-held':
      return { ...base, state: 'occupied', text: 'Исполнение остановлено · удержано до сверки' };
    case 'reconciling':
      return { ...base, state: 'reconciling', text: 'Сверка состояния · слот занят' };
    case 'released':
      return { ...base, state: 'reconciling', text: 'Освобождение ожидает сверки' };
    default:
      return { ...base, state: 'occupied', text: 'Этап работы не подтверждён' };
  }
}

export function hasExplicitExecutionPhase(entry: { executionPhase?: unknown } | null | undefined) {
  return !!entry && Object.hasOwn(entry, 'executionPhase') && entry.executionPhase !== undefined;
}

/** An occupied queue reservation is not evidence that a model is currently generating. */
export function attemptPhase(
  current: WorkerCurrent | null | undefined,
  stale: boolean,
  now = Date.now(),
  expectedExecutorId?: string,
) {
  if (stale) return { state: 'offline' as const, text: 'Нет свежих данных' };
  if (hasExplicitExecutionPhase(current)) {
    const assessment = assessExecutionPhase(current?.executionPhase, {
      queueId: current?.queueId,
      devId: current?.devId,
      generation: current?.queueGeneration,
      attempt: current?.attempt?.number,
      executorId: current?.executorId,
      expectedExecutorId,
      now,
    });
    return { state: assessment.state, text: assessment.text };
  }
  const progress = current?.progress;
  if (current?.systemdObservation?.kind === 'terminal')
    return { state: 'reconciling' as const, text: 'Unit остановлен · ожидает итоговой сверки' };
  if (progress?.state === 'done' || progress?.state === 'error')
    return { state: 'reconciling' as const, text: 'Runner завершил работу · итог не подтверждён' };
  if (current?.systemdObservation?.kind) return { state: 'occupied' as const, text: 'Сверка состояния · слот занят' };
  if (
    progress?.state === 'running' &&
    typeof progress.updatedAt === 'number' &&
    progress.updatedAt > 0 &&
    progress.updatedAt <= now &&
    progress.updatedAt >= (current?.attempt?.startedAt ?? current?.startedAt ?? 0) &&
    now - progress.updatedAt <= 90_000
  )
    return { state: 'busy' as const, text: 'Работа подтверждена прогрессом' };
  return { state: 'occupied' as const, text: 'Задача закреплена · этап не подтверждён' };
}

function matchingCurrentForActive(snapshot: WorkerSnapshot, active: WorkerActiveAgent): WorkerCurrent | null {
  const candidates = [snapshot.current, ...Object.values(snapshot.currentByExecutor ?? {})];
  const matches = candidates.filter(
    (entry): entry is WorkerCurrent => !!entry && entry.queueId === active.queueId && entry.devId === active.devId,
  );
  return matches.length === 1 ? matches[0] : null;
}

/** Modern phase validation for a provider/executor active slot; null keeps legacy snapshots. */
export function activeExecutionPhaseAssessment(
  snapshot: WorkerSnapshot,
  active: WorkerActiveAgent | null | undefined,
  expectedExecutorId?: string,
  now = Date.now(),
): ExecutionPhaseAssessment | null {
  if (!active || !hasExplicitExecutionPhase(active)) return null;
  const current = matchingCurrentForActive(snapshot, active);
  return assessExecutionPhase(active.executionPhase, {
    queueId: active.queueId,
    devId: active.devId,
    generation: current?.queueGeneration,
    attempt: active.attempt?.number,
    executorId: current?.executorId,
    expectedExecutorId,
    now,
  });
}

export function instancePhase(snapshot: WorkerSnapshot, instance: WorkerInstance, stale: boolean, now = Date.now()) {
  if (stale) return { state: 'offline' as const, text: 'Нет свежих данных' };
  const current = executorScope(snapshot, instance).current;
  if (instance.status === 'busy' || instance.current || current) {
    const matched =
      current &&
      instance.current?.queueId &&
      current.queueId === instance.current.queueId &&
      current.devId === instance.current.devId
        ? current
        : null;
    return attemptPhase(matched, false, now, instance.id);
  }
  if (instance.status === 'offline') return { state: 'offline' as const, text: 'Нет связи' };
  if (instance.status === 'paused' || snapshot.paused || instance.paused)
    return { state: 'paused' as const, text: 'Пауза' };
  if (snapshot.error || effectiveWorkerSyncError(snapshot, null, now))
    return { state: 'restricted' as const, text: 'Запуск ограничен' };
  return { state: 'idle' as const, text: 'Готов к работе' };
}
