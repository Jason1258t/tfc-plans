import type { MealResult } from '@/lib/meals';
import { NUTRIENTS } from '@/lib/reference';
import { NUTRIENT_LABEL, formatMealValue as ru } from '../model/mealFormat';

/** Пищевая ценность одной порции для калькуляторов блюд. */
export function MealNutrition({ result: r }: { result: MealResult }) {
  return (
    <>
      {r.servings ? <span>порций: {r.servings}, в каждой:</span> : null}
      <span>сытость {r.hunger}</span>
      <span>насыщение {ru(r.saturation)}</span>
      <span>вода {ru(r.water)}</span>
      {NUTRIENTS.filter((n) => r.nutrients[n]).map((n) => (
        <span key={n}>
          {NUTRIENT_LABEL[n]} {ru(r.nutrients[n] ?? 0)}
        </span>
      ))}
      <span>порча ×{ru(r.decay)}</span>
    </>
  );
}
