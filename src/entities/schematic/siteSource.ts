/**
 * Сайтовый источник ассетов: одна точка настройки для блокModels, schematicMesh и SchematicLayers.
 * Создаётся из urlSource(база сайта) + кэширующей обёртки, blockInfo и tint — по правилам сайта.
 *
 * blockInfo(id): имя (en/ru), предмет и иконка (g/t) — из items.json/blocks.json;
 * текстуры side/top — блочные пути (как texturesOf), загружаются через texture() → /icons/<path>.png
 * (текстуры граней лежат в icons/ вместе с иконками предметов, раскладка не меняется).
 * tint(id, props, tintIndex): вода/редстоун/трава — как tintOf в schematicMesh.
 */

import type { AssetSource } from './assetSource';
import { urlSource, cachedSource, setDefaultSource } from './assetSource';
import type { ItemIndex } from '@/shared/pack-data';
import { getItems, blockEntry, itemName, placedBy, textureUrl } from '@/shared/pack-data';

/** Пути текстур, которые точно лежат в /icons (все t из библиотеки предметов) */
let knownTextures: Set<string> | null = null;
const known = (items: ItemIndex) =>
  (knownTextures ??= new Set(items.list.map((i) => i.t).filter((t): t is string => !!t)));

/** Блочные текстуры стороны/верха для id (без источника — для blockInfo сайта). */
function blockTextures(items: ItemIndex | null, id: string): { side?: string; top?: string } {
  if (!items) return {};
  const it = blockEntry(items, id);
  const t = placedBy(items, id)?.t ?? it?.t;
  const pick = (...c: (string | undefined)[]) => c.find((x): x is string => !!x && known(items).has(x)) ?? undefined;
  const [ns, path = ''] = id.split(':');
  const block = `${ns}/block/${path}`;
  const side = pick(t?.includes('/block/') ? t : undefined, block, `${block}_side`, t);
  const top = pick(`${block}_top`, `${block}_end`, side);
  return { ...(side ? { side } : {}), ...(top ? { top } : {}) };
}

/** Окраска граней по tintindex (как tintOf в schematicMesh): вода — синим, редстоун — красным, трава — зелёным. */
function tintOf(id: string): [number, number, number] {
  return /water/.test(id) ? [0.25, 0.42, 0.9] : /redstone/.test(id) ? [0.9, 0.2, 0.15] : [0.55, 0.8, 0.4];
}

const base = import.meta.env.BASE_URL.replace(/\/$/, '');
const staticSource = urlSource(`${base}`, { textureUrl }); // models → /block-models/<ns>.json, textures → /icons/<path>.png
const src = cachedSource(staticSource);

/** Сайтовый AssetSource. blockInfo/textures — из items; tint — свои правила. */
export function siteSource(): AssetSource {
  return {
    models: src.models,
    texture: src.texture,
    blockInfo: (id) => {
      const items = getItems();
      const it = items ? blockEntry(items, id) : undefined;
      const textures = blockTextures(items, id);
      const icon = it?.g ?? it?.t;
      return {
        ...(it ? { name: itemName(it), item: it.i } : {}),
        ...(icon ? { icon } : {}),
        ...(Object.keys(textures).length ? { textures } : {}),
      };
    },
    tint: (_id, _props, tintIndex) => {
      const id = _id;
      const t = tintOf(id);
      // tintIndex 0 — окраска грани (трава/листва/вода/редстоун). Прочие индексы — без окраски.
      // ARGB число, как ожидает интерфейс AssetSource.tint.
      const argb = 0xff000000 | (Math.round(t[0] * 255) << 16) | (Math.round(t[1] * 255) << 8) | Math.round(t[2] * 255);
      return tintIndex === 0 ? argb : undefined;
    },
  };
}

/** Экземпляр сайтового источника — модульная точка настройки (один на приложение). */
let instance: AssetSource | undefined;
export function getSiteSource(): AssetSource {
  if (!instance) instance = siteSource();
  return instance;
}

/** Переопределить модульный источник (для тестов/иной раскладки). */
export function setSiteSource(s: AssetSource) {
  instance = s;
}

// Один источник на весь сайт: все движковые модули без явного source берут его.
// Задаётся один раз при инициализации приложения (src/app/App.tsx), до любого рендера схем.
export { setDefaultSource };
