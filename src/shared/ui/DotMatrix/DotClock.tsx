import { lazy, Suspense, useSyncExternalStore } from 'react';
import styles from './DotMatrix.module.css';

const Engine = lazy(() => import('./vendor/dot-matrix').then((module) => ({ default: module.DotMatrix })));
const formatter = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});
const subscribeMotion = (notify: () => void) => {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const time = () => formatter.format(Date.now());
const subscribe = (notify: () => void) => {
  const timer = setInterval(notify, 1000);
  return () => clearInterval(timer);
};

/** Местное время зрителя, раскладка и шрифт из Dot clock в Dots Engine. */
export function DotClock() {
  const reduced = useSyncExternalStore(subscribeMotion, reducedMotion, () => true);
  const value = useSyncExternalStore(subscribe, time, () => '--:--:--');
  return (
    <div className={styles.clock}>
      <time aria-label="Местное время" dateTime={value}>
        <span className={styles.clockText}>{value}</span>
        <span aria-hidden="true" className={styles.clockFace}>
          {!reduced && (
            <Suspense fallback={<span>{value}</span>}>
              <Engine
                pattern={{ duration: 1000, light: { op: 'text', text: value, font: '3x5' } }}
                lattice={{ cols: 33, rows: 7 }}
                size={35}
                color="currentColor"
                look={{ dot: 'square', morph: 'none' }}
                enter={false}
                aria-hidden="true"
              />
            </Suspense>
          )}
        </span>
      </time>
      <span className={styles.clockLabel}>Местное время</span>
    </div>
  );
}
