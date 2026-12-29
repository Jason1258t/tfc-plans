import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Boxes,
  FlaskConical,
  Globe2,
  Package,
  ScrollText,
  Wheat,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { SectionShell } from '@/shared/ui';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { BotanyTab } from '../tabs/BotanyTab';
import { DishesTab } from '../tabs/DishesTab';
import { MealsTab } from '../tabs/MealsTab';
import { ItemCatalogTab } from '../tabs/ItemCatalogTab';
import { RecipesPage } from '@/pages/recipes';
import { TagsPage } from '@/pages/tags';
import { useMeals, type Meals } from '@/lib/meals';
import { useItems, type ItemIndex } from '@/shared/pack-data';
import { LiquidFuelTab } from '../tabs/LiquidFuelTab';
import { GeologyTab } from '../tabs/GeologyTab';
import { MapPage } from '@/pages/map';
import { MultiblocksTab, type MultiblockSub } from '@/features/reference-tabs';
import { GuidesTab } from '../tabs/GuidesTab';
import { PowerTab } from '../tabs/PowerTab';
import { QuestsTab } from '../tabs/QuestsTab';
import { POWER_SUBS } from '@/lib/power';
import type { BotanySub } from '@/lib/botany';
import { useReference, type Reference } from '@/lib/reference';
import { OresTab } from '../tabs/OresTab';
import { FoodTab } from '../tabs/FoodTab';
import { FuelTab } from '../tabs/FuelTab';
import { MetalsTab } from '../tabs/MetalsTab';
import { cx, legacyReferenceTarget } from '@/shared/lib';
import shell from '../ReferenceShell.module.css';
import styles from './ReferencePage.module.css';

type Tab = 'world' | 'items' | 'food' | 'power' | 'multiblocks' | 'quests' | 'guides';
type WorldSub = 'ores' | 'geology' | 'map';
type ItemsSub = 'items' | 'recipes' | 'tags' | 'metals' | 'fuel' | 'liquid';
type FoodSub = 'food' | 'meals' | 'dishes' | BotanySub;
const TABS: { id: Tab; label: string; description: string; icon: LucideIcon }[] = [
  { id: 'world', label: 'Мир и ресурсы', description: 'Руды, геология и карта мира.', icon: Globe2 },
  {
    id: 'items',
    label: 'Предметы и рецепты',
    description: 'Предметы, рецепты, теги, металлы и топливо.',
    icon: Package,
  },
  {
    id: 'food',
    label: 'Еда и сельское хозяйство',
    description: 'Продукты, блюда, культуры, деревья и теплица.',
    icon: Wheat,
  },
  {
    id: 'power',
    label: 'Электричество',
    description: 'Системы энергии, сети, нагрузки и потребители.',
    icon: Zap,
  },
  {
    id: 'multiblocks',
    label: 'Мультиблоки',
    description: 'Постройка, материалы и работа машин.',
    icon: Boxes,
  },
  {
    id: 'quests',
    label: 'Квесты',
    description: 'Книга квестов сборки: главы, ветки и задачи.',
    icon: ScrollText,
  },
  {
    id: 'guides',
    label: 'Гайды',
    description: 'Статьи по энергии, логистике, добыче, мультиблокам, химии и TFC Studio.',
    icon: BookOpen,
  },
];
const REFERENCE_CARDS = [
  ...TABS.map((section) => ({ ...section, href: `/reference?tab=${section.id}` })),
  {
    label: 'Химия',
    description: 'Чан Destroy, электролиз, кислоты и полимеры.',
    icon: FlaskConical,
    href: '/reference?tab=guides&sub=chemistry',
  },
];
const MB_SUBS: MultiblockSub[] = ['build', 'materials', 'work'];
const WORLD_SUBS: { id: WorldSub; label: string }[] = [
  { id: 'ores', label: 'Руды' },
  { id: 'geology', label: 'Геология' },
  { id: 'map', label: 'Карта мира' },
];
const ITEM_SUBS: { id: ItemsSub; label: string }[] = [
  { id: 'items', label: 'Предметы' },
  { id: 'recipes', label: 'Рецепты' },
  { id: 'tags', label: 'Теги' },
  { id: 'metals', label: 'Металлы' },
  { id: 'fuel', label: 'Твёрдое топливо' },
  { id: 'liquid', label: 'Жидкое топливо' },
];
const FOOD_SUBS: { id: FoodSub; label: string }[] = [
  { id: 'food', label: 'Продукты' },
  { id: 'meals', label: 'Сборные блюда' },
  { id: 'dishes', label: 'Готовые блюда' },
  { id: 'crop', label: 'Культуры' },
  { id: 'bush', label: 'Кусты' },
  { id: 'tree', label: 'Деревья' },
  { id: 'plant', label: 'Растения' },
  { id: 'greenhouse', label: 'Теплица' },
];

/** Справочник по данным сборки: жилы руд, топливо, еда, температуры металлов */
export function ReferencePage() {
  const [params] = useSearchParams();
  const legacy = legacyReferenceTarget(params.toString());
  if (legacy) return <Navigate to={legacy} replace />;
  // Прежний адрес аддонов ведёт на их собственную страницу.
  if (params.get('tab') === 'addons') {
    const rest = new URLSearchParams(params);
    rest.delete('tab');
    return <Navigate to={`/addons${rest.size ? `?${rest}` : ''}`} replace />;
  }
  return <Reference />;
}

function Reference() {
  const [params, setParams] = useSearchParams();
  const section = TABS.find((t) => t.id === params.get('tab'));
  const tab = section?.id ?? 'world';
  const home = !section;
  const worldSub = WORLD_SUBS.find((s) => s.id === params.get('sub'))?.id ?? 'ores';
  const ref = useReference();
  const items = useItems();
  const meals = useMeals();
  const mealCount = meals
    ? meals.families.length + meals.computed.length + (meals.dynamic?.length ?? 0) + (meals.skillet ? 1 : 0)
    : 0;

  return (
    <main className={cx(shell.page, !home && tab === 'world' && worldSub === 'map' && shell.pageWide)}>
      {!home && (
        <Link to="/reference" className={styles.back}>
          <ArrowLeft size={16} aria-hidden /> Все разделы
        </Link>
      )}
      <div className={shell.head}>
        <div className="grow">
          <h1>{section?.label ?? 'Справочник'}</h1>
          <p className="faint small">
            Данные из jar сборки; еда, металлы, плавка руд и жидкости для горелки всполоха — с учётом данных KubeJS
            сборки. Остальное, что сервер переопределяет датапаком или KubeJS, здесь не видно.
          </p>
        </div>
      </div>
      {home ? (
        <ReferenceHome />
      ) : tab === 'world' ? (
        <SectionShell
          navLabel="Мир и ресурсы"
          nav={WORLD_SUBS.map((s) => (
            <button key={s.id} aria-pressed={worldSub === s.id} onClick={() => setParams({ tab: 'world', sub: s.id })}>
              <span>{s.label}</span>
            </button>
          ))}
        >
          <div className={shell.fuelMain}>
            {worldSub === 'map' ? (
              <MapPage />
            ) : ref === undefined ? (
              <div className="empty">Загружаю справочник…</div>
            ) : ref === null ? (
              <div className="empty">Справочник не собран — выполните npm run mods</div>
            ) : worldSub === 'geology' ? (
              <GeologyTab veins={ref.veins} items={items} />
            ) : (
              <OresTab key={params.get('rock') ?? ''} ref_={ref} items={items} initialRock={params.get('rock') ?? ''} />
            )}
          </div>
        </SectionShell>
      ) : tab === 'guides' ? (
        <GuidesTab
          section={params.get('sub')}
          guide={params.get('g')}
          onPlace={({ section: sub, guide: g }) =>
            setParams({ tab: 'guides', ...(sub ? { sub } : {}), ...(g ? { g } : {}) })
          }
        />
      ) : tab === 'quests' ? (
        <QuestsTab
          chapter={params.get('ch')}
          quest={params.get('quest')}
          query={params.get('find') ?? ''}
          onPlace={(p) => {
            const ch = p.chapter === undefined ? params.get('ch') : p.chapter;
            const quest = p.quest === undefined ? params.get('quest') : p.quest;
            const find = p.query === undefined ? (params.get('find') ?? '') : p.query;
            setParams(
              { tab: 'quests', ...(ch ? { ch } : {}), ...(quest ? { quest } : {}), ...(find ? { find } : {}) },
              { replace: p.query !== undefined },
            );
          }}
        />
      ) : tab === 'multiblocks' ? (
        <MultiblocksTab
          slug={params.get('mb')}
          onSlug={(mb) => {
            const sub = params.get('sub');
            setParams(
              {
                tab: 'multiblocks',
                ...(mb ? { mb } : {}),
                ...(sub && MB_SUBS.includes(sub as MultiblockSub) ? { sub } : {}),
              },
              { replace: true },
            );
          }}
          sub={MB_SUBS.includes(params.get('sub') as MultiblockSub) ? (params.get('sub') as MultiblockSub) : 'build'}
          onSub={(sub) => {
            const mb = params.get('mb');
            setParams({ tab: 'multiblocks', ...(mb ? { mb } : {}), sub }, { replace: true });
          }}
        />
      ) : tab === 'power' ? (
        <PowerTab
          sub={POWER_SUBS.find((s) => s.id === params.get('sub'))?.id ?? 'link'}
          onSub={(sub) => setParams(sub === 'link' ? { tab: 'power' } : { tab: 'power', sub }, { replace: true })}
        />
      ) : tab === 'items' ? (
        <ItemsSection
          ref_={ref}
          items={items}
          sub={ITEM_SUBS.find((s) => s.id === params.get('sub'))?.id ?? 'items'}
          onSub={(sub) => setParams(sub === 'items' ? { tab: 'items' } : { tab: 'items', sub }, { replace: true })}
          query={params.get('q') ?? ''}
          selectedId={params.get('item')}
          onQuery={(q) => {
            const next = new URLSearchParams(params);
            next.set('tab', 'items');
            next.set('sub', 'items');
            if (q) next.set('q', q);
            else next.delete('q');
            next.delete('item');
            setParams(next, { replace: true });
          }}
          onSelect={(item) => {
            const next = new URLSearchParams(params);
            next.set('tab', 'items');
            next.set('sub', 'items');
            if (item) next.set('item', item);
            else next.delete('item');
            setParams(next, { replace: true });
          }}
        />
      ) : tab === 'food' ? (
        <FoodSection
          ref_={ref}
          items={items}
          meals={meals ?? null}
          mealCount={mealCount}
          sub={FOOD_SUBS.find((s) => s.id === params.get('sub'))?.id ?? 'food'}
          onSub={(sub) => setParams(sub === 'food' ? { tab: 'food' } : { tab: 'food', sub }, { replace: true })}
          query={params.get('q') ?? ''}
        />
      ) : null}
    </main>
  );
}

function ReferenceHome() {
  return (
    <nav className={styles.sectionGrid} aria-label="Разделы справочника">
      {REFERENCE_CARDS.map((section) => (
        <Link key={section.href} to={section.href} className={styles.sectionCard}>
          <span className={styles.sectionIcon} aria-hidden>
            <section.icon size={22} strokeWidth={1.6} />
          </span>
          <span className={styles.sectionText}>
            <span className={styles.sectionTitle}>{section.label}</span>
            <span className={styles.sectionDescription}>{section.description}</span>
          </span>
          <ArrowRight className={styles.sectionArrow} size={17} aria-hidden />
        </Link>
      ))}
    </nav>
  );
}

function ItemsSection({
  ref_,
  items,
  sub,
  onSub,
  query,
  selectedId,
  onQuery,
  onSelect,
}: {
  ref_: Reference | null | undefined;
  items: ItemIndex | null;
  sub: ItemsSub;
  onSub: (sub: ItemsSub) => void;
  query: string;
  selectedId: string | null;
  onQuery: (query: string) => void;
  onSelect: (id: string | null) => void;
}) {
  return (
    <SectionShell
      navLabel="Предметы и рецепты"
      nav={ITEM_SUBS.map((s) => (
        <button key={s.id} aria-pressed={sub === s.id} onClick={() => onSub(s.id)}>
          <span>{s.label}</span>
          {s.id === 'fuel' && ref_ && <span className="faint small">{ref_.fuels.length}</span>}
          {s.id === 'liquid' && ref_?.liquid && <span className="faint small">{ref_.liquid.families.length}</span>}
        </button>
      ))}
    >
      <div className={shell.fuelMain}>
        {sub === 'recipes' ? (
          <RecipesPage embedded />
        ) : sub === 'tags' ? (
          <TagsPage embedded />
        ) : sub === 'items' ? (
          <ItemCatalogTab query={query} selectedId={selectedId} onQuery={onQuery} onSelect={onSelect} />
        ) : ref_ === undefined ? (
          <div className="empty">Загружаю справочник…</div>
        ) : ref_ === null ? (
          <div className="empty">Справочник не собран — выполните npm run mods</div>
        ) : sub === 'metals' ? (
          <MetalsTab ref_={ref_} items={items} />
        ) : sub === 'fuel' ? (
          <FuelTab fuels={ref_.fuels} items={items} />
        ) : ref_.liquid ? (
          <LiquidFuelTab families={ref_.liquid.families} items={items} />
        ) : (
          <div className="empty">Справочник собран старой версией — выполните npm run mods</div>
        )}
      </div>
    </SectionShell>
  );
}

function FoodSection({
  ref_,
  items,
  meals,
  mealCount,
  sub,
  onSub,
  query,
}: {
  ref_: Reference | null | undefined;
  items: ItemIndex | null;
  meals: Meals | null;
  mealCount: number;
  sub: FoodSub;
  onSub: (sub: FoodSub) => void;
  query: string;
}) {
  return (
    <SectionShell
      navLabel="Еда и сельское хозяйство"
      nav={FOOD_SUBS.map((s) => (
        <button key={s.id} aria-pressed={sub === s.id} onClick={() => onSub(s.id)}>
          <span>{s.label}</span>
          {s.id === 'food' && ref_ && <span className="faint small">{ref_.foods.length}</span>}
          {s.id === 'meals' && <span className="faint small">{mealCount || ''}</span>}
        </button>
      ))}
    >
      <div className={shell.fuelMain}>
        {ref_ === undefined ? (
          <div className="empty">Загружаю справочник…</div>
        ) : ref_ === null ? (
          <div className="empty">Справочник не собран — выполните npm run mods</div>
        ) : sub === 'meals' ? (
          <MealsTab items={items} foods={ref_.foods} initialQuery={query} />
        ) : sub === 'dishes' ? (
          <DishesTab items={items} foods={ref_.foods} />
        ) : sub === 'food' ? (
          <FoodTab foods={ref_.foods} items={items} meals={meals} />
        ) : (
          <BotanyTab foods={ref_.foods} sub={sub} onSub={onSub} framed={false} />
        )}
      </div>
    </SectionShell>
  );
}
