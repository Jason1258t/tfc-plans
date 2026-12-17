import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { devApi, type DevTask } from './api';
import { useWorkerSnapshot } from './useWorkerSnapshot';

/** Данные исполнителя связываются с попыткой только по задаче и записи очереди. */
export function useExecutor() {
  const { id } = useParams<{ id: string }>();
  const state = useWorkerSnapshot();
  const [tasks, setTasks] = useState<DevTask[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    devApi.list().then(
      (list) => {
        if (!cancelled) setTasks(list);
      },
      () => {
        /* Названия задач необязательны для просмотра состояния. */
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);
  const instance = state.snapshot?.instances?.find((item) => item.id === id) ?? null;
  const identity = instance?.current;
  const matches = (entry: { devId: number; queueId: string } | null | undefined) =>
    !!identity?.queueId && entry?.queueId === identity.queueId && entry.devId === identity.devId;
  const current = matches(state.snapshot?.current) ? (state.snapshot?.current ?? null) : null;
  const candidate = instance ? state.snapshot?.activeByProvider?.[instance.provider] : null;
  const active = matches(candidate) ? (candidate ?? null) : null;
  return { ...state, instance, current, active, tasks };
}

export type ExecutorContext = ReturnType<typeof useExecutor>;
