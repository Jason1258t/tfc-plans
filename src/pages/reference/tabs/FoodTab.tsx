import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Select, Table, TableWrap, tableStyles } from '@/shared/ui';
import { useTags, itemName, type ItemIndex } from '@/shared/pack-data';
import { mealsByItem, type Meals } from '@/lib/meals';
import { NUTRIENTS, type Food, type Nutrient } from '@/lib/reference';
import { useSearchTrack } from '@/shared/api';
import { cx } from '@/shared/lib';
import { ingredientMatcher } from '../model/referenceSearch';
import { ReferenceSearch } from '../ui/ReferenceSearch';
import { IngredientCell } from '../ui/IngredientCell';
import { sortBy, useTableSort } from '../ui/useTableSort';
import shell from '../ReferenceShell.module.css';
import nutrition from '../NutritionTable.module.css';

type FoodColumn = 'name' | 'hunger' | 'saturation' | 'water' | 'decay' | Nutrient;

const NUTRIENT_LABEL: Record<Nutrient, string> = {
  grain: 'Зерно',
  fruit: 'Фрукты',
  vegetables: 'Овощи',
  protein: 'Белок',
  dairy: 'Молочное',
};

export function FoodTab({ foods, items, meals }: { foods: Food[]; items: ItemIndex | null; meals: Meals | null }) {
  // В какие сборные блюда годится продукт — те же связи, что в ботанике
  const tags = useTags();
  const fits = useMemo(
    () => (meals && tags ? mealsByItem(meals, tags, (id) => itemName(items?.byId.get(id), id)) : null),
    [meals, tags, items],
  );
  const mealsOf = (f: Food) => [...new Set(f.items.flatMap((id) => (fits?.get(id) ?? []).map((r) => r.title)))];
  const [query, setQuery] = useState('');
  const [nutrient, setNutrient] = useState<Nutrient | ''>('');
  const { sort, th } = useTableSort<FoodColumn>({ key: 'hunger', desc: true });
  const name = (f: Food) => itemName(items?.byId.get(f.items[0]), f.items[0] ?? f.ingredient ?? '');
  const value = (f: Food): number | string => {
    if (sort.key === 'name') return name(f);
    const key = sort.key;
    if (key === 'hunger' || key === 'saturation' || key === 'water' || key === 'decay') return f[key] ?? 0;
    return f.nutrients[key] ?? 0;
  };
  const list = sortBy(
    foods.filter((f) => !nutrient || (f.nutrients[nutrient] ?? 0) > 0).filter(ingredientMatcher(query, items)),
    value,
    sort.desc,
  );
  useSearchTrack('food', query, list.length);
  return (
    <>
      <div className={cx(shell.filters, shell.filtersEnd)}>
        <ReferenceSearch query={query} onChange={setQuery} placeholder="Хлеб, говядина, ягоды…" />
        <Select
          value={nutrient}
          onChange={(e) => setNutrient(e.target.value as Nutrient | '')}
          aria-label="Питательная группа"
        >
          <option value="">Все группы</option>
          {NUTRIENTS.map((n) => (
            <option key={n} value={n}>
              {NUTRIENT_LABEL[n]}
            </option>
          ))}
        </Select>
      </div>
      <p className={cx('faint', 'small', shell.note)}>
        Порча — множитель скорости: больше 1 портится быстрее. {list.length} из {foods.length}.
      </p>
      <TableWrap>
        <Table className={nutrition.table}>
          <thead>
            <tr>
              {th('name', 'Еда')}
              {th('hunger', 'Сытость')}
              {th('saturation', 'Насыщ.')}
              {th('water', 'Вода')}
              {NUTRIENTS.map((n) => th(n, NUTRIENT_LABEL[n], nutrition.nutrient, n))}
              {th('decay', 'Порча')}
              <th title="В какие сборные блюда годится продукт">В блюда</th>
            </tr>
          </thead>
          <tbody>
            {list.map((f) => {
              const titles = mealsOf(f);
              return (
                <tr key={f.id}>
                  <td>
                    <IngredientCell ids={f.items} label={f.ingredient} items={items} />
                  </td>
                  <td className={tableStyles.numeric}>{f.hunger || '—'}</td>
                  <td className={tableStyles.numeric}>{f.saturation || '—'}</td>
                  <td className={tableStyles.numeric}>{f.water || '—'}</td>
                  {NUTRIENTS.map((n) => (
                    <td
                      key={n}
                      className={cx(tableStyles.numeric, nutrition.nutrient, !f.nutrients[n] && tableStyles.muted)}
                      data-nutrient={n}
                      data-empty={!f.nutrients[n] || undefined}
                    >
                      {f.nutrients[n] ?? '·'}
                    </td>
                  ))}
                  <td className={cx(tableStyles.numeric, f.decay > 1.5 && tableStyles.warning)}>×{f.decay}</td>
                  <td className={tableStyles.numeric}>
                    {titles.length > 0 ? (
                      <Link
                        to={`/reference?tab=food&sub=meals&q=${encodeURIComponent(name(f))}`}
                        title={titles.join('\n')}
                      >
                        {titles.length}
                      </Link>
                    ) : (
                      <span>·</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </TableWrap>
    </>
  );
}
