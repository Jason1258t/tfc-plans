import type { Nutrient } from '@/lib/reference';

export const NUTRIENT_LABEL: Record<Nutrient, string> = {
  grain: 'зерновые',
  fruit: 'фрукты',
  vegetables: 'овощи',
  protein: 'белок',
  dairy: 'молочное',
};

export const formatMealValue = (v: number, digits = 2) =>
  String(Math.round(v * 10 ** digits) / 10 ** digits).replace('.', ',');
