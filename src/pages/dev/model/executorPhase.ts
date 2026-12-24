import type { WorkerCurrent, WorkerInstance, WorkerSnapshot } from './api';
import { executorScope } from './executorScope';

/** An occupied queue reservation is not evidence that a model is currently generating. */
export function attemptPhase(current: WorkerCurrent | null | undefined, stale: boolean, now = Date.now()) {
  if (stale) return { state: 'offline' as const, text: 'Нет свежих данных' };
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

export function instancePhase(snapshot: WorkerSnapshot, instance: WorkerInstance, stale: boolean) {
  if (stale) return { state: 'offline' as const, text: 'Нет свежих данных' };
  if (instance.status === 'busy') {
    const current = executorScope(snapshot, instance).current;
    const matched =
      current &&
      instance.current?.queueId &&
      current.queueId === instance.current.queueId &&
      current.devId === instance.current.devId
        ? current
        : null;
    return attemptPhase(matched, false);
  }
  if (instance.status === 'offline') return { state: 'offline' as const, text: 'Нет связи' };
  if (instance.status === 'paused' || snapshot.paused || instance.paused)
    return { state: 'paused' as const, text: 'Пауза' };
  if (snapshot.error || snapshot.syncError) return { state: 'restricted' as const, text: 'Запуск ограничен' };
  return { state: 'idle' as const, text: 'Готов к работе' };
}
