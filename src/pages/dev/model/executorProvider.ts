import type { WorkerInstance, WorkerSnapshot } from './api';

export const PROVIDERS = ['nvidia', 'freellmapi', 'sybil'] as const;
export type ProviderId = (typeof PROVIDERS)[number];
export const PROVIDER_LABEL: Record<ProviderId, string> = {
  nvidia: 'NVIDIA API',
  freellmapi: 'FreeLLMAPI',
  sybil: 'Sybil',
};
export const isProviderId = (v: string | undefined): v is ProviderId =>
  v === 'nvidia' || v === 'freellmapi' || v === 'sybil';

const knownSlots = ['main', 'freellmapi'] as const;

/** The executor ID is a control protocol identity, not a provider name. */
export function scopedInstance(snapshot: WorkerSnapshot, instance: WorkerInstance): WorkerInstance {
  const active = snapshot.activeByExecutor?.[instance.id];
  const provider =
    knownSlots.some((id) => id === instance.id) &&
    active &&
    instance.current?.queueId &&
    active.queueId === instance.current.queueId &&
    active.devId === instance.current.devId &&
    isProviderId(active.provider)
      ? active.provider
      : instance.provider;
  return {
    ...instance,
    provider,
    ...(instance.id === 'freellmapi' && provider === 'sybil' && { name: 'Второй исполнитель · Sybil' }),
  };
}

/** Only an actual registered/scoped second executor changes the legacy label. */
export function executorProvider(
  snapshot: WorkerSnapshot | null | undefined,
  id: 'main' | 'freellmapi',
): ProviderId | null {
  const instances = snapshot?.instances ?? [];
  const matching = instances.filter((instance) => instance.id === id);
  if (matching.length === 1 && snapshot) {
    const { provider } = scopedInstance(snapshot, matching[0]);
    return isProviderId(provider) ? provider : null;
  }
  if (matching.length > 1 || instances.length > 0) return null;
  const active = snapshot?.activeByExecutor?.[id];
  if (
    active &&
    typeof active.queueId === 'string' &&
    active.queueId &&
    Number.isSafeInteger(active.devId) &&
    active.devId > 0 &&
    isProviderId(active.provider)
  )
    return active.provider;
  // Old snapshots had exactly these two provider slots.
  return id === 'main' ? 'nvidia' : 'freellmapi';
}

export function snapshotProviders(snapshot: WorkerSnapshot | null | undefined): ProviderId[] {
  return [
    ...new Set(knownSlots.map((id) => executorProvider(snapshot, id)).filter((v): v is ProviderId => v !== null)),
  ];
}

export function providerLabel(provider: string) {
  return isProviderId(provider) ? PROVIDER_LABEL[provider] : provider;
}

export function executorRoleLabel(instance: Pick<WorkerInstance, 'id' | 'role' | 'provider'>) {
  if (instance.role === 'primary') return 'Основной исполнитель';
  return instance.id === 'freellmapi' && instance.provider === 'sybil' ? 'Второй исполнитель' : 'Тестовый исполнитель';
}

export function scopedActiveForProvider(snapshot: WorkerSnapshot, provider: ProviderId) {
  if (!snapshot.activeByExecutor) {
    const active = snapshot.activeByProvider?.[provider] ?? null;
    if (provider === 'sybil' && active && snapshot.instances?.length) {
      const slot = snapshot.instances.find((r) => r.id === 'freellmapi' && r.provider === 'sybil');
      if (!slot?.current?.queueId || slot.current.queueId !== active.queueId || slot.current.devId !== active.devId)
        return null;
    }
    return active;
  }
  const registered = snapshot.instances ?? [];
  const matches = knownSlots.flatMap((id) => {
    const active = snapshot.activeByExecutor?.[id];
    if (!active || active.provider !== provider) return [];
    const instance = registered.find((item) => item.id === id);
    if (
      registered.length &&
      (!instance?.current?.queueId ||
        instance.current.queueId !== active.queueId ||
        instance.current.devId !== active.devId)
    )
      return [];
    return executorProvider(snapshot, id) === provider ? [active] : [];
  });
  return matches.length === 1 ? matches[0] : null;
}
