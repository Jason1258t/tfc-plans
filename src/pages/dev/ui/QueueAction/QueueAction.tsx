import { Bot, RefreshCw, Undo2 } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { useNick } from '@/entities/user';
import { cx } from '@/shared/lib';
import { confirmDialog, toast } from '@/shared/ui';
import {
  controlGate,
  label,
  STATUSES,
  devApi,
  predecessorsNotReady,
  type DevStatus,
  type DevTask,
} from '../../model/api';
import styles from './QueueAction.module.css';

type Act = 'queue' | 'release' | 'requeue';

/** Что делает кнопка воркера в этом статусе; null — задаче воркер сейчас не нужен */
const actFor = (status: DevStatus): Act | null => {
  if (status === 'queued') return 'release';
  // Воркер взял задачу и бросил: вернуть её в очередь можно из «В работе» и «На проверке» одним запросом
  if (status === 'doing' || status === 'review') return 'requeue';
  if (status === 'backlog' || status === 'todo') return 'queue';
  return null;
};

const ACTS: Record<Act, { icon: typeof Bot; text: string; hint: string; done: string }> = {
  queue: {
    icon: Bot,
    text: 'Передать воркеру',
    hint: 'Задача встанет в конец очереди — воркер возьмёт её сверху вниз',
    done: 'в очереди воркера',
  },
  release: {
    icon: Undo2,
    text: 'Снять с очереди',
    hint: 'Задача вернётся в «Надо», исполнитель снимется',
    done: 'снята с очереди',
  },
  requeue: {
    icon: RefreshCw,
    text: 'Вернуть в очередь',
    hint: 'После сбоя или остановки: снова в конец очереди, отметки и журнал остаются',
    done: 'возвращена в очередь',
  },
};

/**
 * Кнопка воркера в плашке задачи — то же, что кнопка в карточке, но без её открытия: поставить в очередь,
 * снять с очереди и вернуть брошенную задачу назад одним нажатием.
 */
export function QueueAction({
  task,
  onChanged,
  className,
}: {
  task: DevTask;
  /** Новая версия задачи — список обновляется сразу, не дожидаясь опроса */
  onChanged: (task: DevTask) => void;
  className?: string;
}) {
  const nick = useNick();
  const [busy, setBusy] = useState(false);
  const act = actFor(task.status);
  const blocked = useSyncExternalStore(controlGate.subscribe, controlGate.blocked);
  if (!act || (task.workerMayTake === false && act !== 'release')) return null;
  const { icon: Icon, text, hint, done } = ACTS[act];

  const run = async () => {
    if (act === 'requeue') {
      const ok = await confirmDialog({
        title: 'Вернуть в очередь?',
        text:
          `#${task.id} сейчас «${label(STATUSES, task.status)}» и снова встанет в конец очереди воркера.` +
          `\nОтметки, журнал и ветка останутся; исполнителем станет воркер.`,
        confirmText: 'Вернуть в очередь',
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      if (act === 'queue') {
        const full = await devApi.get(task.id);
        const notReady = await predecessorsNotReady(full);
        if (notReady.length > 0) {
          const list = notReady.map((p) => `#${p.id} ${p.title}`).join(', ');
          const agreed = await confirmDialog({
            title: 'Добавить ветку зависимостей?',
            text: `Задача #${task.id} зависит от ${list}. Добавить всю ветку зависимостей в очередь перед ней?`,
            confirmText: 'Добавить и поставить в очередь',
            cancelText: 'Только эту задачу',
          });
          if (agreed) {
            await devApi.prepareDependencies(task.id, nick);
          }
        }
      }
      const saved =
        act === 'requeue'
          ? await devApi.requeue(task.id, nick)
          : await devApi.update(task.id, task.rev, { status: act === 'queue' ? 'queued' : 'todo' }, nick);
      onChanged(saved.task);
      toast.success(`Задача #${task.id} ${done}`);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      className={cx(styles.action, act === 'queue' && styles.queue, className)}
      disabled={busy || (act === 'requeue' && !!blocked)}
      onClick={(e) => {
        e.stopPropagation();
        void run();
      }}
      aria-label={`${text}: задача #${task.id}`}
      title={act === 'requeue' && blocked ? blocked : hint}
    >
      <Icon size={13} className={busy ? styles.spin : undefined} />
      <span className={styles.label}>{busy && 'Отправляю…'}</span>
    </button>
  );
}
