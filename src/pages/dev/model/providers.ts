import { workerCatalogModels, type WorkerSnapshot } from './api';
import { agentViews, type ProviderId } from './agents';
import { modelDetail, modelLink, subProviderOf } from './models';

/** Сводка провайдера из опубликованного снимка. */
export function providerDetail(snapshot: WorkerSnapshot | null, provider: ProviderId) {
  const view = snapshot ? agentViews(snapshot).find((v) => v.provider === provider) : null;
  if (!view) return null;
  const models = workerCatalogModels(snapshot?.models ?? [])
    .filter((m) => m.provider === provider)
    .map((m) => ({
      ...modelDetail(snapshot, snapshot?.stats ?? [], provider, m.id, m.subprovider ?? null)!,
      link: modelLink(provider, subProviderOf(m), m.id),
    }));
  return {
    ...view,
    models,
    modelsCount: models.length,
    hasStats: models.some((m) => m.hasStats),
    hasTokens: models.some((m) => m.hasTokens),
    attempts: models.reduce((sum, m) => sum + m.attempts, 0),
    completed: models.reduce((sum, m) => sum + m.completed, 0),
    failed: models.reduce((sum, m) => sum + m.failed, 0),
    input: models.reduce((sum, m) => sum + m.tokens.input, 0),
    output: models.reduce((sum, m) => sum + m.tokens.output, 0),
    durationMs: models.reduce((sum, m) => sum + m.durationMs, 0),
  };
}
export type ProviderDetail = NonNullable<ReturnType<typeof providerDetail>>;
export type ProviderSummary = ProviderDetail;
export function providerSummaries(snapshot: WorkerSnapshot | null): ProviderSummary[] {
  return snapshot ? agentViews(snapshot).map((v) => providerDetail(snapshot, v.provider)!) : [];
}
export function fmtStabilityPct(v: number | null): string {
  return v == null ? '—' : `${Math.round(v * 100)} %`;
}
