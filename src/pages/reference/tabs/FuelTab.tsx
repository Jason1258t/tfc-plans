import { useState } from 'react';
import { Table, TableWrap, tableStyles } from '@/shared/ui';
import { itemName, type ItemIndex } from '@/shared/pack-data';
import { formatTicks, type Fuel } from '@/lib/reference';
import { useSearchTrack } from '@/shared/api';
import { cx } from '@/shared/lib';
import { ingredientMatcher } from '../model/referenceSearch';
import { ReferenceSearch } from '../ui/ReferenceSearch';
import { IngredientCell } from '../ui/IngredientCell';
import { sortBy, useTableSort } from '../ui/useTableSort';
import shell from '../ReferenceShell.module.css';

type FuelColumn = 'name' | 'temp' | 'duration' | 'purity';

export function FuelTab({ fuels, items }: { fuels: Fuel[]; items: ItemIndex | null }) {
  const [query, setQuery] = useState('');
  const { sort, th } = useTableSort<FuelColumn>({ key: 'temp', desc: true });
  const name = (f: Fuel) => itemName(items?.byId.get(f.items[0]), f.items[0] ?? f.ingredient ?? '');
  const list = sortBy(
    fuels.filter(ingredientMatcher(query, items)),
    (f) => (sort.key === 'name' ? name(f) : (f[sort.key] ?? 0)),
    sort.desc,
  );
  useSearchTrack('fuel', query, list.length);
  return (
    <>
      <div className={cx(shell.filters, shell.filtersEnd)}>
        <ReferenceSearch query={query} onChange={setQuery} placeholder="Уголь, кокс, торф…" />
      </div>
      <p className={cx('faint', 'small', shell.note)}>
        Для горна, костра и печей TFC (дерево и деревянные изделия не показываются). Чистота влияет на то, насколько
        топливо годится для горна (меньше — больше дыма и ниже эффективность).
      </p>
      <TableWrap>
        <Table>
          <thead>
            <tr>
              {th('name', 'Топливо')}
              {th('temp', 'Температура')}
              {th('duration', 'Горит')}
              {th('purity', 'Чистота')}
            </tr>
          </thead>
          <tbody>
            {list.map((f) => (
              <tr key={f.id}>
                <td>
                  <IngredientCell ids={f.items} label={f.ingredient} items={items} />
                </td>
                <td className={tableStyles.numeric}>{f.temp != null ? `${Math.round(f.temp)} °C` : '—'}</td>
                <td className={tableStyles.numeric}>{formatTicks(f.duration)}</td>
                <td className={tableStyles.numeric}>{f.purity != null ? `${Math.round(f.purity * 100)}%` : '100%'}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableWrap>
    </>
  );
}
