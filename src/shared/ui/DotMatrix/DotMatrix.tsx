import { lazy, Suspense, useSyncExternalStore, type CSSProperties } from 'react';
import type { DotMatrixDot } from './vendor/dot-matrix-dots';
import { boxOf, latticeFor, placeOf, type DotMatrixLatticeName } from './vendor/dot-matrix-lattice';
import type { DotMatrixMorph } from './vendor/dot-matrix-morph';
import type { DotMatrixPatternName } from './vendor/dot-matrix-patterns';
import type { ScenePattern } from './vendor/dot-matrix-scene';
import styles from './DotMatrix.module.css';

const Engine = lazy(() => import('./vendor/dot-matrix').then((module) => ({ default: module.DotMatrix })));
const messages = { loading: 'Выполняется', success: 'Завершено', failure: 'Ошибка' };
const subscribeMotion = (notify: () => void) => {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Паттерн: имя из набора движка или собственный сценарий из patterns.ts. */
export type DotMatrixPattern = DotMatrixPatternName | ScenePattern;

/** Внешняя форма матрицы: точки за её пределами не существуют. */
export type DotMatrixShape = DotMatrixLatticeName;

export type DotMatrixProps = {
  /** Что рисуем: не зависит от формы и плотности. */
  pattern: DotMatrixPattern;
  /** Внешняя форма; всё, что выходит за неё, обрезается. */
  shape?: DotMatrixShape;
  /** Плотность: сколько точек по стороне сетки. */
  grid?: number;
  /** Ширина и высота матрицы в пикселях. */
  size?: number;
  /** Цвет точек: любой CSS-цвет; без него наследуется currentColor. */
  color?: string;
  /** Идёт анимация; false — неподвижная сетка из тех же точек. */
  active?: boolean;
  /** Вход паттерна 0…1 для progress, voice, fill и подобных. */
  value?: number;
  /** Форма точек. */
  dot?: DotMatrixDot;
  /** Переход между паттернами; по умолчанию плавное проявление. */
  morph?: DotMatrixMorph | 'none';
};

/** Декоративная матрица точек: паттерн, форма, плотность и цвет задаются только пропсами. */
export function DotMatrix({
  pattern,
  shape = 'square',
  grid = 7,
  size = 26,
  color,
  active = true,
  value,
  dot,
  morph = 'flow',
}: DotMatrixProps) {
  const reduced = useSyncExternalStore(subscribeMotion, reducedMotion, () => true);
  // Тот же набор точек, что построит движок: неподвижная сетка встаёт ровно на их места.
  const layout = latticeFor(shape, grid);
  const box = boxOf(layout, size);
  const still = (
    <span
      className={styles.still}
      data-dot={dot}
      style={
        {
          width: box.width,
          height: box.height,
          '--dot': `${Math.max(1.5, (box.height / layout.rows) * 0.72)}px`,
        } as CSSProperties
      }
    >
      {Array.from({ length: layout.count }, (_, index) => {
        const [u, v] = placeOf(layout, index);
        return <i key={index} style={{ left: `${u * 100}%`, top: `${v * 100}%` }} />;
      })}
    </span>
  );

  return (
    <span className={styles.matrix} style={{ width: size, height: size, color }} aria-hidden="true">
      {active && !reduced ? (
        <Suspense fallback={still}>
          <Engine
            pattern={pattern}
            lattice={shape}
            size={size}
            color={color}
            value={value}
            look={{ grid, dot, glow: 0.6, floor: 1, morph }}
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
