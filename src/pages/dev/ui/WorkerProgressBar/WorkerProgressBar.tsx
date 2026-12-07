import type { WorkerProgress } from '../../model/api';
import styles from './WorkerProgressBar.module.css';

export interface WorkerProgressBarProps {
  /** Снимок прогресса воркера; null — воркер ещё ничего не опубликовал */
  progress: WorkerProgress | null;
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

type SectionState = 'done' | 'current' | 'failed';

/**
 * Комплексный прогрессбар работы воркера: одна линия из секций, по секции на шаг.
 * Оценки агента по каждому шагу воркер пока не публикует, поэтому секции дошедших шагов
 * заполнены целиком, текущая — незавершённой анимацией, общий итог — числом выполненных шагов.
 */
export function WorkerProgressBar({ progress }: WorkerProgressBarProps) {
  if (!progress) {
    return (
      <div className={styles.waiting} role="status">
        Ожидаем данных о прогрессе воркера…
      </div>
    );
  }

  const steps = Math.max(0, Math.floor(progress.steps ?? 0));
  const running = progress.state === 'running' || progress.state === 'starting';
  const done = progress.state === 'done';
  const failed = progress.state === 'error' || Boolean(progress.error);
  // Запущенная попытка идёт по шагу steps + 1; при ошибке последний шаг считается упавшим
  const sectionCount = Math.max(steps + (running ? 1 : 0), failed || done ? Math.max(steps, 1) : 0, 1);
  const currentStep = running ? steps + 1 : Math.max(steps, 1);
  const stepName = currentStepName(progress);

  const sections: SectionState[] = Array.from({ length: sectionCount }, (_, i) => {
    if (i < steps) return failed && i === steps - 1 ? 'failed' : 'done';
    if (running) return 'current';
    return failed ? 'failed' : 'done';
  });

  const headText = running ? `Шаг ${currentStep}` : done ? 'Завершено' : failed ? 'Остановлено с ошибкой' : 'Ожидание';
  const caption = failed
    ? (progress.error ?? 'Шаг завершился с ошибкой')
    : running
      ? (stepName ?? 'Выполняется…')
      : done
        ? 'Все шаги выполнены'
        : 'Ожидаем первый шаг…';

  return (
    <div className={styles.root} data-state={failed ? 'failed' : done ? 'done' : running ? 'running' : 'idle'}>
      <div className={styles.head}>
        <span className={styles.title}>Прогресс работы</span>
        <span className={styles.headState}>{headText}</span>
      </div>
      <div
        className={styles.bar}
        role="progressbar"
        aria-label="Прогресс работы воркера"
        aria-valuemin={0}
        aria-valuemax={sectionCount}
        aria-valuenow={steps}
        aria-valuetext={
          running ? `Выполняется шаг ${currentStep}, выполнено шагов: ${steps}` : `Выполнено шагов: ${steps}`
        }
      >
        {sections.map((state, i) => (
          <span key={i} className={styles.section} data-state={state} aria-hidden="true" />
        ))}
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
