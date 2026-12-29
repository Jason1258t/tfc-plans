# Architecture: code map, data pipeline, Firestore

Agent reference, read on demand (linked from AGENTS.md). Data-builder rules — in [tfc-scripts/AGENTS.md](https://github.com/Jason1258t/tfc-scripts/blob/main/AGENTS.md).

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
npm run agent:docs                                  # size of every agent file against its budget; journal in docs/state (--ci: budgets only, CI)
npm run agents:sync                                 # validate agents/*.md and copy them to .zcode/agents and .claude/agents (--check: CI)
npm run boundaries                                  # package boundaries: no ../other-package imports, dependencies declared per package
npm run stand:smoke                                 # stand regression without Minecraft or SSH (CI)
npm run hooks:smoke                                 # git hooks: refusal and success in isolated copies (on demand; MCP hooks_smoke)
npm run stand-queue -- submit|wait|list|log|cancel    # the stand queue on home-server (usually through MCP stand_submit / stand_wait)
npm run client-stand -- prepare|run|clean            # full Minecraft client with the pack on a virtual display (via the queue: MCP pack_client)
npm run addon-stand -- run|result|scenes             # addon acceptance on the full pack (via MCP: addon_stand)
```

Stands — which tool for which check: [state/stand.md](state/stand.md).

Pack data on Hosting (`scripts/data-roots.mjs`) is published only by the pack server (`publish-data.mjs`, which also runs
`pack-release.mjs`); both build a fresh Hosting version (`hosting-rest.mjs`: `createVersion` + `populateFiles` of
all paths, the other side's files carried over by hash, list check before FINALIZED — never `versions:clone`, which
drops the other side's files); `npm run deploy:site` (`deploy-site.mjs`) keeps it from the live release; plain
`firebase deploy --only hosting` is blocked by predeploy (`ALLOW_FULL_HOSTING_DEPLOY=1`). `prebuild`/`predev` run `freshness.mjs
--if-older 6h --soft` (network or key problems only warn). `CURSE_FORGE_API_KEY` in `.env.local` (no `VITE_` — never
in the bundle).

## Packages (npm workspaces)

Only site-specific demos/adapters in `packages/*` remain npm workspaces. `@tfc/core`, `@tfc/pack-server`,
`@tfc/ocw-server`, `@tfc/scripts` and `@tfc/cli` are consumed as pinned GitHub Release archives, not gitlinks or
copies of their source. The root npm override keeps CLI and Scripts on the same Pack archive as the site. The root manifest and committed lockfile define the precise consumer artifacts; the canonical
source and runtime owners are in the map below. Addons use the pinned `addons-catalog.json` snapshot and external repo. The Pack
runtime reads its separately installed catalog through `TFC_ADDON_CATALOG_FILE` (operator-managed versioned artifact
and atomic pointer); the owner updates the pinned addon release and regenerates the verified snapshot with installed
Scripts `addons-index.mjs --snapshot` in an isolated root. Do not copy code or read the live site checkout.

The site commands under `scripts/` are small launch adapters: `node scripts/run.mjs <path.mjs>` resolves only the
installed `@tfc/scripts` export, retaining cwd and stdio. Legacy `mcp-call.mjs`, git hooks and the native OCW weekly
signature remain stable; the weekly wrapper will never execute an applying cleanup. Source code is not copied into
this repository. `npm ci` in a fresh ordinary clone installs the same artifacts; CI checks absence of gitlinks,
SHA-512 integrity, actual package resolution and site build with the installed versions. A component CI tests its
candidate as an archive in a temporary consumer, without recreating submodules or changing committed pins.

CSS auditing, JVM inspection and Minecraft resource/ZIP IO use published npm libraries through compatibility adapters in tfc-scripts.
NBT and schematic transformations use `@jason1258t/mc-structure-tools` through the existing `@tfc/core` module entries;
editor state and undo/redo stay with the site. Package manifests pin library versions, and the composition lockfile pins their archives.
Their source ownership and adapter contracts are described in the
[scripts package](https://github.com/Jason1258t/tfc-scripts#публичные-библиотеки).

`@tfc/minecraft-stand` is an external dependency of `@tfc/scripts`, pinned to the
[GitHub release declared in the scripts package](https://github.com/Jason1258t/tfc-scripts/blob/main/package.json) with archive integrity in the
lockfile. Its source, distribution and CI live in that separate repository. TFC-specific argument/profile translation
stays in `scripts/stand-profile.mjs`; `scripts/stand-execute.mjs` freezes inputs, submits to the installed worker and
adapts results for existing consumers; `scripts/stand-install.mjs` builds the installation manifest from the TFC
profile, the sender target and the frontend queue and delegates the install to the SDK. Ordinary execution does not
load the runner from a TFC Git checkout.

- Another package's code — only as `@tfc/<package>/<module>`, by `exports` in its `package.json`: core `./src/*.ts`,
  scripts `./*.mjs`, cli and server `./lib/*.mjs`. A new external dependency goes into the `package.json` of the
  package that imports it (the site's — the root one).
- Check: `npm run boundaries` (`scripts/repo-boundaries.mjs`; also run by CI and the `ship` tool).
- A deliberate exception — comment `граница-ок: <почему>` on or above the import line. The independent pack server entry point invokes a separately installed scripts tool; live runtime acceptance is separate (#900).

## Карта проектов: repo → source → checks → release → runtime

Единый источник истины для адресации задач, выпусков и проверок. Остальные инструкции (AGENTS.md, навыки,
docs/agents.md, dev-tracker) ссылаются на эту таблицу и на описание типов проектов ниже, не дублируют её.

### Таблица: репозиторий → источник → проверки → выпуск → среда выполнения

| Проект                                              | Git-репозиторий                                                  | Источник (где правят и коммитят)                                                                                                   | Проверки                                                                                                                         | Выпуск                                                                               | Среда выполнения                                   |
| --------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------- |
| **tfc-plans** (сайт)                                | [tfc-plans](https://github.com/Jason1258t/tfc-plans)             | корень репозитория (сайт + собственные workspaces)                                                                                 | `npm run check -- --gate ci` (lint, prettier, tsc, boundaries, ui:boundaries, agent:docs, hooks:smoke, stand:smoke, media:smoke) | GitHub Release `site-<дата>` + `deploy:site`/`deploy:rules` только из чистого `main` | Firebase Hosting + Firestore (eur3)                |
| **tfc-core** (`@tfc/core`)                          | [tfc-core](https://github.com/Jason1258t/tfc-core)               | отдельный репозиторий (без подмодуля в композиции, dev #895)                                                                       | `npm ci`, `build`, `check` + artifact (Node ESM, NodeNext, Vite) в своём CI                                                      | GitHub Release `v<версия>` (tarball `npm pack`, SHA256 в релизе), без npm publish    | сайт (Vite), Node (scripts, MCP, server) и tfc-cli |
| **tfc-scripts** (`@tfc/scripts`)                    | [tfc-scripts](https://github.com/Jason1258t/tfc-scripts)         | отдельный репозиторий; в сайте только launcher                                                                                     | `npm ci`, `build`, `check`, unit/MCP, clean install                                                                              | GitHub Release `v<версия>` с npm-архивом и SHA256                                    | Node скрипты, MCP серверы, сборка pack server      |
| **tfc-cli** (`@tfc/cli`)                            | [tfc-cli](https://github.com/Jason1258t/tfc-cli)                 | отдельный репозиторий (без подмодуля в композиции)                                                                                 | `npm ci`, `build`, `check` (синтаксис, формат, пины, сборка, смоук, `npm pack`) в своём CI                                       | GitHub Release `<версия>` (архивы ОС, `tfc-cli-<версия>.tgz`, SHA256)                | `tfc` приложение (Windows/macOS/Linux)             |
| **tfc-server** (`@tfc/pack-server`)                 | [tfc-server](https://github.com/Jason1258t/tfc-server)           | отдельный репозиторий, pack-server/ и ocw-server/                                                                                  | standalone CI, Node 22/24, API и чистая установка                                                                                | закреплённые release-архивы и штатный установщик                                     | Pack на VPS, OCW API отдельно                      |
| **tfc-addons** (отдельный репо)                     | [tfc-addons](https://github.com/Jason1258t/tfc-addons)           | отдельный репозиторий; в композиции закреплён каталог `addons-catalog.json` и снимок `src/data/addonsCatalog.json` (без подмодуля) | `node scripts/run.mjs addons-index.mjs --snapshot`, `--snapshot` сверяется при prebuild, `addon_check`, ресурсы/переводы         | `release.sh`, GitHub Release `<мод>-<версия>` + каталог                              | аддоны в паке (jars на pack server)                |
| **opencode-worker** (автономный воркер)             | [opencode-worker](https://github.com/Jason1258t/opencode-worker) | отдельный репозиторий, своя очередь и клон                                                                                         | контракты воркера, smoke, проверка распространения (distribution check)                                                          | GitHub Release, instal через `ocw` CLI                                               | `home-server`, очередь задач (не в tfc-plans)      |
| **minecraft-stand** (ядро стенда)                   | [minecraft-stand](https://github.com/Jason1258t/minecraft-stand) | отдельный репозиторий, external pin в `@tfc/minecraft-stand`                                                                       | `stand:smoke` (без Minecraft/SSH), SDK проверки                                                                                  | pinned GitHub Release (архив, SHA в lockfile)                                        | стенд `home-server` (workder SDK 0.13.0)           |
| **Публичные npm-пакеты** (mc-resources и др., #827) | [Jason1258t/<имя>](https://github.com/Jason1258t/)               | отдельный репо каждый, `private:true` до релиза                                                                                    | чистый клон, `npm ci`, полный CI, `npm pack --dry-run`, exports/files, лицензии/THIRD-PARTY NOTICE                               | npm publish + GitHub Release, только по «да» хоста                                   | библиотеки на стороне клиента/сервера              |

### Проверяемая готовность каждого типа проекта

Готовность определяется **нужной доставкой**, а не обязательным hosting. Каждый тип проекта считается готовым к интеграции,
когда выполнены все пункты соответствующей строки:

- **tfc-plans** — `main` чист и синхронизирован с `origin/main`; `npm ci` в корне прошёл; все статические и инфраструктурные
  проверки green; сборка сайта успешна; Deploy только из чистого `main` (hosting — при необходимости, не обязательно для
  каждой задачи).
- **Самостоятельный пакет (tfc-core/tfc-cli)** — чистый клон своего репо на `main`; `npm ci` (где применимо) и полный
  CI проходят; коммит в своём `origin/main`; потребители pinned на GitHub Release этого выпуска (архив в
  `package.json` соответствующего потребителя).
- **tfc-scripts/tfc-server** — самостоятельный репозиторий, неизменяемые архивы из `origin/main`, точные пины в lockfile потребителей, независимые установленные runtime и smoke из чистого клона сайта.
- **tfc-addons** — коммит и каталог на `origin/main` в репо tfc-addons; в tfc-plans закреплены тег/архив каталога
  (`addons-catalog.json`) и снимок карточек `src/data/addonsCatalog.json`; `node scripts/run.mjs addons-index.mjs` сверяет
  снимок с каталогом, собирает `public/addons/` и `/addons/index.json`.
- **opencode-worker** — установлен на `home-server`; `stand_runtime` отвечает через мост отправителя; очередь свободна или
  принимает задания; версия SDK совпадает с пакетом отправителя.
- **minecraft-stand** — release закреплён в `package.json` tfc-scripts с archive integrity; SDK 0.13.0 установлен;
  `stand_runtime`/`stand_jobs` отвечают через мост.
- **Публичный npm-пакет** — repo публичный, `main` существует; `package.json` с фактическим npm-именем; LICENSE MIT,
  README, AGENTS.md; `private:true` пока не подготовлен релиз; `npm pack --dry-run` проходит; архив содержит
  dist/README/LICENSE/NOTICE; remote `main`/`public`/MIT проверены.

### Действующее правило и план перехода

**Действующее правило:** один канонический Git-репозиторий на компонент, а не на задачу. Одна логическая задача может
затрагивать несколько явно указанных репозиториев: отдельные worktree/PR, последовательность выпусков и общая сквозная
приёмка в одной карточке. Поле `project` задаёт основной маршрут Git-инструментов (`tfc-plans-dev`) и автономной очереди;
для остальных репозиториев используются явные маршруты, без fallback в `tfc-plans`. `npm ci` выполняется в корне каждого
репозитория. Готовность определяется нужной доставкой, а не обязательным hosting; автономная задача **не публикует**
(публикация — отдельный host-этап с явным «да» хоста).
Регистрация канонического проекта и успешное source CI не подтверждают установленный runtime или допуск к живой
публикации; режим исполнения и доставки проверяются отдельно. Неопознанные и неоднозначные маршруты остаются
неназначенными, пока не подтверждены project и профиль; native pending/resume сохраняются по процедуре `repo-split`.

**План перехода (ещё не завершён):** профили агентов и навыки ниже приводятся к самостоятельным проектам; для каждого
вынесенного компонента (#853, doc:142) пройдены три этапа — автономная подготовка → публикация/установка с хостом →
интеграция Released компонента и удаление старой реализации. Старые tracked/ignored копии удаляются только после
доказанной полноты переноса, с проверкой незапушенных коммитов и worktree. Переход не считается завершённым только по
наличию нового репозитория.

## Data: where it comes from

Scripts are organised **by the source they parse**, not by site section: `scripts/mods.mjs` (+ parts in
`scripts/mods/`) — `mods/`; `scripts/serverconfig.mjs` — configs (`config/`, `serverconfig/`); `scripts/kubejs.mjs` —
`kubejs/`; `scripts/quests.mjs` — `config/ftbquests/quests` (FTB Quests book); `scripts/world.mjs` — world save. A new site section = a new part in `scripts/mods/`, not a new command. Old
`npm run items` / `config` are aliases.

The site is a static SPA. All "pack knowledge" is built locally by scripts and deployed as static files from `public/`
(not in git); live data is in Firestore.

- **pack jars — snapshot cache `~/.cache/tfc-plans/pack/mods/*.jar` (+ nested mods listed in
  `META-INF/jarjar/metadata.json`), with resource packs and KubeJS `assets` as layers above them** — `mods.mjs` (+
  `reference`, `manifest`, `geo`, `tags`, `botany`, `meals`, `cuisine`, `power`, `multiblocks`, `icons3d`,
  `block-models`) → `public/items.json` (`b` — also a block),
  `blocks.json` (blocks without an item + item from their loot, `mods/blocks.mjs`), `block-models/<ns>.json` (block
  models for schematics; `pm` — Create part models drawn by code), `icons/` (+ `icons/<ns>/render/` — 3D block icons;
  face textures of block models), `recipes.json`, `reference.json`, `pack-manifest.json`, `geo.json`, `geo/`,
  `tags.json`, `botany.json`, `meals.json`, `power.json`, `multiblocks.json`, `multiblocks/`
- **`instance/kubejs/<layer>/`** — `kubejs.mjs` → `public/kubejs.json`, `kubejs-items.json`, `icons-kubejs/` (pack items
  from startup_scripts + assets), `kubejs-data.json` (food and skillet from `kubejs/data` — the site replaces mod data
  with them)
- **`config/ftbquests/quests/` (snapshot)** — `quests.mjs` (part `quests` of `npm run pack`; SNBT — `@tfc/core/snbt`,
  model — `@tfc/core/ftbQuests`) → `public/quests.json` — groups, chapters, quests (x/y, dependencies, tasks, rewards,
  Russian texts with English fallback) for «Справочник → Квесты»; own PNG icons and `{image:…}` pictures →
  `public/quest-assets/` (files from the pack: mod jars, KubeJS assets, resource packs, Minecraft)
- **world save (`<world>/data/`)** — `world.mjs` → Firestore `config/world__{file}` — TFC calendar (month length set by
  command)
- **server config zip/folder** — `serverconfig.mjs` → Firestore `config/{scope}__{path}`
- **manifest diff at publish** — `pack-release.mjs` (from `publish-data.mjs` on the pack server) → Firestore
  `packUpdates/{id}`
- **manifest + Modrinth/CurseForge** — `freshness.mjs` (prebuild) + `@tfc/core/freshness` →
  `public/pack-freshness.json`

- Scripts write Firestore via REST as `firebase login` or a service key (`GOOGLE_APPLICATION_CREDENTIALS`)
  (`scripts/firestore-rest.mjs`); rules don't apply. Same way is handy to read the DB from node.

## Firestore

Collections: `tasks`, `groups`, `artifacts`, `files` (+`chunks`, package `firestore-files`), `datapacks`,
`kubejsScripts`, `schematics`, `recipeHints`, `guides` (+`revisions`), `packUpdates`, `settings/world`, `config`,
`configChanges` (agent config edits; closed to the site — no `match` block in `firestore.rules`), `onboarding/{uid}`,
`replaceFavorites`, `addonVersions` (+`revisions`; changelogs — [state/addons.md](state/addons.md)), `users` (who
visited), `visits` + `visitDays` (the site's own analytics, `/stats`; not cleaned — #436). Fields — README, «Модель данных».

- No real auth: anonymous sign-in + nick cookie. Rules check data shape and `nick(...)`, not ownership.
- `config` and creating `packUpdates` are closed to the site — only scripts write them.
- The `files` block in `firestore.rules` is generated: `npm run rules:files`, don't edit between the markers;
  `npm run rules:check` (and the `rules` step of the checks) fails when the config was changed without regenerating.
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

Routes — `src/app/App.tsx`. `/recipes`, `/tags`, `/map` are redirects into `/reference` (tabs); `/files` → `/docs`.

````
src/app/          каркас: App.tsx (маршруты), model/startData (присутствие), theme (токены и базовые стили)
src/shared/       общее для всего сайта; снаружи — через index.ts папки
  lib/            util (uid, timeAgo, cx), calcExpr (формулы гайдов: свой разборщик, без eval), nick, routes
  api/            firebase (приложение, Firestore, вход, App Check), store (фабрика CRUD по коллекциям, без Firebase —
                  localStorage), liveList (пул подписок Zustand), sync (состояние синхронизации), analytics (свой лог
                  посещений), gemini (цепочки моделей с запасными, таймаут 90 с), access, sessionRecovery
  ui/             Modal, Tooltip, Search, Button/ButtonLink, Input/Select/Textarea, Label, Segmented, Tag/Importance,
                  ErrorBox/EmptyState, Card/Table/SectionShell, Progress; contentStyles/tableStyles — явные карты
                  общих локальных классов; стили — CSS Modules
  pack-data/      данные пакета: items (useItems, itemName, searchItems, иконки), recipes (каталог, статусы KubeJS,
                  поиск), tags (слияние источников и KubeJS), ItemIcon/ItemPicker/ItemIdSearch, RecipeStatusBadge,
                  RecipeGrid; recipeFilter/recipeRefs и hash — реэкспорт из @tfc/core
src/entities/     сущности: типы, коллекции и zustand-хранилища
  task/ group/ artifact/ guide/ datapack/ schematic/ (+ render/ — публичный API 3D: модели, геометрия, three.js)
  user/ file/ (fileStorage — адаптеры Firestore и своего сервера, saveInBrowser для скачивания) pack-update/ pack-config/
  block-structure/ BlockStructureViewer — структура мультиблока по слоям (для гайдов и справочника)
src/features/     действия и потоки для нескольких страниц
  guides/          GuidesSection, GuideEditor/History/Help, AddonArticle, AddonVersions, CalcBlock (```calc), GuideBody
                  (Markdown + {{…}} + «::name»), powerWidgets; формат — docs/plans/guides.md
  reference-tabs/  вкладки справочника: AddonsTab (+ AddonHead/AddonInstall), MultiblocksTab (+ MultiblockEmbed),
                  PowerIeLoads
  player-key/      KeyDialog, KeyInput, KeyRequired, useKeyLogin — ключ игрока ( запись на сайт)
  task-files/      FileZone, Attachments, Gallery — выбор файлов и перетаскивание через useFilePicker,
                  проверка, подготовка и загрузка через useFileIntake
  file-viewer/     FileView и ArchiveView — общий выбор и подписи превью в preview.ts, чтение ZIP в zip.ts
src/widgets/      header (шапка: меню, поиск по id, значки обновлений, «?»), onboarding (текст — lib/onboarding.ts),
                  agent-panel (ArtifactPane, AgentPanel — ИИ), recipe-browser (RecipeCatalog), pack-nav
src/pages/        home, tasks, doc, schematics, datapacks, reference (+ map как вкладка), addons, updates
                  (+ freshness, общий переключатель ui/UpdatesNav), stats, dev — каждый раздел в своём слайсе с index.ts; приватные ui/model рядом с владельцем
src/components/   ErrorBoundary, FileBadge, KubejsConstructor, Markdown/MarkdownField/LiveMarkdown, NickDialog,
                  SyncBadge, VisitTracker, useTextImages
src/data/         адаптеры addonVersions, guides, onboarding; состояния страниц здесь нет
src/lib/          kubejsFix, datapack, kubejsScripts, materials, reference, meals, multiblocks, power, guideFormat,
                  guideScope, powerGuideScope, geo, atlas, addons (снимок каталога src/data/addonsCatalog.json)
gateway/freellmapi/  provider-feed.mjs и проверка рекомендаций providerRecommendations.ts для Node.js
tfc-server:pack-server/  pack server: снимки, ключи, медиа сайта (вложения, отчёты), dev-трекер, очередь заданий;
                  периодические задания — tfc-server:maintenance/; на VPS — docs/pack-server.md
addons-catalog.json / src/data/addonsCatalog.json
                  закреплённый каталог tfc-addons (тег, архив, sha256) и снимок карточек 20 аддонов; jar и иконки
                  собирает scripts/addons-index.mjs из каталога (кеш/сервер сборки/сайт) в public/addons/ и /addons/index.json
tfc-scripts (отдельный репозиторий)  парсеры по источнику: mods.mjs + mods/ (jars), serverconfig.mjs, kubejs.mjs, quests.mjs, world.mjs,
                  pack.mjs (всё сразу); publish: pack-release.mjs, publish-data.mjs, hosting-rest.mjs, deploy-site.mjs,
                  data-roots.mjs; кеш снимка: pack-cache.mjs, pack-fetch.mjs, ensure-mods.mjs
  stand*.mjs, pack-stand.mjs, client-stand*.mjs, addon-stand.mjs, print-worker.mjs, mc-server.mjs — стенды (state/stand.md)
  stand-smoke.mjs, media-smoke.mjs, git-hooks-smoke.mjs — локальные smoke-проверки без сети и без Minecraft
                  (npm run stand:smoke, media:smoke, hooks:smoke)
  mcp/ (tfc-pack), mcp-dev/ (tfc-plans-dev) — MCP-серверы, docs/mcp.md; mcp-call.mjs — вызов из консоли
  ui/             boundaries.mjs (слои FSD), classes.mjs (аудит CSS-классов), shots.mjs + scenarios.json (снимки)
  repo-boundaries.mjs, agent-docs-report.mjs, agents-sync.mjs, predeploy-check.mjs, *-migrate.mjs
docs/plans/       планы прошлых задач (читаются по ссылке); docs/STATE.md — индекс состояния
````

No tests. Verification — in the browser and one-off node scripts in a temp folder outside the repo.
