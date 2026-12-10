import type { ScenePattern, SceneValue } from './vendor/dot-matrix-scene';

// Редкое короткое моргание: ожидание связи, а не активность воркера.
const lid: SceneValue = {
  fn: 'keys',
  stops: [
    [0, 0.3],
    [0.75, 0.3],
    [0.77, 0.03],
    [0.8, 0.3],
    [1, 0.3],
  ],
};
export const waitingFace: ScenePattern = {
  duration: 3600,
  light: {
    op: 'fit',
    of: {
      op: 'paint',
      form: {
        form: 'union',
        of: [
          { form: 'place', x: -0.5, y: -0.375, of: { form: 'box', w: 0.16, h: lid, r: 0.08 } },
          { form: 'place', x: 0.5, y: -0.375, of: { form: 'box', w: 0.16, h: lid, r: 0.08 } },
          {
            form: 'polyline',
            points: [
              [-0.5, 0.25],
              [-0.25, 0.5],
              [0.25, 0.5],
              [0.5, 0.25],
            ],
            width: 0.16,
          },
        ],
      },
    },
  },
};

// Луна с откушенным краем: данных ещё нет — спокойное дыхание вместо активности.
export const moon: ScenePattern = {
  duration: 5200,
  light: {
    op: 'fit',
    of: {
      op: 'paint',
      form: {
        form: 'subtract',
        a: { form: 'circle', radius: 0.95 },
        b: { form: 'place', x: 0.4, y: -0.34, of: { form: 'circle', radius: 0.88 } },
      },
      light: { fn: 'pulse', low: 0.55, high: 1 },
      glow: 0.2,
    },
  },
};
