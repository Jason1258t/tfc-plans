import type { WorkerSnapshot } from './api';

export const workspaceFindings = {
  clear: 'Проверка не выявила препятствий',
  'unresolved-base': 'В основной копии есть неизвестные изменения',
  'inspection-unavailable': 'Проверка рабочей копии недоступна',
  'local-main-ahead': 'В основной ветке есть локальные коммиты',
  'local-main-diverged': 'История основной ветки разошлась',
  'base-not-main': 'Основная копия находится на другой ветке',
  'upstream-reference-unknown': 'Удалённая история не подтверждена',
} as const;
export interface WorkspaceObservation {
  project: string;
  queueId: string;
  queueGeneration: number | null;
  attemptNumber: number;
  observedAt: number;
  finding: keyof typeof workspaceFindings;
  source: 'controller-pre' | 'controller-post';
}
type Unpublished = { status: 'unpublished' };
type OwnerReceipt = { observedAt: number; operationId: string; sha256: string };
export interface WorkspaceSnapshot {
  schemaVersion: 1;
  pre: WorkspaceObservation[];
  post: WorkspaceObservation[];
  consultation: (WorkspaceObservation & {
    nextAction:
      | 'review-exact-owner-provenance'
      | 'wait-for-clone-or-check-access'
      | 'preserve-local-commits-and-review-main'
      | 'preserve-local-commits-and-review-divergence'
      | 'verify-local-main-checkout-with-owner'
      | 'verify-origin-main-with-owner';
    requiresGrant: true;
  })[];
  repair:
    Unpublished | (OwnerReceipt & { source: 'repair-owner'; status: 'applied' | 'failed' | 'cancelled'; tool: string });
  archive:
    | Unpublished
    | (OwnerReceipt & {
        source: 'archive-owner';
        status: 'quarantined' | 'restored';
        archiveId: string;
        queueId: string;
        queueGeneration: number;
        attemptNumber: number;
        project: string;
      });
  weekly: null | {
    jobId: string;
    status: 'scheduled' | 'running' | 'done' | 'failed' | 'cancelled' | 'unknown';
    intervalMs: number | null;
    nextRunAt: number | null;
    lastRunAt: number | null;
    lastRunStatus: 'unknown' | 'succeeded' | 'failed' | 'partial';
    lastAudit: null | {
      observedAt: number;
      complete: boolean;
      projectCount: number;
      counts: Record<
        'active' | 'protected' | 'resumable' | 'dirty' | 'unmerged' | 'cleanMerged' | 'unavailable',
        number
      >;
      unavailableProjects: number;
      unknownCounts: boolean;
    };
  };
}
type ObjectValue = Record<string, unknown>;
const objectValue = (value: unknown): ObjectValue | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as ObjectValue) : null;
const boundedId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const positive = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;
const count = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 1_000_000;
const timestamp = (value: unknown): value is number =>
  typeof value === 'number' && value > 0 && Number.isFinite(value) && Number.isFinite(new Date(value).getTime());
const nullableTime = (value: unknown) => (timestamp(value) ? value : null);
const counterNames = ['active', 'protected', 'resumable', 'dirty', 'unmerged', 'cleanMerged', 'unavailable'] as const;
function observation(value: unknown, phase?: 'controller-pre' | 'controller-post'): WorkspaceObservation | null {
  const row = objectValue(value);
  if (
    !row ||
    !boundedId(row.project) ||
    !boundedId(row.queueId) ||
    !positive(row.attemptNumber) ||
    !(row.queueGeneration === null || positive(row.queueGeneration)) ||
    !timestamp(row.observedAt) ||
    typeof row.finding !== 'string' ||
    !Object.hasOwn(workspaceFindings, row.finding) ||
    !['controller-pre', 'controller-post'].includes(String(row.source)) ||
    (phase && row.source !== phase)
  )
    return null;
  return {
    project: row.project,
    queueId: row.queueId,
    queueGeneration: row.queueGeneration as number | null,
    attemptNumber: row.attemptNumber,
    observedAt: row.observedAt,
    finding: row.finding as WorkspaceObservation['finding'],
    source: row.source as WorkspaceObservation['source'],
  };
}
function weeklyView(value: unknown): WorkspaceSnapshot['weekly'] {
  const row = objectValue(value);
  if (!row || !boundedId(row.jobId)) return null;
  const rawAudit = objectValue(row.lastAudit);
  let lastAudit: NonNullable<WorkspaceSnapshot['weekly']>['lastAudit'] = null;
  if (
    rawAudit &&
    timestamp(rawAudit.observedAt) &&
    count(rawAudit.projectCount) &&
    count(rawAudit.unavailableProjects) &&
    rawAudit.unavailableProjects <= rawAudit.projectCount &&
    typeof rawAudit.complete === 'boolean' &&
    typeof rawAudit.unknownCounts === 'boolean'
  ) {
    const rawCounts = objectValue(rawAudit.counts);
    if (
      rawCounts &&
      counterNames.every((key) => count(rawCounts[key])) &&
      Object.keys(rawCounts).every((key) => counterNames.includes(key as (typeof counterNames)[number]))
    ) {
      const counts = Object.fromEntries(counterNames.map((key) => [key, rawCounts[key]])) as Record<
        (typeof counterNames)[number],
        number
      >;
      const coherent = !rawAudit.unknownCounts && rawAudit.unavailableProjects === 0 && counts.unavailable === 0;
      lastAudit = {
        observedAt: rawAudit.observedAt,
        projectCount: rawAudit.projectCount,
        unavailableProjects: rawAudit.unavailableProjects,
        unknownCounts: rawAudit.unknownCounts,
        counts,
        complete: rawAudit.complete && coherent,
      };
    }
  }
  const lastRunAt = nullableTime(row.lastRunAt);
  const full = lastAudit?.complete === true && lastRunAt !== null && lastAudit.observedAt >= lastRunAt;
  const lastRunStatus =
    row.lastRunStatus === 'succeeded'
      ? full
        ? 'succeeded'
        : 'unknown'
      : row.lastRunStatus === 'failed'
        ? 'failed'
        : row.lastRunStatus === 'partial'
          ? 'partial'
          : 'unknown';
  return {
    jobId: row.jobId,
    status: ['scheduled', 'running', 'done', 'failed', 'cancelled', 'unknown'].includes(String(row.status))
      ? (row.status as NonNullable<WorkspaceSnapshot['weekly']>['status'])
      : 'unknown',
    intervalMs: positive(row.intervalMs) ? row.intervalMs : null,
    nextRunAt: nullableTime(row.nextRunAt),
    lastRunAt,
    lastRunStatus,
    lastAudit,
  };
}
const uuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(v);
function receipt(row: ObjectValue, publishedAt: number): OwnerReceipt | null {
  const { observedAt, operationId, sha256 } = row;
  if (
    !positive(observedAt) ||
    !timestamp(publishedAt) ||
    observedAt > publishedAt ||
    typeof operationId !== 'string' ||
    typeof sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(sha256)
  )
    return null;
  return { observedAt, operationId, sha256 };
}
function repairView(raw: unknown, publishedAt: number): WorkspaceSnapshot['repair'] {
  const row = objectValue(raw);
  const common = row && receipt(row, publishedAt);
  if (
    !row ||
    !common ||
    row.source !== 'repair-owner' ||
    !/^[a-f0-9]{32}$/.test(common.operationId) ||
    typeof row.tool !== 'string' ||
    !/^[a-z][a-z0-9-]{0,47}$/.test(row.tool) ||
    (row.status !== 'applied' && row.status !== 'failed' && row.status !== 'cancelled')
  )
    return { status: 'unpublished' };
  return { ...common, source: row.source, status: row.status, tool: row.tool };
}
function archiveView(raw: unknown, publishedAt: number): WorkspaceSnapshot['archive'] {
  const row = objectValue(raw);
  const common = row && receipt(row, publishedAt);
  if (
    !row ||
    !common ||
    row.source !== 'archive-owner' ||
    !/^[a-f0-9]{64}$/.test(common.operationId) ||
    !uuid(row.queueId) ||
    !uuid(row.archiveId) ||
    !positive(row.queueGeneration) ||
    !positive(row.attemptNumber) ||
    !boundedId(row.project) ||
    (row.status !== 'quarantined' && row.status !== 'restored')
  )
    return { status: 'unpublished' };
  return {
    ...common,
    source: row.source,
    status: row.status,
    archiveId: row.archiveId,
    project: row.project,
    queueId: row.queueId,
    queueGeneration: row.queueGeneration,
    attemptNumber: row.attemptNumber,
  };
}
export function workspaceAudit(snapshot: WorkerSnapshot | null): WorkspaceSnapshot | null {
  const data = objectValue(snapshot?.workspace);
  if (data?.schemaVersion !== 1) return null;
  const rows = (value: unknown, phase?: 'controller-pre' | 'controller-post') =>
    Array.isArray(value)
      ? value
          .slice(0, 20)
          .map((row) => observation(row, phase))
          .filter((row): row is WorkspaceObservation => row !== null)
      : [];
  const consultation: WorkspaceSnapshot['consultation'] = [];
  if (Array.isArray(data.consultation))
    for (const raw of data.consultation.slice(0, 20)) {
      const row = observation(raw);
      const advice = objectValue(raw);
      if (
        row &&
        advice?.requiresGrant === true &&
        typeof advice.nextAction === 'string' &&
        Object.hasOwn(workspaceAdvice, advice.nextAction)
      )
        consultation.push({
          ...row,
          nextAction: advice.nextAction as WorkspaceSnapshot['consultation'][number]['nextAction'],
          requiresGrant: true,
        });
    }
  return {
    schemaVersion: 1,
    pre: rows(data.pre, 'controller-pre'),
    post: rows(data.post, 'controller-post'),
    consultation,
    weekly: weeklyView(data.weekly),
    repair: repairView(data.repair, snapshot?.publishedAt ?? 0),
    archive: archiveView(data.archive, snapshot?.publishedAt ?? 0),
  };
}
export function observationTime(value: number | null | undefined): string {
  return timestamp(value) ? new Date(value).toLocaleString('ru-RU') : 'Данные не опубликованы';
}

export const workspaceAdvice: Record<string, string> = {
  'review-exact-owner-provenance': 'Сверить принадлежность изменений с владельцем',
  'wait-for-clone-or-check-access': 'Дождаться рабочей копии или проверить доступ',
  'preserve-local-commits-and-review-main': 'Сохранить локальные коммиты и сверить основную ветку',
  'preserve-local-commits-and-review-divergence': 'Сохранить локальные коммиты и разобрать расхождение',
  'verify-local-main-checkout-with-owner': 'Сверить основную копию с владельцем',
  'verify-origin-main-with-owner': 'Сверить удалённую историю с владельцем',
};
