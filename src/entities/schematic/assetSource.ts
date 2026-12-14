/**
 * Источник ассетов для рендера схем: модели блоков, текстуры, сведения о блоках и окраска.
 * Движок рендера не знает, откуда берутся данные — urlSource (статика) и cachedSource —
 * две реализации; engine работает только с интерфейсом.
 *
 * Для сайта DOM API допустим (TextureImage — HTMLImageElement | ImageBitmap | …).
 */

import type { BlockModelsFile } from '@tfc/core/blockModelsFile';

export type TextureImage = HTMLImageElement | ImageBitmap | HTMLCanvasElement | OffscreenCanvas;

export interface BlockInfo {
  name?: string;
  item?: string;
  icon?: string;
  textures?: { side?: string; top?: string };
}

/** Источник ассетов: модели, текстуры, информация о блоке, окраска. */
export interface AssetSource {
  /** Файл моделей блоков пространства имён или null, если не найден. */
  models(namespace: string): Promise<BlockModelsFile | null>;
  /** Текстура по пути (ключ tex файла моделей) или null. */
  texture(path: string): Promise<TextureImage | null>;
  /** Сведения о блоке (имя, предмет, иконка, текстуры граней) — опционально. */
  blockInfo?(id: string): BlockInfo | undefined;
  /** Окраска граней по tintindex: число ARGB или undefined. */
  tint?(id: string, props: ReadonlyMap<string, string>, tintIndex: number): number | undefined;
}

/** Функция загрузки текстуры: путь → TextureImage | null (DOM: new Image()). */
type LoadTexture = (path: string) => Promise<TextureImage | null>;

/** Функция загрузки файла моделей: namespace → BlockModelsFile | null. */
type LoadModels = (namespace: string) => Promise<BlockModelsFile | null>;

/** Опции urlSource: настройка адреса текстуры. */
export interface UrlSourceOptions {
  /** Путь к текстуре: ключ tex → URL. По умолчанию ${base}/textures/<path>.png. */
  textureUrl?: (path: string) => string;
}

/** Статический источник по раскладке base/block-models/<ns>.json. Текстуры — по
 *  base/textures/<path>.png, либо через опциональную textureUrl(path) (например, /icons/<path>.png). */
export function urlSource(base: string, options?: UrlSourceOptions): AssetSource {
  const modelsCache = new Map<string, Promise<BlockModelsFile | null>>();
  const textureCache = new Map<string, Promise<TextureImage | null>>();

  const loadModels: LoadModels = (namespace) => {
    let p = modelsCache.get(namespace);
    if (!p) {
      p = fetch(`${base.replace(/\/$/, '')}/block-models/${namespace}.json`)
        .then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r.json() : null))
        .catch(() => null)
        .then((f: unknown) => (isBlockModelsFile(f) ? f : null));
      modelsCache.set(namespace, p);
    }
    return p;
  };

  const loadTexture: LoadTexture = (path) => {
    let p = textureCache.get(path);
    if (!p) {
      p = new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = options?.textureUrl?.(path) ?? `${base.replace(/\/$/, '')}/textures/${path}.png`;
      });
      textureCache.set(path, p);
    }
    return p;
  };

  return { models: loadModels, texture: loadTexture };
}

/** Модульный источник по умолчанию — один на весь сайт. Настраивается из сайта (setDefaultSource). */
let defaultSource: AssetSource | undefined;

/** Установить общий источник (вызывается сайтом один раз при инициализации). */
export function setDefaultSource(src: AssetSource) {
  defaultSource = src;
}

/** Общий источник. Не опционален в сигнатурах движка — вызывающий должен сначала задать setDefaultSource. */
export function getDefaultSource(): AssetSource {
  if (!defaultSource) throw new Error('AssetSource не задан: вызовите setDefaultSource перед рендером');
  return defaultSource;
}

/** Обёртка над другим источником: кэширует промисы, не грузит одну текстуру дважды. */
export function cachedSource(src: AssetSource): AssetSource {
  const modelsCache = new Map<string, Promise<BlockModelsFile | null>>();
  const textureCache = new Map<string, Promise<TextureImage | null>>();

  return {
    models: (namespace) => {
      let p = modelsCache.get(namespace);
      if (!p) {
        p = src.models(namespace);
        modelsCache.set(namespace, p);
      }
      return p;
    },
    texture: (path) => {
      let p = textureCache.get(path);
      if (!p) {
        p = src.texture(path);
        textureCache.set(path, p);
      }
      return p;
    },
    blockInfo: src.blockInfo,
    tint: src.tint,
  };
}

function isBlockModelsFile(f: unknown): f is BlockModelsFile {
  const obj = f as { format?: unknown; v?: unknown; tex?: unknown; geo?: unknown; m?: unknown; b?: unknown };
  return (
    typeof obj === 'object' &&
    obj !== null &&
    (obj.format === 1 || obj.v === 1) &&
    Array.isArray(obj.tex) &&
    Array.isArray(obj.geo) &&
    Array.isArray(obj.m) &&
    typeof obj.b === 'object' &&
    obj.b !== null
  );
}
