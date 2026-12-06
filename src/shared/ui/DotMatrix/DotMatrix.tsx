import { lazy, Suspense, useSyncExternalStore } from 'react';
import styles from './DotMatrix.module.css';

const Engine = lazy(() => import('./vendor/dot-matrix').then((module) => ({ default: module.DotMatrix })));
const messages = { loading: 'Выполняется', success: 'Завершено', failure: 'Ошибка' };
const subscribeMotion = (notify: () => void) => {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Декоративная матрица рядом с текстовым состоянием; уменьшенное движение не запускает движок. */
export function DotMatrix({
  active,
  pattern = 'scan',
  size = 26,
  lattice = 'square',
  grid = 7,
}: {
  active: boolean;
  pattern?: 'scan' | 'orbit' | 'pulse' | 'plasma' | 'metaballs' | 'radar' | 'typing' | 'spinner' | 'breathe';
  lattice?: 'square' | 'circle';
  grid?: number;
  /** Компактная матрица для строки состояния или полная для заголовка сессии. */
  size?: 16 | 26 | 48 | 64;
}) {
  const reduced = useSyncExternalStore(subscribeMotion, reducedMotion, () => true);
  const still = (
    <span className={styles.still}>
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
  return (
    <span className={styles.matrix} data-size={size} style={{ width: size, height: size }} aria-hidden="true">
      {active && !reduced ? (
        <Suspense fallback={still}>
          <Engine
            pattern={pattern}
            lattice={lattice}
            size={size}
            color="currentColor"
            look={{ grid, glow: 0.6, floor: 1, morph: 'flow' }}
            enter={false}
            active
            messages={messages}
            aria-hidden="true"
          />
        </Suspense>
      ) : (
        still
      )}
    </span>
  );
}
