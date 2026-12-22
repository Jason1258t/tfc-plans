# Отчёт: инвентаризация сборщиков (задача #57, пункт 4)

**Задача:** #57 «Новые пакеты: сборщики текстур и моделей (подготовка к выносу рендера схем)»
**Статус:** чек-лист 3/11, пункт 4 — «Инвентаризация сборщиков: что уходит в пакеты, что остаётся на сайте»
**Ветка:** feat/ocw-57-bfb8f5f2-1, рабочая директория worktree, без коммита/ship
**Источник фактов:** исходники в worktree (scripts/mcp/resources.mjs, scripts/mcp/render.mjs, scripts/mods/block-models.mjs, scripts/mods/icons3d.mjs, scripts/mods/blocks.mjs, scripts/mcp/models/index.mjs, scripts/mods.mjs, scripts/pack-cache.mjs, scripts/mcp/data.mjs) и план-задачи #9

## 1. Что делает каждый файл/модуль: входящие и исходящие данные, зависимости

### scripts/mcp/resources.mjs — чтение ресурсов из jar

- **Что делает:** читает клиентские ресурсы сборки (блокстейты, модели, текстуры, переводы) по иерархии слоёвresourcepacks → KubeJS → папки аддонов `$TFC_ADDONS_DIR/*/src/main/resources` → jar модов → клиентские ресурсы Minecraft → NeoForge. Разрешает модель с цепочкой `parent` (сливает текстуры/элементы/display), разрешает ссылку текстуры `→ textures.<ключ>`, парсит блокстейты (variants/multipart) и загружает спрайты из атласов (`paletted_permutations`).
- **Читает:** jar модов (через `scripts/mcp/jars.mjs`: `jarToc`, `readEntry`, `jarList`), папки ресурспаков `instance/resourcepacks/`, KubeJS `instance/kubejs/<слой>/assets`, папки аддонов `TFC_ADDONS_DIR/<мод>/src/main/resources`, ресурсы Minecraft (`*-client-extra-aka-minecraft-resources.jar`), jar NeoForge platform. `data.mjs` — только константа `WORK` (корень основной копии / `TFC_PACK_ROOT`).
- **Пишет:** ничего в файлы — чистый модуль чтения, экспортирует `resourceLayers()`, `modJarsLayer()`, `platformLayers()`, `atlasSprites()`, `findResource()`, `readJsonRes()`, `loadModel()`, `resolveTexture()`, `blockstatePath()`, `texturePath()`, `modelPath()`, `resLoc()`.
- **Зависимости:** `jars.mjs` (кэш снапшота jar), `data.mjs` (WORK), `scripts/mcp/tools/kubejs.mjs` (константа KUBEJS). Не знает про сайт, MCP и KubeJS как про что-то особенное — KubeJS — просто ещё один слой.

### scripts/mcp/render.mjs — загрузка текстур и рендер модели в PNG (~1050 строк)

- **Что делает:** «движок» рендера модели в картинку без клиента: перенос `TFC_ADDONS_DIR/ee-extras-mod/art/iso.py` на Node. Загрузка текстур (включая paletted TFC), парсинг OBJ (.obj/.mtl/.obj.ie, flip_v), проекция ортография, буфер глубины, затенение граней по нормали, `display.gui`, модели item/generated (слои), multipart, отдельные загрузчики. Один генератор для MCP `model_render`/`texture_get` и для иконок аддонов. Командный запуск: `node scripts/run.mjs mcp/render.mjs <папка ресурсов> <id…> --out …`.
- **Читает:** ресурсы через `resources.mjs` (`resourceLayers`, `loadModel`, `resolveTexture`, `texturePath`, `blockstatePath`, `pickVariant`, `statePropsOf`, `readJsonRes`), `jars.mjs` (`jarList`, `readEntry`), `fluids.mjs` (`fluidLook`), `geoModels.mjs` (`geoModel`, `isGeoId`), `entityModels.mjs` (в плане задачи; в коде используется через `models/index.mjs`), `data.mjs` (`mods`), `map-png.mjs` (`encodePng`, `decodePng`).
- **Пишет:** PNG-изображения (в память / файл при CLI-запуске). В пакет `mc-item-icons` — текстуры граней, рендер иконок, реестр «рисует код» по модам.
- **Зависимости на «рисует код»:** `scripts/mcp/models/index.mjs` (реестр GROUPS по модам: `codeItemModel`, `codeBlockModel`, `expandLoader`, `flatLoader`, `objCallback`, `registryLoaders`). Экспорты: `palettedTextures`, `loadTexture`, `DRAWN_LOADERS`, `guiModel`, `modelContext`, `ieObjDrawable`, `codeModel`, `codeBlock`, `objTriangles`, `renderModel`, `renderGenerated`, `flatLoaderSpecs`, `renderFlat`, `textureImage`, `renderId`.

### scripts/mods/block-models.mjs — сборщик моделей блоков (BlockModelsFile v1)

- **Что делает:** строит `public/block-models/<ns>.json` (по namespace) и текстуры граней в `icons/`. Вход: blockstate → модели с элементами, как печёт игра. Формат: `tex` (текстуры граней), `geo` (геометрия элементов/OBJ-треугольников), `m` (модель = геометрия + текстурные слоты), `b` (блокстейты по путям: variants / multipart), `pm` (модели по пути для модов из `PARTIAL_NAMESPACES` — части Create). Блок без модели, рисуемый кодом (`m = -1`), получает грани из реестра «рисует код» иконок (`codeBlock`) → треугольники, варианты `facing × type` (сундуки).
- **Читает:** ресурсы через `resources.mjs` (`loadModel`, `readJsonRes`, `resolveTexture`, `resLoc`), текстуры через `render.mjs` (`loadTexture`, `objTriangles`), список блоков (`blockstates` — передаётся извне), частичные модели (`PARTIAL_NAMESPACES`, сейчас `create`).
- **Пишет:** `public/block-models/<ns>.json`, текстуры граней копируются/рисуются в `icons/` через `copyTexture`.
- **Зависимости:** от реестра «рисует код» — параметр `codeBlock(ns, path) → { rotate, variants } | null` (сейчас `icons3d.blockCode`). Это ключевая зависимость при выносе в пакет `mc-block-models`.

### scripts/mods/icons3d.mjs — 2D/3D иконки предметов

- **Что делает:** строит объёмные иконки предметов-блоков (модель под углом инвентаря, 4× сглаживание), в том числе модели OBJ, composite, separate_transforms, conf_sides IE; плоские предметы — текстурой; вёдра KubeJS — слоями. Кеш по хешу содержимого цепочки моделей + текстур + размера (`<cache>/icons3d/<хеш>.png` → копия в `icons/<ns>/render/<путь>.png`). Экспортирует `makeRenderer({ findAsset, outIcons, cacheDir, size }) → { render, stats, layers, blockCode }`.
- **Читает:** jar через `findAsset` (передано извне — из `mods.mjs`), слои ресурсов (`modJarsLayer()`, `platformLayers()`), текстуры и модели через `resources.mjs`, рендер/код через `render.mjs` (`DRAWN_LOADERS`, `codeBlock`, `codeModel`, `flatLoaderSpecs`, `guiModel`, `renderFlat`, `renderGenerated`, `renderModel`, `palettedTextures`), жидкости через `fluids.mjs` (`fluidLook`).
- **Пишет:** поле `g` в `items.json` (путь к иконке внутри `icons/`), PNG в `icons/<ns>/render/<путь>.png` и в кеш. Экспортирует `blockCode(ns, p)` — используется `block-models.mjs` как `codeBlock`.
- **Зависимости:** от реестра «рисует код» — импортирует `codeBlock`, `codeModel` из `render.mjs` (который тянет `scripts/mcp/models/index.mjs`).

### scripts/mods/blocks.mjs — блоки без своего предмета

- **Что делает:** строит `public/blocks.json` — блоки, у которых нет своего предмета (ремень Create, шлюз на ремне, вал, трубы в корпусе, факел на стене и т. п.), и чем их ставят (предмет из loot-таблицы). Помечает предметы-блоки (`it.b = 1`) в `items.json`.
- **Читает:** `data/` источников (`dataDirs` — в порядке загрузки, поздние перекрывают ранние), `assets/<ns>/blockstates/`, `data/<ns>/loot_table/blocks/`, библиотеку предметов `items` (из `items.json`), переводы `name(key) → {en, ru}`.
- **Пишет:** `public/blocks.json`. Побочный эффект — помечает `it.b = 1` у предметов-блоков перед записью `items.json`.
- **Зависимости:** нет от других сборщиков (принимает `items`, `dataDirs`, `parse`, `name`, `outFile` как параметры).

## 2. Что уходит в пакет mc-resources

`scripts/mcp/resources.mjs` целиком — чтение ресурсов из набора jar/папок:

- порядок слоёв (ресурспаки сборки → KubeJS → папки аддонов `$TFC_ADDONS_DIR/*/src/main/resources` → jar модов → клиентские ресурсы Minecraft → NeoForge), первый слой где файл есть побеждает;
- блокстейты, модели с наследованием `parent`, разрешение текстур (`#ключ` → `textures.<ключ>`, прямая ResourceLocation неразрешима);
- спрайты атласов (`paletted_permutations`), paletted-текстуры TFC, загрузка PNG/OBJ (последнее через `render.mjs`, но ресурсы — тут);
- API без знания про сайт, MCP и KubeJS: KubeJS assets — обычный источник в списке слоёв.

Уходит в `mc-resources` как один пакет. На сайте и MCP нужны лишь адаптеры поверх него (`findAsset`, `layers`). Не уходит: остальная логика `render.mjs` (она — рендер, а не ресурсы).

## 3. Что уходит в пакет mc-block-models

`scripts/mods/block-models.mjs` целиком — сборщик `BlockModelsFile` (+ `parts`/`pm` для заданных модов) + папка текстур в раскладке `urlSource`:

- `public/block-models/<ns>.json`, текстуры граней в `icons/` (раскладка `urlSource` — настраиваемая функция путь → URL);
- блоки без модели, рисуемые кодом (сундуки) через `codeBlock` → треугольники, варианты `facing × type`.

**Зависимость от реестра «рисует код»:** сборщик принимает `codeBlock(ns, path)` как параметр. Решение (п. 6) — оставить параметром `codeBlock` (пакеты независимые), не выделять отдельный `mc-code-models`.

## 4. Что уходит в пакет mc-item-icons

`scripts/mods/icons3d.mjs` + `scripts/mcp/render.mjs` + `scripts/mcp/models/`:

- 2D/3D иконки предметов (текстурой / объёмной моделью под углом инвентаря / слоями вёдер KubeJS);
- реестр «рисует код» по модам (модуль на мод в `scripts/mcp/models/`): предметы `builtin/entity` (сундуки, головы, рюкзаки), жидкости, entity-модели, загрузчики (composite, конвейеры IE, отдельные_transforms, conf_sides);
- `block(id)` — те же грани для блока в схемах (сундуки, ящики Functional Storage, барометр Create Submarine), поворот по `facing` — у сборщика блок-моделей;
- MCP `model_render`/`texture_get` через пакет; `items.json` и выборка PNG совпадают со старым выходом.

## 5. Что остаётся на сайте

- **Пути `public/`:** `items.json`, `blocks.json`, `block-models/<ns>.json`, `icons/` (текстуры граней + иконки), `recipes.json`, `reference.json`, `tags.json`, `block-colors.json`, `botany.json`, `meals.json`, `power.json`, `multiblocks.json`, `pack-manifest.json`, `geo.json` и т. д. — остаются на сайте, их загрузка в браузер остаётся как есть.
- **Загрузка данных в браузер:** 사이т тянет JSON из `public/` через `src/shared/pack-data/` (items.ts, recipes.ts, tags.ts, reference.ts, meals.ts) — React + fetch. MCP (`scripts/mcp/data.mjs`) повторяет ту же логику слияния (моды + KubeJS) без React/fetch, читая `public/` с кэшем по mtime.
- **Рендер движка:** `blockModels.ts`, `schematicMesh.ts`, `SchematicLayers.tsx` — берут модели через `AssetSource` (`urlSource` → `base/block-models/<ns>.json`, `base/textures/<ns>/<path>.png`), текстуры — через `textureUrl(path) → /icons/<path>.png`. Движок не знает про jar и MCP; текстурные граней остаются в `icons/` (пункт 3 чек-листа: `textureUrl` настраиваемый).
- **Ресурсы_mods на сайт не попадают:** jar mods и кэш снапшота (`.cache`, `pack-cache`) вне репозитория; на сайт данные попадают только через сервер сборки (pack server `tfc publish`).

## 6. Решение по реестру «рисует код»

**Выбрано: параметр `codeBlock` (проще, пакеты независимые), а не отдельный пакет `mc-code-models`.**

Обоснование:

- Реестр нужен только в двух местах: сборщик иконок (`icons3d.mjs` — `codeBlock` для сундуков, `codeModel` для 3D иконок) и сборщик блок-моделей (`block-models.mjs` — `codeBlock` для блоков без модели, рисуемых кодом).
- Параметр `codeBlock(ns, path)` при вызове `writeBlockModels` сохраняет пакеты независимыми: `mc-block-models` не зависит от `mc-code-models` во время компиляции/сборки, порядок пакетов не важен.
- Выделение в `mc-code-models` создало бы лишнюю межпакетную зависимость и усложнило бы публикацию (пакеты в отдельных репо, публикация — шаг пользователя).
- План-задачи #9 (п. «Пакеты») явно оставляет решение на шаге инвентаризации и отмечает, что «параметр проще и сохраняет пакеты независимыми».

## 7. Что остаётся в scripts/mods.mjs (оркестратор), data.mjs, кэш снапшота, pack-cache, PACK_MODS

**scripts/mods.mjs (оркестратор `buildMods`) — остаётся на сайте / сервере сборки:**

- вызывает все подсборщики: `manifest`, `geo`, `reference`, `tags`, `blocks`, `block-colors`, `botany`, `meals`, `cuisine`, `power`, `multiblocks`, `icons3d`, `block-models`, `visibility`, `runtime-recipes`, `writeGeo`, `writeManifest`;
- готовит vanilla (client.jar Mojang + ru_ru), jar модов (включая вложенные jar-in-jar), ресурспаки и KubeJS как слои поверх jar;
- пишет `public/items.json`, `public/recipes.json`, `public/block-models/`, `public/icons/`, `public/blocks.json`, `public/block-colors.json`, `public/reference.json`, `public/tags.json`, `public/botany.json`, `public/meals.json`, `public/power.json`, `public/multiblocks.json`, `public/pack-manifest.json`;
- кеширует распакованные jar по имени+размеру+дате (`.done-v24`), подпись прошлой сборки `items-signature.json`, защита от сборки без модов (`assertModsPresent`, `TFC_ALLOW_NO_MODS`).
- Не уходит в пакеты: это Node-скрипт сайта/сервера сборки, он знает про `public/`, `icons/`, `pack-manifest`.

**data.mjs (MCP, scripts/mcp/) — остаётся на MCP:**

- данные сайта из `public/` (items, recipes, tags, reference, meals) с кэшем по mtime, слияние как на сайте (моды + KubeJS), фильтры KubeJS и входы/выходы рецепта через `@tfc/core`.
- Читает `PACK_MODS` из `pack-cache.mjs` для `mods()`. Не пишет в `public/`.

**Кэш снапшота (`.cache`, scripts/pack-cache.mjs) — остаётся вне репозитория:**

- `PACK_CACHE = ~/.cache/tfc-plans/pack` (`TFC_PACK_CACHE`), `PACK_MODS = <PACK_CACHE>/mods` (`TFC_MODS_DIR`).
- Класть `npm run pack:fetch` (с сервера сборки): папка версии как есть — `mods/`, `config/`, `kubejs/…`.
- Читают MCP `tfc-pack` (jar-инструменты), `npm run mods`, `libs.sh` аддонов (`$TFC_ADDONS_DIR/*`). На сайт и `npm run dev` jar не нужны — данные модов собирает и выкладывает сервер сборки.
- Не коммитится, не в репозитории, одна копия на все git worktree и машину.

**PACK_MODS — остаётся:** путь к папке jar сборки (`process.env.TFC_MODS_DIR ?? path.join(PACK_CACHE, 'mods')`). Используется `mods.mjs` (`DEFAULT_MODS = PACK_MODS`) и `data.mjs` (`MODS = PACK_MODS`).

## Итог

| Компонент                                        | Куда уходит                                                                   | Что остаётся                                  |
| ------------------------------------------------ | ----------------------------------------------------------------------------- | --------------------------------------------- |
| `scripts/mcp/resources.mjs`                      | `mc-resources` (часть чтения jar/папок)                                       | —                                             |
| `scripts/mcp/render.mjs` + `scripts/mcp/models/` | `mc-item-icons` (рендер иконок + реестр «рисует код»)                         | —                                             |
| `scripts/mods/icons3d.mjs`                       | `mc-item-icons` (2D/3D иконки, `blockCode`)                                   | —                                             |
| `scripts/mods/block-models.mjs`                  | `mc-block-models` (BlockModelsFile + текстуры граней, `codeBlock` параметром) | —                                             |
| `scripts/mods/blocks.mjs`                        | —                                                                             | на сайте/сервер сборки → `public/blocks.json` |
| `scripts/mods.mjs`                               | —                                                                             | оркестратор на сайте/сервер сборки (не пакет) |
| `scripts/mcp/data.mjs`                           | —                                                                             | MCP, чтение `public/`                         |
| `.cache` / `pack-cache` / `PACK_MODS`            | —                                                                             | вне репозитория, данные на сайт не попадают   |

Отчёт зафиксирован: файл `docs/ocw-57-inventory.md` в worktree + `dev_note` задачи #57 (пункт 4 чек-листа).
