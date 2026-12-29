import { ArrowRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Card, CardHead, Select } from '@/shared/ui';
import { ItemIcon, itemName, type ItemIndex } from '@/shared/pack-data';
import {
  GRADE_LABEL,
  ingotOf,
  metalName,
  methodLabel,
  veinTypeLabel,
  veinVariant,
  type Reference,
  type Vein,
} from '@/lib/reference';
import { useSearchTrack } from '@/shared/api';
import { cx } from '@/shared/lib';
import { lower, nameHay, referenceMatcher } from '../../model/referenceSearch';
import { ReferenceSearch } from '../../ui/ReferenceSearch';
import shell from '../../ReferenceShell.module.css';
import styles from './OresTab.module.css';

interface MineralGroup {
  mineral: string;
  /** Предмет для иконки и названия */
  main: string;
  veins: Vein[];
  hay: string;
}

export function OresTab({
  ref_,
  items,
  initialRock,
}: {
  ref_: Reference;
  items: ItemIndex | null;
  initialRock: string;
}) {
  const [query, setQuery] = useState('');
  const matches = referenceMatcher(query);
  // ?rock= — переход из «Геологии»: жилы выбранной породы
  const [rock, setRock] = useState(initialRock);
  const [showRocks, setShowRocks] = useState(false);

  const groups = useMemo(() => {
    const map = new Map<string, MineralGroup>();
    for (const v of ref_.veins) {
      if (v.kind === 'other') continue;
      for (const m of v.minerals) {
        const g = map.get(m.mineral) ?? { mineral: m.mineral, main: '', veins: [], hay: '' };
        if (!g.veins.includes(v)) g.veins.push(v);
        const main =
          m.items.find((i) => i.grade === 'normal') ?? m.items.find((i) => i.grade === 'single') ?? m.items[0];
        if (!g.main && main) g.main = main.item;
        map.set(m.mineral, g);
      }
    }
    for (const g of map.values()) {
      const ids = new Set<string>([g.main]);
      for (const v of g.veins)
        for (const m of v.minerals) if (m.mineral === g.mineral) m.items.forEach((i) => ids.add(i.item));
      // Металл на выходе тоже участвует в поиске: «олово» найдёт касситерит
      const chainEnd = ref_.chains[g.main]?.at(-1)?.item;
      const smelt = ref_.smelt[chainEnd ?? g.main];
      const ingot = smelt ? ingotOf(smelt.fluid, items) : null;
      if (ingot) ids.add(ingot);
      g.veins.sort((a, b) => (a.minY ?? 0) - (b.minY ?? 0));
      g.hay = nameHay([...ids], items) + ' ' + lower(smelt?.fluid);
    }
    return [...map.values()].sort((a, b) =>
      itemName(items?.byId.get(a.main), a.main).localeCompare(itemName(items?.byId.get(b.main), b.main), 'ru'),
    );
  }, [ref_, items]);

  const rocks = useMemo(() => {
    const set = new Set<string>();
    for (const v of ref_.veins) if (v.kind === 'ore') v.rocks.forEach((r) => set.add(r));
    return [...set].sort((a, b) =>
      itemName(items?.byId.get(a), a).localeCompare(itemName(items?.byId.get(b), b), 'ru'),
    );
  }, [ref_, items]);

  const [yMin, yMax] = useMemo(() => {
    const ys = ref_.veins.flatMap((v) => [v.minY ?? 0, v.maxY ?? 0]);
    return [Math.min(...ys), Math.max(...ys)];
  }, [ref_]);

  const visible = groups
    .filter((g) => showRocks || g.veins.some((v) => v.kind === 'ore'))
    .filter((g) => !matches || matches(g.hay))
    .map((g) => ({ ...g, veins: rock ? g.veins.filter((v) => v.rocks.includes(rock)) : g.veins }))
    .filter((g) => g.veins.length);
  useSearchTrack('ores', query, visible.length);

  return (
    <>
      <div className={shell.filters}>
        <ReferenceSearch query={query} onChange={setQuery} placeholder="Руда или металл: касситерит, олово, железо…" />
        <Select value={rock} onChange={(e) => setRock(e.target.value)} aria-label="Порода">
          <option value="">Любая порода</option>
          {rocks.map((r) => (
            <option key={r} value={r}>
              {itemName(items?.byId.get(r), r)}
            </option>
          ))}
        </Select>
        <label className={cx('row', 'small', styles.check)}>
          <input type="checkbox" checked={showRocks} onChange={(e) => setShowRocks(e.target.checked)} />
          Дайки и гравий
        </label>
      </div>
      <p className={cx('faint', 'small', shell.note)}>
        Редкость — в среднем одна жила на столько чанков. Высоты — Y, где может начинаться жила. Руду в этой сборке не
        плавят напрямую: путь до металла показан цепочкой.
      </p>
      {visible.length === 0 ? (
        <div className="empty">Ничего не найдено</div>
      ) : (
        <div className={shell.minerals}>
          {visible.map((g) => (
            <MineralCard key={g.mineral} group={g} ref_={ref_} items={items} yRange={[yMin, yMax]} rock={rock} />
          ))}
        </div>
      )}
    </>
  );
}

function MineralCard({
  group,
  ref_,
  items,
  yRange,
  rock,
}: {
  group: MineralGroup;
  ref_: Reference;
  items: ItemIndex | null;
  yRange: [number, number];
  rock: string;
}) {
  const chain = ref_.chains[group.main];
  const end = chain?.at(-1)?.item ?? group.main;
  const smelt = ref_.smelt[end];
  const ingot = smelt ? ingotOf(smelt.fluid, items) : null;
  const grades = group.veins[0].minerals.find((m) => m.mineral === group.mineral)?.items ?? [];
  // Руда плавится сама (без цепочки): выход металла зависит от сорта
  const direct = chain ? [] : grades.filter((i) => ref_.smelt[i.item]);

  return (
    <Card>
      <CardHead>
        <ItemIcon id={group.main} size={32} />
        <div className="grow">
          <h2>{itemName(items?.byId.get(group.main), group.main)}</h2>
          <div className={styles.grades}>
            {grades.map((i) => (
              <span key={i.item} className={styles.grade} title={itemName(items?.byId.get(i.item), i.item)}>
                <ItemIcon id={i.item} size={18} />
                {GRADE_LABEL[i.grade]}
              </span>
            ))}
          </div>
        </div>
        {smelt && (
          <div className={styles.metal} title={smelt.fluid}>
            {ingot && <ItemIcon id={ingot} size={24} />}
            <div>
              <div>{metalName(smelt.fluid, items)}</div>
              <div className="faint small">плавится при {Math.round(smelt.temp)} °C</div>
            </div>
          </div>
        )}
      </CardHead>

      {(chain || (smelt && direct.length > 0)) && (
        <div className={styles.chain} aria-label="Путь до металла">
          <ItemIcon id={group.main} size={22} />
          {(chain ?? []).map((s) => (
            <span key={s.item} className={styles.step}>
              <span className={styles.stepArrow}>
                <ArrowRight size={14} />
                <span className="faint small">{s.methods.map(methodLabel).join(' / ')}</span>
              </span>
              <ItemIcon id={s.item} size={22} />
            </span>
          ))}
          {smelt && (
            <span className={styles.step}>
              <span className={styles.stepArrow}>
                <ArrowRight size={14} />
                <span
                  className="faint small"
                  title={
                    direct.length > 1
                      ? direct.map((i) => `${GRADE_LABEL[i.grade]} — ${ref_.smelt[i.item].mb} mB`).join(', ')
                      : undefined
                  }
                >
                  нагрев {Math.round(smelt.temp)} °C,{' '}
                  {direct.length > 1 ? direct.map((i) => ref_.smelt[i.item].mb).join(' / ') : smelt.mb} mB
                </span>
              </span>
              {ingot ? <ItemIcon id={ingot} size={22} /> : <code className="small">{smelt.fluid}</code>}
            </span>
          )}
        </div>
      )}

      <div className={styles.veinsWrap}>
        <table className={styles.veins}>
          <thead>
            <tr>
              <th>Жила</th>
              <th>Высота Y</th>
              <th>Редкость</th>
              <th>Состав</th>
              <th>Размер</th>
              <th>Породы</th>
            </tr>
          </thead>
          <tbody>
            {group.veins.map((v) => (
              <tr key={v.id}>
                <td>
                  <div>{veinVariant(v)}</div>
                  <div className="faint small" title={`${v.id} · ${v.source}`}>
                    {veinTypeLabel(v.type)}
                    {v.indicator?.blocks[0] && (
                      <>
                        {' · признак '}
                        <span className={styles.indicator} title="Признак на поверхности">
                          <ItemIcon id={v.indicator.blocks[0]} size={16} />
                        </span>
                      </>
                    )}
                  </div>
                </td>
                <td>
                  <YBar min={v.minY} max={v.maxY} range={yRange} />
                </td>
                <td>{v.rarity ? `1 / ${v.rarity}` : '—'}</td>
                <td>
                  <Shares items={v.minerals.find((m) => m.mineral === group.mineral)?.items ?? []} />
                </td>
                <td>
                  {v.size ?? v.radius ?? '—'}
                  {v.density != null && <span className="faint small"> · {Math.round(v.density * 100)}%</span>}
                </td>
                <td>
                  <div className={styles.rocks}>
                    {v.rocks.map((r) => (
                      <span key={r} data-active={rock === r}>
                        <ItemIcon id={r} size={18} />
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** Доли сортов в жиле: «15 · 25 · 60» с цветом сорта */
function Shares({ items }: { items: { item: string; grade: string; share: number }[] }) {
  if (items.length <= 1) return <span className="faint">—</span>;
  return (
    <span className={styles.shares}>
      {items.map((i) => (
        <span key={i.item} data-grade={i.grade} title={GRADE_LABEL[i.grade as keyof typeof GRADE_LABEL]}>
          {i.share}%
        </span>
      ))}
    </span>
  );
}

function YBar({ min, max, range }: { min: number | null; max: number | null; range: [number, number] }) {
  if (min == null || max == null) return <span className="faint">—</span>;
  const span = range[1] - range[0] || 1;
  return (
    <div className={styles.y}>
      <span>
        {min}…{max}
      </span>
      <div className={styles.yTrack} aria-hidden>
        <div
          className={styles.yFill}
          style={{ left: `${((min - range[0]) / span) * 100}%`, width: `${((max - min) / span) * 100}%` }}
        />
      </div>
    </div>
  );
}
