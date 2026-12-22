import { useParams } from 'react-router-dom';
import { useWorkerTasks } from './useDevTasks';
import { useWorkerSnapshot } from './useWorkerSnapshot';

/** Данные исполнителя связываются с попыткой только по задаче и записи очереди. */
export function useExecutor() {
  const { id } = useParams<{ id: string }>();
  const state = useWorkerSnapshot();
  const { tasks, reload } = useWorkerTasks();
  const instance = state.snapshot?.instances?.find((item) => item.id === id) ?? null;
  return { ...state, instance, tasks, reload };
}

export type ExecutorContext = ReturnType<typeof useExecutor>;
