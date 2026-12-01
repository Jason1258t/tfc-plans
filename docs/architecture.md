# Architecture: code map, data pipeline, Firestore

Agent reference, read on demand (linked from AGENTS.md). Data-builder rules — also in `scripts/AGENTS.md`.

## Commands

```bash
npm run mods          # rebuild mod data from the pack jars (snapshot cache; slow, cache in .cache/) — normally the pack server does it
npm run serverconfig -- <zip|folder>             # server configs (TOML and <mod>.json5) → Firestore config
npm run kubejs -- <zip|folder> [--layer world]   # KubeJS scripts → public/kubejs.json, own items → kubejs-items.json (npm run dev replaces them with the snapshot's parse unless TFC_KEEP_MODS=1)
npm run world -- <world|world/data|tfc_calendar.dat|zip>  # world save → Firestore config (scope world)
npm run pack -- <version folder|zip> [--world …] [--only …] [--out …] [--dry-run]  # all of the above + instance/sources.json
npm run guides -- pull <folder> | push <file.md|folder>   # guides ↔ Markdown files (author — TFC_NICK)
npm run pack:fetch [-- --kubejs] [--data|--data-only]     # current pack from the pack server → ~/.cache/tfc-plans/pack (and data)
npm run pack:publish -- <data folder> --dry-run           # what would be published (Hosting diff, config, packUpdates)
npm run freshness [-- --if-older 6h --soft]              # mod freshness (Modrinth + CurseForge) → public/pack-freshness.json
npm run agent:docs                                  # size of every agent file against its budget; journal in docs/state (--ci: budgets only)
npm run agents:sync                                 # validate agents/*.md and copy them to .zcode/agents and .claude/agents (--check: CI)
npm run boundaries                                  # package boundaries: no ../other-package imports, dependencies declared per package
npm run stand:smoke                                 # stand regression without Minecraft or SSH (CI)
npm run stand-queue -- submit|wait|list|log|cancel    # the stand queue on test1a (usually through MCP stand_submit / stand_wait)
npm run client-stand -- prepare|run|clean            # full Minecraft client with the pack on a virtual display (via the queue: MCP pack_client)
npm run addon-stand -- run|result|scenes             # addon acceptance on the full pack (via MCP: addon_stand)
```

Stands — which tool for which check: [state/stand.md](state/stand.md).

Pack data on Hosting (`scripts/data-roots.mjs`) is published only by the pack server (`publish-data.mjs`, which also runs
`pack-release.mjs`); both build a fresh Hosting version (`hosting-rest.mjs`: `createVersion` + `populateFiles` of
all paths, the other side's files carried over by hash, list check before FINALIZED — never `versions:clone`, which
lost 47 site files on 2026-10-23); `npm run deploy:site` (`deploy-site.mjs`) keeps it from the live release; plain
`firebase deploy --only hosting` is blocked by predeploy (`ALLOW_FULL_HOSTING_DEPLOY=1`). `prebuild`/`predev` run `freshness.mjs
--if-older 6h --soft` (network or key problems only warn). `CURSE_FORGE_API_KEY` in `.env.local` (no `VITE_` — never
in the bundle).

## Packages (npm workspaces)

Table of packages — AGENTS.md. Each has its own `package.json` (own dependencies) and may later become its own repo
(`git subtree split --prefix=<folder>`, as was done for addons; the stand core `packages/minecraft-stand` is the next — #430).

- Another package's code — only as `@tfc/<package>/<module>`, by `exports` in its `package.json`: core `./src/*.ts`,
  scripts `./*.mjs`, cli and pack-server `./lib/*.mjs`, minecraft-stand `./*.mjs` (it has no `AGENTS.md` yet — its README,
  INSTALL and MIGRATION are its docs). A new external dependency goes into the `package.json` of the
  package that imports it (the site's — the root one).
- Check: `npm run boundaries` (`scripts/repo-boundaries.mjs`; also run by CI and the `ship` tool).
- A deliberate exception — comment `граница-ок: <почему>` on or above the import line (now: pack-server `worker.mjs` →
  scripts, file-server `auth.mjs` → pack-server; both because the servers are installed on the VPS by copying a folder,
  without npm).

## Data: where it comes from

Scripts are organised **by the source they parse**, not by site section: `scripts/mods.mjs` (+ parts in
`scripts/mods/`) — `mods/`; `scripts/serverconfig.mjs` — configs (`config/`, `serverconfig/`); `scripts/kubejs.mjs` —
`kubejs/`; `scripts/quests.mjs` — `config/ftbquests/quests` (FTB Quests book); `scripts/world.mjs` — world save. A new site section = a new part in `scripts/mods/`, not a new command. Old
`npm run items` / `config` are aliases.

The site is a static SPA. All "pack knowledge" is built locally by scripts and deployed as static files from `public/`
(not in git); live data is in Firestore.

| Source (not in git)                                                                                                       | Script                                                                                                                                 | Output                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pack jars — snapshot cache `~/.cache/tfc-plans/pack/mods/*.jar` (+ nested mods listed in `META-INF/jarjar/metadata.json`) | `mods.mjs` (+ `reference`, `manifest`, `geo`, `tags`, `botany`, `meals`, `cuisine`, `power`, `multiblocks`, `icons3d`, `block-models`) | `public/items.json` (`b` — also a block), `blocks.json` (blocks without an item + item from their loot, `mods/blocks.mjs`), `block-models/<ns>.json` (block models for schematics; `pm` — Create part models drawn by code), `icons/` (+ `icons/<ns>/render/` — 3D block icons; face textures of block models), `recipes.json`, `reference.json`, `pack-manifest.json`, `geo.json`, `geo/`, `tags.json`, `botany.json`, `meals.json`, `power.json`, `multiblocks.json`, `multiblocks/` |
| `instance/kubejs/<layer>/`                                                                                                | `kubejs.mjs`                                                                                                                           | `public/kubejs.json`, `kubejs-items.json`, `icons-kubejs/` (pack items from startup_scripts + assets), `kubejs-data.json` (food and skillet from `kubejs/data` — the site replaces mod data with them)                                                                                                                                                                                                                                                                                 |
| `config/ftbquests/quests/` (snapshot)                                                                                     | `quests.mjs` (part `quests` of `npm run pack`; SNBT — `@tfc/core/snbt`, model — `@tfc/core/ftbQuests`)                                 | `public/quests.json` — groups, chapters, quests (x/y, dependencies, tasks, rewards, Russian texts with English fallback) for «Справочник → Квесты»                                                                                                                                                                                                                                                                                                                                     |
| world save (`<world>/data/`)                                                                                              | `world.mjs`                                                                                                                            | Firestore `config/world__{file}` — TFC calendar (month length set by command)                                                                                                                                                                                                                                                                                                                                                                                                          |
| server config zip/folder                                                                                                  | `serverconfig.mjs`                                                                                                                     | Firestore `config/{scope}__{path}`                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| manifest diff at publish                                                                                                  | `pack-release.mjs` (from `publish-data.mjs` on the pack server)                                                                        | Firestore `packUpdates/{id}`                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| manifest + Modrinth/CurseForge                                                                                            | `freshness.mjs` (prebuild) + `packages/core/src/freshness.ts`                                                                          | `public/pack-freshness.json`                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

- Scripts write Firestore via REST as `firebase login` or a service key (`GOOGLE_APPLICATION_CREDENTIALS`)
  (`scripts/firestore-rest.mjs`); rules don't apply. Same way is handy to read the DB from node.

## Firestore

Collections: `tasks`, `groups`, `artifacts`, `files` (+`chunks`, package `firestore-files`), `datapacks`,
`kubejsScripts`, `schematics`, `recipeHints`, `guides` (+`revisions`), `packUpdates`, `settings/world`, `config`,
`configChanges` (agent config edits; closed to the site), `onboarding/{uid}`, `replaceFavorites`. Fields — README,
«Модель данных».

- No real auth: anonymous sign-in + nick cookie. Rules check data shape and `nick(...)`, not ownership.
- `config` and creating `packUpdates` are closed to the site — only scripts write them.
- The `files` block in `firestore.rules` is generated: `npm run rules:files`, don't edit between the markers.
- Shared CRUD — `src/shared/api/store.ts` (`createCollectionStore<T, N>('collection')`), with a localStorage fallback
  without Firebase. It knows nothing about entities: the collections themselves are created by their entity
  (`src/entities/<x>/store.ts`).
- Page state lives in entity Zustand stores (`useTasks()`, `useGroups()`, `useArtifacts()`, `useFiles()`,
  `useUsers()`). `shared/api/liveList.ts` starts one source on the first hook/imperative subscriber and stops it
  after the last one. A microtask grace period avoids reconnecting during StrictMode or a same-commit handoff;
  stale callbacks are ignored. Selectors and `getState` retain their usual behavior; reading the cache does not
  subscribe. The last snapshot remains cached between visits, with per-list `loading` and `error`.
- `src/app/model/startData.ts` only records presence after choosing/changing a nick. The nick lives in
  `entities/user/nick.ts`; there is no data provider and no eager app-wide start of the five collections.

## Code map

````
src/shared/       общее для всего сайта; снаружи — через index.ts папки. lib/api/ui — без знаний о предметной
                  области; pack-data — общий справочник пакета (предметы, рецепты, теги), нужный почти всем страницам
  lib/             util (uid, timeAgo, cx), hash (fnv1a, recipeHash — тот же отпечаток, что в сборке пакета),
                   calcExpr (формулы гайдов: свой разборщик, без eval; проверяется и из Node)
  api/             firebase (приложение, Firestore, вход, App Check), store (фабрика CRUD по коллекциям, без Firebase —
                   localStorage), liveList (пул подписок Zustand), sync (состояние синхронизации), analytics (свой лог посещений), gemini (запросы к
                   Gemini: цепочки моделей с запасными, таймаут 90 с; предметы — из shared/pack-data)
  ui/              Modal (окно с заголовком и подвалом, стили — Modal.module.css), Tooltip (одна подсказка на
                   страницу в стиле Minecraft), Search, Button/ButtonLink, Input/Select/Textarea, Label, Segmented,
                   Tag/Importance, ErrorBox/EmptyState, Card/Table/SectionShell, Progress; contentStyles/tableStyles
                   экспортируют явные карты общих локальных классов без изменения нативной разметки
  pack-data/       данные пакета, нужные почти всем страницам: items (useItems, itemName, searchItems, иконки),
                   recipes (каталог, статусы KubeJS, поиск), recipeFilter/recipeRefs (фильтры и входы/выходы рецепта),
                   tags (слияние источников и KubeJS), fuzzy (fuse.js — только подсказки замен в схемах),
                   ItemIcon/ItemPicker/ItemIdSearch, RecipeStatusBadge, RecipeGrid (сетка крафта и раскладки станций)
src/entities/     сущности: типы, коллекции и zustand-хранилища для страниц
  task/            Task, ChecklistEntry, PRIORITIES/STATUSES, tasksStore, useTasks, describeTask
  group/           Group, groupsStore, useGroups
  artifact/        Artifact, artifactsStore, useArtifacts
  guide/           Guide, GuideRevision
  datapack/        Datapack, DatapackEntry, KubejsScript, datapacksStore/kubejsScriptsStore
  schematic/       SavedSchematic, ReplaceFavorite, schematicsStore/replaceFavoritesStore; модель схемы и редактор
                   schematic/render/ — публичный API моделей, геометрии и three.js-рендера; отдельный импорт
                   сохраняет разбиение по чанкам для страницы схем и MultiblockFormed
  user/            SiteUser, useUsers/usePeople, useNick (ник заходившего), touchPresence
  file/            useFiles, файловый API (upload/download/remove) и адаптеры хранилища — entities/file/fileStorage;
                   конфиг хранилища — packages/core/src/files.config.ts (путь зашит в npm run rules:files)
  pack-update/     PackUpdate, лента обновлений сборки (usePackUpdates), ченджлоги аддонов, отметка «просмотрено»
  pack-config/     настройки сборки/мира: useModConfig, configValue, слои конфига (коллекция config)
src/app/          каркас: App.tsx (маршруты), model/startData (присутствие), theme (токены и базовые стили)
src/features/     действия и потоки, нужные нескольким страницам: только `features/entities/shared`
  guides/          GuidesSection, GuideEditor/History/Help, AddonArticle, AddonVersions, CalcBlock (```calc),
                   GuideBody (Markdown + {{…}} + «::name»), powerWidgets; формат — docs/plans/guides.md
  reference-tabs/  содержимое вкладок справочника: AddonsTab (+ AddonHead/AddonInstall для страницы аддона),
                   MultiblocksTab (+ MultiblockEmbed), PowerIeLoads; стили локальны, PowerShared.css удалён
src/widgets/      сборные блоки для нескольких страниц: `widgets/features/entities/shared`
  header/          шапка: меню разделов, поиск по id, значки обновлений, «?» знакомства
  onboarding/      знакомство (тексты — lib/onboarding.ts) и меню «?»
  agent-panel/     ArtifactPane (панель плана) и AgentPanel (ИИ)
  recipe-browser/  RecipeCatalog (RecipeBrowser) — страница рецептов и редактор датапаков
  pack-nav/        PackNav/PackSection — вкладки «Датапаки/Рецепты/Теги»
src/pages/        tasks, doc, files, schematics, datapacks, recipes, tags, reference, addons, map, updates,
                  stats, dev — каждый раздел в своём слайсе с index.ts; приватные ui/model рядом с владельцем
src/components/   оставшиеся общие ErrorBoundary, FileBadge, KubejsConstructor, Markdown/MarkdownField/LiveMarkdown,
                  NickDialog, SyncBadge (со своим CSS Module), VisitTracker, useTextImages
src/data/         адаптеры addonVersions, guides, onboarding; не возвращать сюда состояние страниц
src/lib/
  kubejsFix.ts                 KubeJS-removal workaround builder (item library, recipes, tags — shared/pack-data)
  datapack.ts                  datapack records, zip, checks (datapack files — @tfc/core/datapackFiles)
  kubejsScripts.ts             site KubeJS scripts (collection kubejsScripts, UI — pages/datapacks/ui/KubejsScripts)
  materials.ts                 schematic material helpers (NBT parser, schematic file — @tfc/core)
  reference.ts meals.ts        reference (ores, fuel, liquid fuel, food, metals); composite meals and calculators
  multiblocks.ts               IE multiblocks: templates, tag substitutes (UI — MultiblocksTab, CSS 3D)
  power.ts                     electricity: Create SU ↔ EE (V/A/W) ↔ IE FE/t, formulas from code (UI — PowerTab)
  guideFormat.ts               guide number format {{x | 1 В}} (formulas — shared/lib/calcExpr.ts)
  guideScope.ts powerGuideScope.ts   names for formulas: shared functions + section (settings, power.json, power.ts)
  geo.ts atlas.ts              TFC Real World map (projection — @tfc/core/projection), world settings from server config
                               (чтение конфига — entities/pack-config)
src/features/guides/  GuidesSection, GuideEditor/History/Help, CalcBlock (```calc), GuideBody (Markdown + {{…}} +
                  «::name» widgets), powerWidgets; format — docs/plans/guides.md
packages/core/    @tfc/core (npm workspace): code both the site and Node run — nbt, schematicFile(+BlockFixes),
                  datapackFiles, addonVersions, projection, recipeFilter, recipeRefs, recipeView, liquidFuel, hash, freshness,
                  files.config (attachments config; Firestore or own server); rules — packages/core/AGENTS.md
server/file-server/  file server for Ubuntu (Node, no deps); migration — scripts/files-migrate.mjs
server/pack-server/  pack server (snapshots, keys); on the VPS — docs/pack-server.md
cli/              `tfc` PC app (npm run tfc -- …): sync/publish; docs/tfc-app.md, cli/README.md
tools/            pack addons — docs/addons.md; card tools/<mod>/addon.json + jar + icons/ → public/addons/ and
                  /addons/index.json for tfc (scripts/addons-index.mjs, pre dev/build); site — lib/addons.ts (glob of
                  cards), AddonsTab (list), pages/addons/AddonPage + features/guides/AddonArticle (/addons/<mod>, Firestore guide
                  addon-<mod>, section addon, widget ::addon-block)
scripts/mcp/      agent MCP (stdio) — docs/mcp.md
scripts/mods/visibility/  hidden items (not visible in game): per-mod rule from mod code (field h in items.json)
scripts/          mods.mjs + mods/{reference,tags,botany,meals,cuisine,power,multiblocks,geo,manifest,classfile,
                  config-defaults}.mjs, serverconfig.mjs, kubejs.mjs, pack-release.mjs, pack.mjs; firestore-rest.mjs
                  pack-cache.mjs — where pack jars live (snapshot cache outside the repo, ~/.cache/tfc-plans/pack);
                  pack-fetch.mjs fills it; ensure-mods.mjs — mod data for npm run dev from the pack server
docs/plans/       feature plans with statuses; docs/STATE.md — current state
````
