import type { WorkerPlanItem, WorkerProgress } from '../../model/api';
import styles from './WorkerProgressBar.module.css';

export interface WorkerProgressBarProps {
  /** Снимок прогресса воркера; null — воркер ещё ничего не опубликовал */
  progress: WorkerProgress | null;
  /** План крупными подзадачами: пункты чек-листа; пусто — показываем shim по последнему шагу */
  plan?: WorkerPlanItem[] | null;
  /** При занятом/удержанном слоте прогресс — исторический, без анимации. */
  activityConfirmed?: boolean;
}

/** Последнее действие агента: название инструмента (или его заголовок), иначе первая строка последнего текста */
function currentStepName(progress: WorkerProgress): string | null {
  const lastTool = progress.lastTools?.[progress.lastTools.length - 1];
  const tool = lastTool?.title?.trim() || lastTool?.name?.trim();
  if (tool) return tool;
  const line = (progress.lastText ?? '')
    .split('\n')
    .map((s) => s.trim())
    .find(Boolean);
  return line ? line.slice(0, 140) : null;
}

type SectionState = 'done' | 'current' | 'failed' | 'pending';
interface Section {
  key: string;
  state: SectionState;
  label: string;
  /** Заполнение секции, если исполнитель прислал оценку; без него текущая секция показывает shim */
  percent?: number;
}

const percentOf = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : undefined;

/**
 * Секции плана: выполненный пункт заполнен, первый невыполненный — текущий (shim или оценка исполнителя),
 * остальные пустые. Провал помечает только текущий пункт, уже выполненные не трогает.
 */
function planSections(plan: WorkerPlanItem[], { running, failed }: { running: boolean; failed: boolean }): Section[] {
  const firstOpen = plan.findIndex((item) => !item.done);
  return plan.map((item, index) => {
    const key = `${item.num ?? index}`;
    const percent = percentOf(item.percent);
    if (item.done) return { key, state: 'done', label: item.text, percent: 100 };
    if (index === firstOpen && failed) return { key, state: 'failed', label: item.text, percent };
    if (index === firstOpen && running) return { key, state: 'current', label: item.text, percent };
    return { key, state: 'pending', label: item.text, percent };
  });
}

/**
 * Прогресс работы воркера. Секции — крупные подзадачи плана (пункты чек-листа), а не шаги модели:
 * сколько ведущий раздал исполнителям, столько и делений. Выполненные секции заполнены, текущая —
 * полосами (shim), пока исполнитель не пришлёт оценку. Без плана остаётся один shim по последнему шагу.
 */
export function WorkerProgressBar({ progress, plan, activityConfirmed }: WorkerProgressBarProps) {
  if (!progress) {
    return (
      <div className={styles.waiting} role="status">
        Ожидаем данных о прогрессе воркера…
      </div>
    );
  }

  const steps = Math.max(0, Math.floor(progress.steps ?? 0));
  const reportedRunning = progress.state === 'running' || progress.state === 'starting';
  const running = reportedRunning && activityConfirmed !== false;
  const frozen = activityConfirmed === false && reportedRunning;
  const runnerDone = activityConfirmed === false && progress.state === 'done';
  const done = progress.state === 'done';
  const failed = progress.state === 'error' || Boolean(progress.error);
  const items = plan?.filter((item) => item.text.trim()) ?? [];

  if (items.length) {
    const sections = planSections(items, { running, failed });
    const total = items.length;
    const doneCount = items.filter((item) => item.done).length;
    const firstOpen = items.findIndex((item) => !item.done);
    const currentItem = firstOpen >= 0 ? items[firstOpen] : null;
    const openItems = items.filter((item) => !item.done);
    const headText = frozen
      ? 'Последний опубликованный прогресс'
      : runnerDone
        ? 'Runner завершил работу'
        : failed
          ? currentItem
            ? `Остановлено на пункте ${firstOpen + 1} из ${total}`
            : 'Остановлено с ошибкой'
          : running
            ? currentItem
              ? `Пункт ${firstOpen + 1} из ${total}`
              : `Завершаем · ${doneCount} из ${total}`
            : done
              ? doneCount === total
                ? 'Завершено'
                : `Завершено · ${doneCount} из ${total}`
              : `Пункт ${Math.min(doneCount + 1, total)} из ${total}`;
    const caption =
      frozen || runnerDone
        ? 'Итог задачи не подтверждён'
        : failed
          ? (progress.error ?? (currentItem ? `Не выполнен: ${currentItem.text}` : 'Попытка остановлена'))
          : running
            ? (currentItem?.text ?? 'Все пункты плана выполнены')
            : done
              ? openItems.length
                ? `Не отмечено: ${openItems
                    .slice(0, 3)
                    .map((item) => item.text)
                    .join('; ')}${openItems.length > 3 ? ` и ещё ${openItems.length - 3}` : ''}`
                : 'Все пункты плана выполнены'
              : 'Ожидаем первый шаг…';

    return (
      <div
        className={styles.root}
        data-state={failed ? 'failed' : done && !runnerDone ? 'done' : running ? 'running' : 'idle'}
      >
        <div className={styles.head}>
          <span className={styles.title}>Прогресс работы</span>
          <span className={styles.headState}>{headText}</span>
        </div>
        <div
          className={styles.bar}
          role="progressbar"
          aria-label="Прогресс работы воркера"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={doneCount}
          aria-valuetext={`Выполнено пунктов: ${doneCount} из ${total}`}
        >
          {sections.map((section) => (
            <span
              key={section.key}
              className={styles.section}
              data-state={section.state}
              title={section.label}
              aria-hidden="true"
            >
              {section.state !== 'done' && section.percent !== undefined && (
                <span className={styles.fill} style={{ width: `${section.percent}%` }} />
              )}
            </span>
          ))}
        </div>
        <div className={styles.foot}>
          <span className={styles.stepName} title={caption}>
            {caption}
          </span>
          <span className={styles.total}>
            пунктов: {doneCount}/{total}
          </span>
        </div>
      </div>
    );
  }

  // Плана нет: одно деление-заглушка вместо секций по каждому шагу модели — их число ничего не значит.
  const stepName = currentStepName(progress);
  const state: SectionState = failed ? 'failed' : done && !runnerDone ? 'done' : running ? 'current' : 'pending';
  const headText = frozen
    ? 'Последний опубликованный прогресс'
    : runnerDone
      ? 'Runner завершил работу'
      : failed
        ? 'Остановлено с ошибкой'
        : done
          ? 'Завершено'
          : running
            ? `Шаг ${steps + 1}`
            : 'Ожидание';
  const caption =
    frozen || runnerDone
      ? 'Итог задачи не подтверждён'
      : failed
        ? (progress.error ?? 'Шаг завершился с ошибкой')
        : running
          ? (stepName ?? 'Выполняется…')
          : done
            ? 'Работа завершена'
            : 'Ожидаем первый шаг…';

  return (
    <div
      className={styles.root}
      data-state={failed ? 'failed' : done && !runnerDone ? 'done' : running ? 'running' : 'idle'}
    >
      <div className={styles.head}>
        <span className={styles.title}>Прогресс работы</span>
        <span className={styles.headState}>{headText}</span>
      </div>
      <div
        className={styles.bar}
        role="progressbar"
        aria-label="Прогресс работы воркера"
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={done && !runnerDone ? 1 : 0}
        aria-valuetext={
          frozen || runnerDone
            ? 'Итог задачи не подтверждён'
            : running
              ? `Выполняется шаг ${steps + 1}`
              : done
                ? 'Работа завершена'
                : 'Ожидание'
        }
      >
        <span className={styles.section} data-state={state} title={caption} aria-hidden="true" />
      </div>
      <div className={styles.foot}>
        <span className={styles.stepName} title={caption}>
          {caption}
        </span>
        <span className={styles.total}>шагов: {steps}</span>
      </div>
    </div>
  );
}
