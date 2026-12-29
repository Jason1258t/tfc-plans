import { useState } from 'react';
import { tableStyles } from '@/shared/ui';
import { cx } from '@/shared/lib';
import type { Nutrient } from '@/lib/reference';

type SortDir<Key extends string> = { key: Key; desc: boolean };
export function useTableSort<Key extends string>(initial: SortDir<Key>) {
  const [sort, setSort] = useState(initial);
  const toggle = (key: Key) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: true }));
  const th = (key: Key, label: string, className?: string, nutrient?: Nutrient) => (
    <th
      key={key}
      className={cx(tableStyles.sortable, className)}
      data-nutrient={nutrient}
      onClick={() => toggle(key)}
      aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : undefined}
    >
      {label}
      {sort.key === key ? (sort.desc ? ' ↓' : ' ↑') : ''}
    </th>
  );
  return { sort, th };
}

export function sortBy<T>(list: T[], get: (x: T) => number | string, desc: boolean) {
  return [...list].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    const c = typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y, 'ru') : Number(x) - Number(y);
    return desc ? -c : c;
  });
}
