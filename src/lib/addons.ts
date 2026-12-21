/**
 * Аддоны сборки — свои маленькие моды группы (исходники — каталог tfc-addons, разработка — docs/addons.md).
 * Карточки (версия, jar, кому ставить, блоки с рецептами) — закреплённый снимок каталога tfc-addons
 * (src/data/addonsCatalog.json, обновляется: node scripts/addons-index.mjs --snapshot). Перед dev/build
 * scripts/addons-index.mjs сверяет снимок с закреплённым каталогом, кладёт jar и иконки в public/addons/ и пишет
 * /addons/index.json для программы tfc (`tfc pull addons`).
 * Подробное описание — статья в Firestore guides (раздел addon, id addon-<мод>), правится на сайте как гайд.
 */
import catalog from '../data/addonsCatalog.json';

export interface AddonRecipeKey {
  item: string;
  tag?: string;
  /** Картинка из icons/ аддона — для предметов самого аддона (их нет в библиотеке предметов) */
  image?: string;
  name?: string;
}

export interface AddonBlock {
  id: string;
  name: string;
  /** Картинка «вид сверху» из icons/ аддона */
  image?: string;
  /** Сетка крафта и ключ (предмет или #тег; иконка тега — item); без type используется верстак. */
  recipe?: {
    type?: 'minecraft:crafting_shaped' | 'create:mechanical_crafting';
    pattern: string[];
    key: Record<string, AddonRecipeKey>;
    count?: number;
  };
}

/** Карточка addon.json из каталога tfc-addons */
export interface AddonCard {
  id: string;
  name: string;
  version: string;
  /** Имя jar в папке исходников (и в /addons/ на сайте) */
  jar: string;
  /** Порядок в списке */
  order: number;
  /** Куда ставит `tfc pull addons` без имён: both — и клиенту, и серверу */
  side: 'both' | 'client' | 'server';
  summary: string;
  needs: string;
  /** Файлы сборки (путь от папки версии), которые аддон заменяет: `tfc pull addons` убирает их с копией */
  replaces?: string[];
  /** Прежние id мода (переименование: ee_rectifier → ee_extras) — для ченджлогов в записях об обновлении */
  formerIds?: string[];
  /** sha256 текущего jar: из карточки каталога; сборка сайта берёт jar из кеша, сервера сборки или каталога */
  sha256?: string;
  /** Нужен хосту (встроенный сервер в его игре) — фильтр `tfc addons list --host-only`; ставится по side, как все */
  hostOnly?: boolean;
  /** Только ручная установка: на сайте и в `tfc addons` виден, обычный `tfc pull` его не ставит и не убирает */
  manual?: boolean;
  /** Не показывать в списке (диагностика): jar на сайте есть, карточки — нет */
  unlisted?: boolean;
  blocks: AddonBlock[];
}

export interface Addon extends AddonCard {
  /** Источник карточки в каталоге tfc-addons: tfc-addons/<папка> */
  source: string;
  /** Адрес jar на сайте */
  file: string;
}

interface AddonsSnapshot {
  schema: number;
  tag: string;
  repository: string;
  site: string;
  addons: Addon[];
}

const snapshot = catalog as AddonsSnapshot;

export const ADDONS: Addon[] = snapshot.addons
  .filter((a) => !a.unlisted)
  .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ru'));

export const addonById = (id: string | undefined) => ADDONS.find((a) => a.id === id);

/** Статья аддона в guides: id документа — латиница, цифры и дефис */
export const addonGuideId = (id: string) => `addon-${id.replace(/_/g, '-')}`;
export const ADDON_GUIDE_SECTION = 'addon';

/** Картинка из icons/ аддона; version — в адрес: новая версия — новая иконка, а не старая из кеша браузера */
export const addonImage = (a: Pick<Addon, 'id' | 'version'>, file: string) =>
  `/addons/icons/${a.id}/${file}?v=${a.version}`;

/** Документация по разработке аддонов — в репозитории */
export type AddonsSub = 'list' | 'guides';
export const ADDONS_SUBS: { id: AddonsSub; label: string }[] = [
  { id: 'list', label: 'Аддоны сборки' },
  { id: 'guides', label: 'Как написать свой' },
];

export const ADDONS_DEV_DOC = 'https://github.com/Jason1258t/tfc-plans/blob/main/docs/addons.md';
export const REPO_TREE = `${snapshot.repository}/tree/main/`;
