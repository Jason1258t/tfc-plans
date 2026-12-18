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
  return { ...state, instance, tasks };
}

export type ExecutorContext = ReturnType<typeof useExecutor>;
