import { useState } from 'react';
import { Table, TableWrap, tableStyles } from '@/shared/ui';
import { ItemIcon, RecipeStatusBadge, type ItemIndex } from '@/shared/pack-data';
import { ingotOf, metalName, type Reference } from '@/lib/reference';
import { useSearchTrack } from '@/shared/api';
import { lower, referenceMatcher } from '../model/referenceSearch';
import { ReferenceSearch } from '../ui/ReferenceSearch';
import { sortBy, useTableSort } from '../ui/useTableSort';
import shell from '../ReferenceShell.module.css';

export function MetalsTab({ ref_, items }: { ref_: Reference; items: ItemIndex | null }) {
  const [query, setQuery] = useState('');
  const matches = referenceMatcher(query);
  const { sort, th } = useTableSort<'name' | 'melt'>({ key: 'melt', desc: false });
  const rows = ref_.metals.map((m) => {
    const ingot = m.fluid ? ingotOf(m.fluid, items) : null;
    return { ...m, ingot, name: m.fluid ? metalName(m.fluid, items) : m.id };
  });
  const list = sortBy(
    rows.filter((m) => !matches || matches(lower(`${m.name} ${m.fluid} ${m.id}`))),
    (m) => (sort.key === 'name' ? m.name : (m.melt ?? 0)),
    sort.desc,
  );
  useSearchTrack('metals', query, list.length);
  return (
    <>
      <div className={shell.filters}>
        <ReferenceSearch query={query} onChange={setQuery} placeholder="Медь, бронза, сталь…" />
      </div>
      <TableWrap>
        <Table>
          <thead>
            <tr>
              {th('name', 'Металл')}
              {th('melt', 'Плавится при')}
              <th>Жидкость</th>
            </tr>
          </thead>
          <tbody>
            {list.map((m) => (
              <tr key={m.id}>
                <td>
                  <div className={shell.ing}>
                    {m.ingot ? <ItemIcon id={m.ingot} size={24} /> : <span className={shell.ingBlank} />}
                    <span>{m.name}</span>
                    {m.source.startsWith('kubejs/') && (
                      <RecipeStatusBadge
                        kind="added"
                        title={
                          m.modMelt != null
                            ? `Изменено датапаком сборки (${m.source}); в моде — ${Math.round(m.modMelt)} °C`
                            : `Из датапака сборки (${m.source})`
                        }
                      >
                        kubejs/data
                      </RecipeStatusBadge>
                    )}
                  </div>
                </td>
                <td className={tableStyles.numeric}>{m.melt != null ? `${Math.round(m.melt)} °C` : '—'}</td>
                <td>
                  <code className="faint small">{m.fluid}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableWrap>
    </>
  );
}
