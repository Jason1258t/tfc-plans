import type { Food, Fuel } from '@/lib/reference';
import type { ItemIndex } from '@/shared/pack-data';

export const lower = (s?: string) => (s ?? '').toLowerCase().replaceAll('ё', 'е');

/** Для длинных слов ищем основу, чтобы «олово» находило «оловянный». */
export function referenceMatcher(query: string) {
  const stems = lower(query)
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.slice(0, Math.max(4, word.length - 2)));
  if (!stems.length) return null;
  return (hay: string) => stems.every((stem) => hay.includes(stem));
}

export const nameHay = (ids: string[], items: ItemIndex | null) =>
  lower(ids.map((id) => `${id} ${items?.byId.get(id)?.e ?? ''} ${items?.byId.get(id)?.r ?? ''}`).join(' '));

export function ingredientMatcher(query: string, items: ItemIndex | null) {
  const matches = referenceMatcher(query);
  return (row: Food | Fuel) => !matches || matches(nameHay(row.items, items) + lower(row.ingredient ?? ''));
}
