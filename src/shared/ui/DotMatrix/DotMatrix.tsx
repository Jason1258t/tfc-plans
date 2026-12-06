import { lazy, Suspense, useSyncExternalStore } from 'react';
import { waitingFace } from './patterns';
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
  pattern?:
    'moon' | 'eyes' | 'scan' | 'orbit' | 'pulse' | 'plasma' | 'metaballs' | 'radar' | 'typing' | 'spinner' | 'breathe';
  lattice?: 'square' | 'circle';
  grid?: number;
  /** Компактная матрица для строки состояния или полная для заголовка сессии. */
  size?: 16 | 26 | 48 | 64;
}) {
  const reduced = useSyncExternalStore(subscribeMotion, reducedMotion, () => true);
  const fallback =
    pattern === 'eyes' ? (
      <span className={styles.face}>
        {Array.from({ length: 81 }, (_, i) => (
          <i key={i} data-lit={[20, 24, 29, 33, 47, 51, 57, 58, 59].includes(i)} />
        ))}
      </span>
    ) : (
      <span className={styles.still}>
        {Array.from({ length: 9 }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    );
  const still =
    pattern === 'moon' ? (
      <span className={styles.moon}>
        {Array.from({ length: 169 }, (_, i) => {
          const x = ((i % 13) - 6) / 6;
          const y = (Math.floor(i / 13) - 6) / 6;
          const lit = Math.hypot(x, y) < 0.9 && Math.hypot(x - 0.36, y + 0.27) > 0.78;
          return <i key={i} data-lit={lit} />;
        })}
      </span>
    ) : (
      fallback
    );

  return (
    <span className={styles.matrix} data-size={size} style={{ width: size, height: size }} aria-hidden="true">
      {active && !reduced && pattern !== 'moon' ? (
        <Suspense fallback={still}>
          <Engine
            pattern={pattern === 'eyes' ? waitingFace : pattern}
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
