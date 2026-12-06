import type { ScenePattern, SceneValue } from './vendor/dot-matrix-scene';

// Редкое короткое моргание: ожидание связи, а не активность воркера.
const lid: SceneValue = {
  fn: 'keys',
  stops: [
    [0, 0.22],
    [0.75, 0.22],
    [0.77, 0.015],
    [0.8, 0.22],
    [1, 0.22],
  ],
};
export const waitingFace: ScenePattern = {
  duration: 3600,
  light: {
    op: 'paint',
    form: {
      form: 'union',
      of: [
        { form: 'place', x: -0.4, y: -0.25, of: { form: 'box', w: 0.12, h: lid, r: 0.08 } },
        { form: 'place', x: 0.4, y: -0.25, of: { form: 'box', w: 0.12, h: lid, r: 0.08 } },
        {
          form: 'polyline',
          points: [
            [-0.4, 0.25],
            [-0.2, 0.45],
            [0.2, 0.45],
            [0.4, 0.25],
          ],
          width: 0.12,
        },
      ],
    },
  },
};
