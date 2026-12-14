import { useEffect, useState } from 'react';

/** Запись библиотеки предметов (см. scripts/mods.mjs) */
export interface McItem {
  /** id: tfc:metal/ingot/copper */
  i: string;
  /** Имя en_us */
  e: string;
  /** Имя ru_ru (если отличается) */
  r?: string;
  /** Путь текстуры внутри /icons без .png (иконка плоских предметов; у блоков — грань для 3D-кубов) */
  t?: string;
  /** Объёмная иконка модели, как в инвентаре (icons/<ns>/render/…, scripts/mods/icons3d.mjs) — у предметов-блоков */
  g?: string;
  /** Скрыт: в игре его не видно (мод выключает или прячет из JEI) — причина; в поиске и списках не показывается */
  h?: string;
  /** Это ещё и блок (есть blockstate) — его можно ставить в схему; у механического ремня-предмета нет */
  b?: 1;
}

/** Блок без своего предмета (scripts/mods/blocks.mjs): ремень Create, шлюз на ремне, факел на стене… */
export interface McBlock {
  i: string;
  e: string;
  r?: string;
  /** Предметы из таблицы добычи блока — ими его и ставят (create:belt ← create:belt_connector) */
  d?: string[];
}

export interface ItemIndex {
  list: McItem[];
  byId: Map<string, McItem>;
  /** Блоки сборки, у которых нет одноимённого предмета */
  blocks: Map<string, McBlock>;
  /** В данных есть пометки «блок» (b) — старые данные сборки без них: проверку «это блок» не делаем */
  blockInfo: boolean;
}

let indexPromise: Promise<ItemIndex> | null = null;
let loaded: ItemIndex | null = null;

const fetchList = <T = McItem>(name: string): Promise<T[]> =>
  fetch(`${import.meta.env.BASE_URL}${name}`)
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => []);

export function loadItems(): Promise<ItemIndex> {
  // kubejs-items.json — предметы, которые сборка регистрирует скриптами KubeJS (scripts/kubejs.mjs); в jar их нет
  // blocks.json — блоки без предмета (scripts/mods/blocks.mjs): без них схемы Create наполовину «нет в сборке»
  indexPromise ??= Promise.all([
    fetchList('items.json'),
    fetchList('kubejs-items.json'),
    fetchList<McBlock>('blocks.json'),
  ]).then(([mods, kjs, blocks]) => {
    const have = new Set(mods.map((it) => it.i));
    // Подавляем «технические» предметы
    const list = [...mods, ...kjs.filter((it) => !have.has(it.i))].filter((it) => it.i !== 'minecraft:air');
    const byId = new Map(list.map((it) => [it.i, it]));
    loaded = {
      list,
      byId,
      blocks: new Map(blocks.filter((b) => !byId.has(b.i)).map((b) => [b.i, b])),
      blockInfo: mods.some((it) => it.b),
    };
    // Свои предметы KubeJS: блок это или нет, разборщик не знает — не запрещаем
    if (loaded.blockInfo) for (const it of kjs) if (byId.get(it.i) === it) it.b = 1;
    return loaded;
  });
  return indexPromise;
}

export function useItems(): ItemIndex | null {
  const [idx, setIdx] = useState(loaded);
  useEffect(() => {
    if (!idx) loadItems().then(setIdx);
  }, [idx]);
  return idx;
}

/** Синхронный доступ к уже загруженному индексу (null до загрузки). Для модульного источника ассетов. */
export function getItems(): ItemIndex | null {
  return loaded;
}

/** id есть в сборке — предмет или блок без предмета (в схему такой id писать можно) */
export const inPack = (idx: ItemIndex | null | undefined, id: string) =>
  !!idx && (idx.byId.has(id) || idx.blocks.has(id));

/**
 * Можно поставить в схему: блок без предмета или предмет, который ещё и блок. Механический ремень (предмет
 * create:belt_connector) — не блок: в схеме он превращается в пустоту, ставить надо create:belt.
 */
export const isBlock = (idx: ItemIndex | null | undefined, id: string) =>
  !!idx && (idx.blocks.has(id) || (idx.byId.has(id) && (!idx.blockInfo || !!idx.byId.get(id)!.b)));

/** Предмет, которым ставят блок: сам блок-предмет или предмет из добычи блока без предмета */
export function placedBy(idx: ItemIndex | null | undefined, id: string): McItem | undefined {
  const it = idx?.byId.get(id);
  if (it || !idx) return it;
  const d = idx.blocks.get(id)?.d?.[0];
  return d ? idx.byId.get(d) : undefined;
}

/**
 * Запись для показа блока схемы: предмет с тем же id, а у блока без предмета — его имя с иконкой предмета,
 * которым его ставят (ремень → иконка механического ремня).
 */
export function blockEntry(idx: ItemIndex | null | undefined, id: string): McItem | undefined {
  const it = idx?.byId.get(id);
  if (it || !idx) return it;
  const b = idx.blocks.get(id);
  if (!b) return undefined;
  const by = placedBy(idx, id);
  return { ...(by ? { t: by.t, g: by.g } : {}), i: b.i, e: b.e, ...(b.r ? { r: b.r } : {}) };
}

export const itemName = (it: McItem | undefined, fallbackId?: string) => (it ? (it.r ?? it.e) : (fallbackId ?? '?'));

/** Иконки из jar лежат в /icons, иконки своих предметов сборки («@kubejs/…») — в /icons-kubejs */
export const textureUrl = (path: string) =>
  path.startsWith('@kubejs/')
    ? `${import.meta.env.BASE_URL}icons-kubejs/${path.slice(8)}.png`
    : `${import.meta.env.BASE_URL}icons/${path}.png`;

/** Текстура предмета — для граней кубов (мультиблоки, схемы) */
export const iconUrl = (it: McItem | undefined) => (it?.t ? textureUrl(it.t) : null);

/** Иконка как в инвентаре: нарисованная модель, а нет её — текстура. smooth — уже сглажена, не pixelated */
export const guiIcon = (it: McItem | undefined) =>
  it?.g ? { url: textureUrl(it.g), smooth: true } : it?.t ? { url: textureUrl(it.t), smooth: false } : null;

/**
 * Блок в схеме сверху (редактор слоёв). Плоская текстура — только у целого куба со своей текстурой (камень,
 * кирпичи). Блок другой формы (ступеньки, плита, шлюз, сундук) или с чужой текстурой (у угловой передачи Create
 * текстура вала, у вала в корпусе — корпуса) — нарисованная модель, иначе не понять, что это за блок.
 */
export function blockIcon(it: McItem | undefined, fullCube: boolean) {
  if (!it?.t) return guiIcon(it);
  const [ns, path = ''] = it.i.split(':');
  const own = `${ns}/block/${path}`;
  const ownTexture = it.t === own || it.t.startsWith(`${own}_`);
  return it.g && (!fullCube || !ownTexture) ? guiIcon(it) : { url: textureUrl(it.t), smooth: false };
}

const norm = (s: string) => s.toLowerCase().replaceAll('ё', 'е');

/**
 * Поиск по русскому/английскому имени и id. Каждое слово запроса должно найтись.
 * Ранжирование: начало имени > начало слова > вхождение; предметы TFC выше ванили
 * (в TFC многие ванильные предметы не используются).
 */
export function searchItems(idx: ItemIndex, query: string, limit = 30): McItem[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: { it: McItem; score: number }[] = [];
  for (const it of idx.list) {
    if (it.h) continue;
    const ru = norm(it.r ?? '');
    const en = norm(it.e);
    const id = it.i;
    let score = 0;
    let ok = true;
    for (const w of words) {
      const hay = [ru, en, id];
      let best = -1;
      for (const h of hay) {
        const pos = h.indexOf(w);
        if (pos === -1) continue;
        const s = pos === 0 ? 30 : /[\s/:_]/.test(h[pos - 1]) ? 20 : 8;
        best = Math.max(best, s);
      }
      if (best < 0) {
        ok = false;
        break;
      }
      score += best;
    }
    if (!ok) continue;
    if (!id.startsWith('minecraft:')) score += 6;
    // Короткие имена обычно «базовые» предметы — поднимаем их
    score -= (it.r ?? it.e).length / 10;
    scored.push({ it, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.it);
}

/** Лучшее совпадение для свободного названия (используется при разборе ответа Gemini) */
export function matchItem(idx: ItemIndex, name: string): McItem | undefined {
  const exact = idx.list.find((it) => !it.h && (norm(it.r ?? '') === norm(name) || norm(it.e) === norm(name)));
  return exact ?? searchItems(idx, name, 1)[0];
}
