import { ErrorBox } from '@/shared/ui';
import { useWorkerSnapshot } from '../../model/useWorkerSnapshot';
import { useWorkerTasks } from '../../model/useDevTasks';
import { AgentList } from '../AgentList';

export function ExecutorsPage() {
  const { snapshot, loaded } = useWorkerSnapshot();
  const { tasks, error } = useWorkerTasks();
  return (
    <section aria-label="Все исполнители">
      {error && <ErrorBox>Не удалось загрузить названия задач: {error}</ErrorBox>}
      {snapshot ? (
        <AgentList snapshot={snapshot} tasks={tasks} />
      ) : (
        <p role="status">{loaded ? 'Исполнители ещё не опубликовали состояние.' : 'Загружаю исполнителей…'}</p>
      )}
    </section>
  );
}
