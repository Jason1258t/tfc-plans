export const SPEED_PROBE_SLOTS = [
  { id: 'main', provider: 'nvidia', label: 'Основной · NVIDIA' },
  { id: 'freellmapi', provider: 'freellmapi', label: 'Дополнительный · FreeLLMAPI' },
] as const;

export type SpeedProbeExecutor = (typeof SPEED_PROBE_SLOTS)[number]['id'];

export interface WorkerSpeedProbeSample {
  schemaVersion: 1;
  kind: 'speed-probe';
  executorId: SpeedProbeExecutor;
  provider: 'nvidia' | 'freellmapi';
  requestedModel: string;
  actualModel: string | null;
  upstreamGateway: string | null;
  measuredAt: number;
  outcome: 'completed' | 'failed';
  errorClass: string | null;
  httpStatus: number | null;
  durationMs: number | null;
  ttftMs: number | null;
  firstAnswerMs: number | null;
  decodeTps: number | null;
  endToEndTps: number | null;
  usageSemantics: 'estimated' | null;
}

export interface WorkerSpeedProbeSnapshot {
  byExecutor?: Partial<Record<SpeedProbeExecutor, { ttlMs?: number }>>;
  latestByExecutor?: Partial<Record<SpeedProbeExecutor, WorkerSpeedProbeSample | null>>;
}

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const metric = (value: unknown, min = 0): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= min ? value : null;
const model = (value: unknown): string | null =>
  typeof value === 'string' && /^[a-zA-Z0-9._:/-]{1,256}$/.test(value) ? value : null;

type EmptyProbeState = 'loading' | 'unavailable' | 'not-run';
type ProbeSampleState = 'measured' | 'incomplete' | 'failed';
type DisplaySlot = (typeof SPEED_PROBE_SLOTS)[number];
export type SpeedProbeDisplay =
  | { slot: DisplaySlot; state: EmptyProbeState }
  | { slot: DisplaySlot; state: ProbeSampleState; sample: WorkerSpeedProbeSample; stale: boolean };

export function speedProbeDisplay(
  value: unknown,
  {
    loading = false,
    now = Date.now(),
    secondProvider = 'freellmapi',
  }: { loading?: boolean; now?: number; secondProvider?: string | null } = {},
): SpeedProbeDisplay[] {
  const view = record(value);
  const latest = record(view?.latestByExecutor);
  const slots = record(view?.byExecutor);
  return SPEED_PROBE_SLOTS.filter((slot) => slot.id === 'main' || secondProvider === slot.provider).map((slot) => {
    if (loading) return { slot, state: 'loading' };
    if (!latest || !Object.hasOwn(latest, slot.id)) return { slot, state: 'unavailable' };
    if (latest[slot.id] === null) return { slot, state: 'not-run' };
    const source = record(latest[slot.id]);
    const measuredAt = metric(source?.measuredAt, 1);
    const requestedModel = model(source?.requestedModel);
    if (
      source?.schemaVersion !== 1 ||
      source.kind !== 'speed-probe' ||
      source.executorId !== slot.id ||
      source.provider !== slot.provider ||
      !measuredAt ||
      measuredAt > 8.64e15 ||
      !requestedModel ||
      (source.outcome !== 'completed' && source.outcome !== 'failed')
    )
      return { slot, state: 'unavailable' };

    const completed = source.outcome === 'completed';
    const rawStatus = metric(source.httpStatus, 100);
    const ttl = metric(record(slots?.[slot.id])?.ttlMs, 1);
    const sample: WorkerSpeedProbeSample = {
      schemaVersion: 1,
      kind: 'speed-probe',
      executorId: slot.id,
      provider: slot.provider,
      requestedModel,
      actualModel: model(source.actualModel),
      upstreamGateway: model(source.upstreamGateway),
      measuredAt,
      outcome: source.outcome,
      errorClass: model(source.errorClass),
      httpStatus: rawStatus !== null && Number.isInteger(rawStatus) && rawStatus <= 599 ? rawStatus : null,
      durationMs: metric(source.durationMs),
      ttftMs: metric(source.ttftMs),
      firstAnswerMs: metric(source.firstAnswerMs),
      decodeTps: completed ? metric(source.decodeTps, Number.MIN_VALUE) : null,
      endToEndTps: completed ? metric(source.endToEndTps, Number.MIN_VALUE) : null,
      usageSemantics: source.usageSemantics === 'estimated' ? 'estimated' : null,
    };
    const complete = [sample.ttftMs, sample.firstAnswerMs, sample.decodeTps, sample.endToEndTps].every(
      (metricValue) => metricValue !== null,
    );
    return {
      slot,
      state: completed ? (complete ? 'measured' : 'incomplete') : 'failed',
      sample,
      stale: ttl !== null && now - measuredAt > ttl,
    };
  });
}
