# State: site sections

Part of [STATE.md](../STATE.md). Everything here is deployed. UI labels are quoted in Russian as they appear in the code.

## Electrolyzer and gas logistics

- The live chemistry guides `chem-electrolysis`, `chem-gas-logistics` and `chem-etchant` and the Destroy Extras addon
  page link the 0.11.1 route: machine and brine, separate hydrogen, chlorine and catholyte lines, valves, three tank
  sizes and materials, stationary filling and cylinder transport.
- The «Химия» quest chapter contains the five quests and four refreshed descriptions of FTB Quests overlay
  `u20261116-122746-dfd6`; the chapter's other 27 quests (ids, tasks, rewards, dependencies) are untouched by it.

## Player key login

- The nick dialog has an optional «Ключ игрока» field (the `tfc_…` pack-server key, same as `tfc login`). The pack
  server (`POST /site/login`, `server/pack-server/lib/site-login.mjs`) checks the key + the anonymous Firebase ID
  token and sets custom claims `{ player, keyId, keyName, role }` on that anonymous user; the browser never stores the
  key. Logout — «Выйти из ключа» (claims cleared, new anonymous sign-in). Revoking a key via the API clears its claims.
- `firestore.rules`: `player()` for every write except `users`, `onboarding`, `visits`, `visitDays`; reads of `tasks`,
  `groups`, `artifacts` also need it. `/dev` on the pack server requires the claim for site tokens.
- Site: `src/shared/api/access.ts` (`useAccess`, `requirePlayer`, `requestKey`, `playerOnly`), UI in
  `src/features/player-key`. Without a key: «Задачи», «Документы», «Разработка» are hidden from the header and their
  routes show a key form; every collection-store write and direct save (guides, addon versions, map settings, hints,
  patch notes, files) opens the key dialog instead; «В библиотеку» on schematics asks for the key; a new datapack is
  temporary (`localStorage` `tfc-tm:datapacks-temp`, install toggle locked, ZIP download only; «Сохранить на сайте»
  after login); KubeJS scripts need the key.

## Polymer names

- Live guides `chem-polymers`, `chem-start` and `addon-destroy-extras` use full Russian names for polyethylene,
  polypropylene, polyvinyl chloride and styrene-butadiene rubber. The polymer article includes an abbreviation
  glossary and familiar everyday examples; its title is «Нефть, пластики и синтетическая резина».
- Pack overlay `pack-patches/polymer-names` supplies four Russian item translations, including the polypropylene
  typo fix.

## Wiki navigation

- `/` is a visual directory of the site's main tools; player tasks live at `/tasks`, with legacy root query links
  preserved. `/reference` is a card directory of «Мир и ресурсы», «Предметы и рецепты», «Еда и сельское хозяйство»,
  «Электричество», «Мультиблоки» and «Все гайды». Inside a topic the sidebar/mobile section list remains, with
  «Все разделы» leading back to the cards; the old top-level reference tabs are gone.
- Items, recipes and tags are reference material under `/reference?tab=items`, separate from datapack editing. Item
  cards link to obtaining/usage recipes and tags. Food and botany share «Еда и сельское хозяйство». Power and
  multiblock guides live inside their topics as well as in the common guide catalogue; addon authoring stays on
  `/addons`.
- «Все гайды» → «Химия» (`section: chemistry`, `ChemistryGuidesSection.tsx`): `chem-start` is the entry point with a
  what-can-be-made table, then `chem-vat`, `chem-electrolysis`, `chem-etchant`, `chem-acids`, `chem-oils`,
  `chem-polymers` and `chem-fuels` (CDG oil distillation, gasoline from real Destroy aromatic fractions and kerosene;
  `chem-start` and `chem-polymers` link to it and show the six-tray column outputs). Articles state each branch's
  status and need Destroy Extras 0.3.0. `chem-etchant` quantities come from a stand run through real ports
  (`M10Test`); flows through Create pumps and any manual Survival route are unverified in game — host's check, #435.
- A draft datapack (`7IHNTyYMc046lNeC0anS`) adds the Create mixing recipe
  `tfc_plans:create/gasoline_from_destroy_aromatics`: 50 mB toluene ≥ 9 M + 50 mB ethylbenzene ≥ 1.9 M → 100 mB CDG
  gasoline (the full production cycle is not verified in game — host's check, #435). Naphtha, gas oil, refinery
  gas and higher-grade gasoline/diesel are not working recipes (future plan).
- Multiblocks have search, mod/purpose filters and four content views: «Обзор и постройка», «Материалы», «Работа»,
  «Гайды».
- Legacy `/recipes`, `/tags`, `/map`, old reference tabs and guide links redirect with their query parameters intact.

## TFC Studio branding

- The header, favicon, welcome copy, generated KubeJS attribution, HTML metadata and Open Graph artwork use the
  public name **TFC Studio** and the modular blueprint sign. Desktop uses the full sign; narrow screens and favicons
  use the compact sign. Repository, Firebase, package and URL identifiers are intentionally unchanged; the README,
  CLI, workspace package descriptions, MCP/server descriptions and addon source metadata use the same name.
- Messengers cache the Open Graph image by URL (Telegram kept the old artwork even after `@WebpageBot` refreshed the
  text), so `og:image` carries `?v=N`: bump it whenever `public/og.png` changes.

## Calm minimalist theme

- The TFC Studio theme is applied site-wide: quieter surfaces and borders, restrained accents, consistent semantic
  status colours and a solid loading skeleton instead of the animated shimmer.
- Green marks positive and active work states, including task completion and «в работе». Changed schematic blocks
  use soft green highlighting rather than copper, keeping replacements distinct from warnings and errors.
- Semantic status colours and their soft backgrounds are more saturated in light and dark themes; priorities use the
  same shared scale (grey, blue, amber, red), including the dots in «Разработка».
- Contrast targets: main text ~11:1 (no white-on-black glow, no bright paper glare), dark semantic colours slightly
  desaturated, the faintest grey text (`--text-3`) ≥4.5:1 on every surface incl. `--surface-3` («серое на сером» in
  counters, authors, meta is avoided). Inter uses the optical-size build (`opsz.css`); body line-height 1.5.

## Concrete washing templates

- The recipe catalogue includes Create's 16 runtime-generated vanilla concrete washing recipes. The builder reads
  the powder → hardened block relations from the current Minecraft client bytecode using official class mappings,
  checks Create's runtime generator and preserves its recipe ids; no colour list is hardcoded. They are searchable
  by concrete name/id and `create:splashing`, usable as datapack templates and labelled «создаётся при запуске».
- Limitation: only vanilla concrete washing is reconstructed; other runtime recipes (including Create wood cutting
  and modded concrete powder registrations) are not — tracked as #441. Ordinary JSON recipes retain priority
  over the generated layer; the KubeJS merge/filter logic applies to it.
- The file editor validates paths before saving: recipes require `.json` and the 1.21.1 `recipe/` directory; invalid
  paths get a specific warning in the pack's file list.

## Dev section improvements

- Game reports (`tfc report`) live in `/dev` tabs «Краш-репорты» · «Логи» (`?section=crash|log`); old report links
  redirect, stored files and report ids are unchanged. CLI/MCP generate `/dev?report=…` links. The tabs read
  players' reports from the pack server (`pages/dev/model/reports.ts`: list on mount and on focus, download with
  size check, delete) — `/dev` does not subscribe to Firestore `files`; «Файлы» does not list report docs
  (`report.kind`).
- `/dev` attachments live on the pack server: `features/task-files` gallery and list take a `FileSource` (default:
  the Firestore store for players' tasks), `pages/dev/model/files.ts` uploads (XHR progress, SHA256), reads with
  size/hash check, downloads and deletes; files come with the task, limit 50 MB. The `/dev` task list subscribes to
  Firestore `files` only in the report tabs.
- Dev tasks share attachments and screenshot galleries with player tasks via `features/task-files` (picker, drop,
  clipboard paste, compression, progress/errors, download/delete, 25 MiB limit). Dev file ownership uses
  `taskId = dev:<id>` in the site file store (currently Firestore; tracker data stays in SQLite). New-task files
  upload after creation; deleting a task removes its files first, with file-list/upload readiness checks.
- The attachments of a dev task are one big field (`features/task-files`: `FileZone` + `TaskFiles`): drop a file
  anywhere in it — images go to the gallery, the rest to the file list. A ZIP dropped there is renamed to
  `*.report.zip` and opens in the report viewer `/dev/tasks/:task/reports/:file`; the `.report.zip` suffix identifies
  the attachment. The site reads original paths, an image gallery and read-only text/code from the archive in the
  browser; binary files can be downloaded individually.
- The dev task window (`pages/dev/ui/DevTaskDialog`) keeps its logic in two hooks — `pages/dev/model`
  `useDevTaskDialog.ts` (load, draft, save, checklist, notes) and `useDevTaskFiles.ts` (attachments). Fields: status,
  kind, area and priority in one row, assignee and branch in the next. The footer holds «Удалить» and «Отменить
  задачу» (status «Отменена» — the task stays in the closed list and can be brought back by the status field).
- The links section in a dev task card starts collapsed and shows the number of links.
- Dev task descriptions use the live Markdown editor with preview and inline task toggles; there are bug/addon
  description templates, editable checklist text with a progress count, and close protection for pending files and
  unsent notes.
- Task list keeps an in-memory cache across navigation and refreshes every 10 seconds while visible. Open tasks
  refresh without replacing unsaved edits. Sending operations show progress; errors retain the draft.
- Description uses the shared live Markdown editor with bounded height. Descriptions have a 2400-character limit on
  client and server (accepted — detailed plans go into attached documents). Going over the limit shows an explicit
  warning with «Вынести описание в .md-файл» instead of only disabling the save button; text pasted into the
  description from 800 characters becomes a `.md` attachment, and a notice says so.
- Checklist and journal collapse; only the last five completed checklist entries are shown initially, with a toggle
  for the rest. Journal has its own scroll area.

## Dev task indicators

- Every priority has a coloured dot using the theme's `--imp-*` scale: low grey, normal blue, high amber, urgent
  red; its Russian label is available through a tooltip and accessibility text. The task editor shows the same
  indicator beside «Важность».
- Checklist progress in task rows and the editor uses a circular indicator, percentage and completed/total count.
  Empty checklists have no indicator.

## Structure

- Header: Задачи · Документы (file storage) · Схемы · Датапаки · Справочник; on the right — pack-update bell.
- Markdown plans (formerly «Документы») are the «Планы» section of the tasks page (`/tasks?view=docs`, left, above
  groups; old `/?view=docs` redirects).
- Datapack editing stays at `/datapacks`; recipes and tags are reference material at
  `/reference?tab=items&sub=recipes|tags` (old `/recipes` and `/tags` redirect).
- Recipe layouts: non-grid recipes render as a JEI-like station layout (inputs → station icon +
  time/temperature/energy/tier → outputs with counts, chances, fluids; anvil rules, glassworking ops, Create
  assembly as steps; knapping/sewing pattern). Parsing — `@tfc/core/recipeView` (per-mod rule registry; unknown
  types with plain input/output fields — «по общим полям», the rest render as JSON); rendering —
  `shared/pack-data/RecipeGrid` (catalogue, `::craft` guide embeds, insert picker); MCP `recipe_get` prints the same
  layout. ~99 % of recipes are covered; 202 special recipes (plate_cuisine, mineral_mix, ore excavation, special
  crafts) stay JSON; the 728 empty-type recipes are all removal stubs.
- One recipe renderer for guides: `::craft` and `::addon-block` (addon articles, «Аддоны» tab) both use
  `shared/pack-data/RecipeGrid`; the addon card recipe (`tools/<mod>/addon.json`) is turned into a shaped recipe
  (`toRecipe`) and addon item pictures are passed as `icons`. Don't add separate recipe grids.
- Map belongs to «Мир и ресурсы» (`/reference?tab=world&sub=map`). Full-page doc — `/doc/{id}` (old `/docs/{id}` and
  `/map?x=…` redirect).

## Styles (CSS Modules)

- Every page (including `pages/doc`) is a public FSD slice; all component styles are local CSS Modules. No global
  CSS files remain outside `src/app/theme`. Page styles live in `X.module.css` (`localsConvention: 'camelCaseOnly'`
  in `vite.config.ts`). Plan and rules — skill `css-modules`: tokens/base in `src/app/theme`, repeated UI in
  `src/shared/ui`, page/domain styles stay in page modules.
- `src/app/theme/` holds tokens, base, legacy-ui, markdown and utilities under `@layer theme`. Cross-page classes
  live only in utilities — shared helpers (`.empty`, `.row`, `.grow`, `.hide-sm`, text helpers) and `.toggle`;
  `legacy-ui.css` owns only the shared `fade-in` animation plus the modal window's background, card, head, body and
  foot. Theme utilities, generated Markdown and third-party markup remain global intentionally.
- `shared/ui` comes before page modules in the cascade (`@layer ui`), so a page can still override. Inventory:
  `Button` (all buttons; the global `.btn`/`.input`/`.seg` classes are gone), `ButtonLink` (a link that looks like a
  button: `to`/`href`, `download`/`target`, variants and sizes like `Button`; used by «Обновления» in the header and
  «На карте» in the place field), `Input`/`Select`/`Textarea`, `Label`, `Search` (header id search, recipe catalogue,
  «Документы»), `Segmented` (string/number/boolean/null values, icons, counters, tabs mode; replaced global `.seg`),
  `Tooltip`, `Modal`, `Card`/`CardHead` and `Table`/`TableWrap` (former `.ref-card*`/`.ref-table*`; version lists use
  `Card`; no global `.ref-card` classes remain), `ErrorBox` (former `.error-box`), `Progress` (task rows, attachment
  uploads), `Tag` (update-feed, version-type and recipe-type badges; no global `.tag` rule — the same-named `.tag`
  in MealsTab are local CSS Modules), `ImpDot`/`ImpPill` (`shared/ui/Importance`, former `.imp-pill`).
- Pitfalls: a component module without a cascade layer lands in a separate CSS chunk, so `.foo :global(.btn)`-style
  overrides are replaced by local classes or element selectors; `Field.module.css` has no cascade layer — at equal
  specificity chunk order would decide, hence tag selectors (`.filters > select`, `.row > input`,
  `.guideFieldWide > input`, `.guideFields .guideOrder`). Dynamic variants (`guide-badge-*`, `nut-*`) use `data-*`
  attributes, not generated class names.
- Breakpoints: mobile label hiding has an effective 600 px threshold; importance pills switch at 560 px.
- Onboarding tour selectors use tags/ARIA and `data-tour`/roles — `main button` + text, `main [role=search]`,
  `[role="dialog"]` for modals — never classes (so «Что важнее?» is highlighted on mobile too); selected menu state
  uses semantic attributes rather than global component classes.
- Tools: `npm run ui:classes -- --css <file>` (`scripts/ui/classes.mjs`: class usages, dead/library classes,
  duplicates, module key check; `--check` passes) and `npm run ui:shots` (`scripts/ui/shots.mjs` + `scenarios.json`:
  desktop/mobile screenshots, before/after diff via installed Chrome).
- The five entity lists subscribe on demand through `shared/api/liveList.ts`, share one source between consumers and
  unsubscribe after the last consumer; StrictMode handoffs preserve the connection; the app hook only updates
  presence.
- The schematic engine lives in `entities/schematic`, the heavy renderer imports separately from
  `entities/schematic/render`; `MultiblockFormed` is in `features/reference-tabs` (`MultiblockFormed.module.css`).
  `nbt.ts`, `schematicFile.ts` and `files.config.ts` deliberately keep their Node-compatible locations/imports.
- `contentStyles`/`tableStyles` share neutral local patterns without extra DOM wrappers. `ReferenceShared.css` and
  `PowerShared.css` no longer exist: their rules moved to owner modules (`PowerTab.module.css`, `AddonsTab.module.css`,
  `Guides.module.css`, `features/guides/powerWidgets/powerWidgets.module.css`). Header/sync states, file and
  recipe-status badges, tables, nutrition cells, section menus, guide headers and item icons
  (`shared/pack-data/ItemIcon/ItemIcon.module.css`; global `.item-icon`/`.smooth`/`.missing` removed) publish no
  component classes.

## Documents (file storage)

`/docs` (`/files` points there): whole storage in one list — search by name, author, task and schematic, filter by
kind, upload without a task, download, delete. Rule: schematic-library sources cannot be deleted from here.

- Service reports live in `/dev` (tabs «Краш-репорты» · «Логи»), not in «Файлы». Reports are stored on the pack server
  (`<DATA_DIR>/reports.db` + `reports/<sha256>`, `lib/reports.mjs`), uploaded by `tfc report`; the site reads them
  through the pack server (`FileReport` in `entities/file`). Row: type
  label, size, author, time, file count, note, inner file names, task link; buttons copy-for-agent
  (`Отчёт «…» — tfc-report:<id> — …/dev?report=<id>`), download, delete. `?report=<id>` opens the right tab,
  highlights and scrolls to the row.

## Tasks and plans

- Tasks: list, priority, Elo comparison («Что важнее?»: full ranking list, ⇅ between neighbour rows swaps their
  ratings, equal ratings → the raised one gets +1), groups (drag in the left list to reorder — writes `order`;
  desktop only, HTML5 DnD), resource checklist, attachments and gallery, place on the map.
- **Листинг пользователей**: справочник ников `users/{ник}` — пишется при каждом заходе (firstSeen/lastSeen, uid).
  В левом меню задач — раздел «Люди»: участники с их открытыми задачами, клик фильтрует список по человеку.
  «Исполнитель» в задаче — поле с подсказкой известных ников (можно вписать любой) плюс «Взять себя»/«Отказаться».
  Позволяет назначить задачу любому игроку/агенту, а потом сказать «запусти работу по назначенным задачам»
  (MCP `tasks_list assignee=…` уже умеет; `users_list` показывает участников).
- **Окно задачи**: важность, статус, группа, исполнитель и «Где» — одной компактной строкой без подписей (значки
  внутри полей). «Где» видно в строке меты («Где: x z или город»); у заданного места — чип с координатами и ссылка
  на карту значком; на узком экране важность уходит на свою строку и переносится по кнопкам. Порядок окна:
  название → мета → описание → планы → файлы → «Ресурсы и чеклист» (чеклист последним). Кнопка «Новый план» ставит
  план в очередь (строка-предпросмотр «План: <название>», крестик отменяет), кнопка в подвале меняет подпись на
  «Создать с планом».
- **Разделитель списка как в исходнике**: план или описание, набранное «1)», в просмотре рисуется со скобкой
  (у ol ставится data-delim по строке исходника, CSS-счётчик добавляет «)»), «1.» — с точкой, вложенные — «2.1)».
  В живом редакторе маркер вне курсора берёт разделитель из исходника (пакет cm-live-markdown).
- **Letter lists «а) / б)»**: not CommonMark, so `Markdown` pre-processes the source — a letter marker `X)` becomes
  `1)` of the same width (nesting by indent is unchanged), `ol[data-letters]` / `li[data-mark]` take the letter from
  the original source line, CSS shows `attr(data-mark)`. A list starts at a block start with any letter or
  mid-paragraph with `a)` / `а)`; then any letter; not inside fenced code; only `)` (so «т. е.» stays text). Task
  boxes `а) [ ]` toggle (TASK_BOX knows letters). Editor side — cm-live-markdown `letterLists`: Enter continues with
  the next letter and shifts the rest, Tab/Backspace/Ctrl+Enter work.
- **Task image gallery**: saved images and images of a new-task draft are one list, so a draft thumbnail also opens
  the full-screen view (the view says «не загружено — появится после создания задачи»). Hovering a thumbnail shows
  a cross that deletes the image after a confirmation (the view's trash does the same); on touch screens the cross
  is always visible.
- Sync status (`src/shared/api/sync.ts` + `SyncBadge`): Firestore uses a persistent local cache, so a browser that
  can't reach the server (e.g. failing App Check) silently shows its own copy; the site signals it (badges below).
  Subscriptions listen with metadata: header badge «нет связи» (fromCache > 6 s or `navigator.onLine` false, with
  unsent count), «отправка» (pending > 1.5 s), «ошибка сохранения» (rejected write, dismissable); a clock on a task
  card while its write is pending. To reproduce without a real outage: Firestore `disableNetwork` / `enableNetwork`.
  The host's PC that cannot pass App Check is undiagnosed (tracked as #435).
- Copy-for-agent button on each task row (`TaskRow`, small, faint until row hover): copies
  `Задача «title» — id <id> — <origin>/?task=<id>`. MCP `resolve` (task_get/artifact_get etc.) extracts the id from
  such a string or a `?task=`/`?doc=` link.
- Plans (Markdown docs) with items and a Gemini agent; `- [ ]` checkboxes toggle by click in view mode (plans and
  task descriptions).
- **Images in plans**: paste / drop / «Картинка» button → `prepareFile` (WebP ≤ 2560 px, as task attachments) →
  firestore-files with the plan's `taskId` (so they also show in the task gallery; deleting there breaks the plan
  image). Markdown `![подпись](file:<id>)`, placeholder `uploading:<key>` while loading (`src/lib/planImages.ts`);
  `Markdown` renders `file:` images everywhere; works in both the textarea and the live editor. Uploads carry meta
  `artifactId` (owner plan). On closing the plan (unmount / `pagehide`) files this editor saw and whose links are
  gone are deleted — not on every autosave, so Ctrl+Z can't resurrect a link to a deleted file. On opening, owned
  files without links older than 10 min are swept (crash, removal by another player).
- **When an image file is deleted**: the rule is «no references left» — before deleting, the site searches all plans
  and task descriptions; the file goes only if **no** plan and **no** task refers to it. The `artifactId` /
  `descTaskId` in the metadata is the «native» owner — a hint which files to check, not a condition for deletion
  (the pure rule is in `src/lib/planImageRefs.ts`). An image copied into another plan or task description survives
  deletion of the source plan and disappears together with the last reference; deleting a task works the same way.
  The sweep on opening also picks up files whose owner was deleted; it runs only when the list of plans and tasks is
  loaded fresh from the server — from the cache it may be incomplete. Accepted: guide bodies are not searched (the
  guide editor has no image upload) — a link to a file in a guide is not protected from deletion.
- **Live editor** (CodeMirror 6 `LiveMarkdown`, enabled wherever editing is switched on explicitly — read-only views
  stay `Markdown`: plans open in «Просмотр», guides open read-only; the plan textarea is live only with `?live=1`
  in the URL, stored in `localStorage` as `tfc_live_md`, `?live=0` turns it off). Lazy chunk ~100 KB gzip (`markdown()` is
  avoided — it pulls HTML/CSS/JS highlighting, +70 KB). Hides marks outside the cursor: headings, emphasis, links,
  items `[[id]]` (chips), checkboxes (clickable), bullets, quotes, hr, images; Enter continues lists. Tables render
  as a block widget (`StateField`, React `Markdown` inside) outside the cursor; click → raw row. Commands:
  Tab/Shift+Tab nest/outdent list items with their children (ordered renumbering of the first item; Shift+Tab at top
  level removes the marker), Tab/Shift+Tab move between table cells, Backspace right after a marker removes it,
  Ctrl+B/I/E, Ctrl+Shift+X, Ctrl+K link, Ctrl+Enter checkbox. Nested list markers: ordered items show outline
  numbers «3.1.», «3.2.1.», bullets repeat the dot per level «• •» — in `Markdown` (CSS counters, `ol start` →
  `counter-reset`; applies to every Markdown view on the site) and in `LiveMarkdown` (widget from the syntax tree);
  the source stays plain `1.` / `-`. Real IME and mobile keyboards are untested — host's check, #435.
- `MarkdownField` (lazy `LiveMarkdown` in a bordered field) is used in: plan «Текст», task description «Править»
  (autosave after 800 ms, like plans), guide editor form, schematic description, pack update notes, recipe hints.
  `onMediaChange` reports image srcs; `useTextImages` shares upload + cleanup for plans (meta `artifactId`) and task
  descriptions (meta `descTaskId`, files also carry `taskId` → shown in the task gallery). Deleting a task deletes
  its files unless another plan or task still refers to them.
- Autosave never clears «dirty» while newer edits are pending (`ArtifactPane`, also the textarea) — otherwise the
  old text is pulled back from Firestore for ~0.6 s and could merge with new typing (deleted list items «came
  back»). `LiveMarkdown` ignores its own echoed value.
- **Package `cm-live-markdown`**: the editor lives in its own repo https://github.com/Jason1258t/cm-live-markdown
  (sibling folder `../cm-live-markdown`): core `liveMarkdown(options)` without React, `cm-live-markdown/react`
  wrapper, `@codemirror/*` as peers, demo (`npm run demo`), Russian README. Site side —
  `src/components/LiveMarkdown/` only passes options: item token `[[id|4]]` (redrawn by `refreshLivePreview` after
  `loadItems`), images `file:`/`uploading:` via `imageSrc`, tables via our `Markdown`, Russian phrases;
  colours/fonts — `--lmd-*` variables in `markdown.css`. The site uses `^0.1.7`, which has: a standalone line
  `--- Label ---` renders a labeled divider and a standalone `--` renders an em dash outside the cursor (source
  unchanged; code, links, tables and custom tokens are excluded from dash replacement); `[text]`, `[text][]`,
  `[text][label]` and `![alt]` without a URL and without a matching `[label]: url` definition stay plain text
  (brackets visible, inline formatting inside still works; Ctrl+click ignores them — matches react-markdown's view);
  escapes (`\[`, `\*`…) hide the backslash outside the cursor.
- Release process: bump in the package, tag, push, then the user publishes — the npm account has 2FA
  (`npm publish --otp=…` is the user's step; npm stages the release until it is approved on npmjs.com, leaving a
  `0.0.0-stage` placeholder version) — then `npm i cm-live-markdown@^x` here. `npm publish` 404 = expired npm login
  (`npm whoami` → 401): `npm login` first.

## Create schematics (.nbt)

- Block replacement manually / by rules / by agent, removing a block, id check against the library, importing
  materials into a task checklist, shared **schematic library** (source + replacements + shape).
- Layout: sticky toolbar above the block list (smart replace + «Применить», favourites + «Подставить», filter);
  smart-replace and favourites panels collapse (one open, remembered); shape is behind the «Форма» button.
- Block list order: blocks missing from the pack library (not air) and without a replacement go first, removed
  ones last.
- Shape on download: crop to outermost blocks, margins (sides/bottom/top), «очистить пространство» = explicit air in
  all free cells (not for multi-palette schematics, up to 2M cells). Platform: N layers of a chosen block under the
  schematic (below the bottom margin); «пустая» — solid top layer, below only the perimeter without a floor.
- **Blocks without an item**: `public/blocks.json` (`scripts/mods/blocks.mjs`: blockstate files of all jars +
  vanilla, item from `loot_table/blocks/…`, fallback without `wall_`) — create:belt, belt funnels, powered shaft,
  glass/encased pipes, piston head, wall torches/signs, potted plants are recognised (name + icon of the placing
  item, `blockEntry`/`placedBy` in `shared/pack-data/items.ts`) and counted as that item in task materials.
  Replacement targets must be blocks (`isBlock`: block-only or item with `b`): pickers in the editor and layers show
  only blocks, the agent gets only blocks, download refuses non-block targets, favourites mark them «не блок».
  Old data without `b` — no check.
- **Favourite replacements** (`replaceFavorites`, shared): ★ on a replacement, smart completion — stairs/slabs/fences
  by name `<base>_<kind>` (`pages/schematics/model/replaceFavorites.ts`), batch apply with a choice when a block has
  several variants.
- **Layer editor** («Слои», `pages/schematics/ui/SchematicLayers/SchematicLayers.tsx`,
  `entities/schematic/schematicEdit.ts`): top view of one layer with icons and facing arrows, wheel zoom, drag pan,
  ↑↓ layers, layer below shown pale; LMB — replace (this block / same on layer / global), RMB drag — remove; Ctrl+Z
  undo, Ctrl+Shift+Z / Ctrl+Y redo (physical key, works in Russian layout; global replacements from the dialog are
  undoable too). **Selection**: a set of block indices shared by the layer view and 3D, dropped on any schematic
  edit; entry points — «Выделить» / «Выделить группу» in the cell dialog (group = edge-connected blocks of the same
  effective id on the layer, `connectedGroup` in `entities/schematic/schematicEdit.ts`, can also search in 3D);
  panel «Выбрано N блоков» (top right): replace / «Убрать» as one undoable edit, «Сбросить», Esc clears. 3D shows
  selected blocks as translucent accent cubes (respects the slice). Layer view clicks: double-click — select the
  group (replaces the selection), Shift+click / Shift+double-click — add the block / group, Ctrl/Cmd+click — remove;
  click on an empty cell closes the dialog, else clears the selection; plain click still opens the dialog. Area:
  Shift+drag — dashed frame adds the layer's blocks inside it (explicit air skipped); the frame may go past the
  edge; plain drag still pans. Shift is a **toggle** (no Ctrl/Cmd variants): Shift+click on a selected block
  unselects it, Shift+double-click unselects the group if the block was selected before, a frame whose blocks are
  all selected turns red and unselects them. **3D picking**: raycast against the schematic mesh (hit point nudged
  0.01 along the ray, floored → block cell); click — select the block, double-click — volume group, Shift — toggle,
  click past the model — clear; hover shows a wire box and the same block tooltip as the layer view. Groups (layer
  and 3D) count face, edge and corner neighbours — curved shells step diagonally. Delete / Backspace removes the
  selection (one undoable edit; ignored while
  typing in a field). **3D object by frame**: Alt+drag in 3D draws a frame (captured before OrbitControls; Shift+Alt
  toggles); `frameObject` in `entities/schematic/schematicEdit.ts` takes every block whose centre projects into the
  frame at any depth (respects the slice) minus background: air, schematic edges and planes. A plane = the
  frame-crossing blocks (in frame with a neighbour outside) assigned to their most-populated axis plane, spread 2D,
  ≥70 % made of 1–2 materials, and continuing outside the frame in ≥2 in-plane directions (a chimney wall continues
  only down); background = those materials flood-filled in that plane. The object's own material doesn't matter;
  crossing non-planar things (shafts, belts, a clipped chimney) stay in the object, cut by the frame. A part flush
  with a background wall (right chimney of kinematic_factory) is eaten as wall — tracked as #439. Selection panel
  has «Умная замена» (page rules or agent, as configured) and «Из избранного» (first favourite per id); `editCells`
  accepts a per-id mapping. Gotcha: after HMR the 3D view keeps the old instance without listeners — reload the
  page when testing 3D changes. Cell edits change the source itself: «В библиотеку» uploads a new file and deletes
  the old one. Adding blocks into empty cells is not supported — tracked as #444.
- **3D** («Слой / 3D», three.js as a separate chunk): simplified block shapes
  (`entities/schematic/schematicMesh.ts` — slabs, stairs, trapdoors, doors, fences, walls, panes, Create shafts and
  cogs, small stuff as cubes), hidden faces skipped, textures from an `/icons` atlas (block texture by id path, else
  item icon) or average colour; slice at the current layer. **Camera**: middle-drag (or Alt+LMB for trackpads)
  orbits around the point under the cursor (raycast hit; on a miss — the cursor ray at the old target depth,
  clamped to the mesh bbox; green dot while orbiting), own orbit code with pitch clamp, then OrbitControls target
  moved onto the view axis at the pivot depth; plain LMB — click picks, drag frames; RMB pan and wheel zoom stay in
  OrbitControls (`zoomToCursor`, `zoomSpeed` 2.5).
- CSS Modules with `camelCaseOnly` export the classes `.view3d`/`.view3dStats` as `view3D`/`view3DStats` —
  lowercase property access returns `undefined` and leaves the WebGL canvas only 17 px tall; the lazy 3D view and
  its loading fallback use the exported keys.
- **Block shapes and icons**: 3D — stairs with inner/outer corners (`shape`), ladders as a 1 px plate on the wall
  behind (`facing` — where it looks; IE scaffolding ladders stay cubes), Create funnels (wall/vertical — on the face
  they're attached to, belt funnel — at its belt edge), depot, belt, chutes, Simulated rope connector (knot at the
  attached face), TFC rope anchor (post), chests; invisible blocks (IE `fake_light`, barrier, light,
  structure_void) are not drawn. Sizes taken from models in jars (Create 6.0.10, Simulated 1.3.1, TFC 4.2.9).
  Layer view: flat texture only for a full cube with its own texture; other shapes or a borrowed `t` (Create gearbox
  → shaft texture, stairs → planks) — the rendered model `g`.
- **Real block models**: builder `scripts/mods/block-models.mjs` (run by `mods.mjs`, jar cache `.done-v23` unpacks
  `blockstates/`, vanilla `.done-v5`) writes `public/block-models/<ns>.json` — blockstate variants/multipart →
  models (geometry deduplicated separately from texture slots), elements with from/to, rotation, faces (uv,
  rotation, cullface, tintindex); OBJ models (Create blaze burner, valve handles, crushing wheel; IE `ie_obj`) as
  triangles; wrapper loaders (TFC leaves and plants, Firmalife shelves) → their base model; `composite` children.
  Face textures are copied into `icons/` (paletted TFC textures drawn by the engine). Size: 11.3k blocks, ~11 MB
  raw / ~1.06 MB gzip in all, TFC file 190 KB gz, Create 80 KB; +4.3k textures (~4 MB) in `icons/`; build ~36 s
  with a warm cache. Site `entities/schematic/blockModels.ts` loads only the namespaces of the schematic's blocks
  and bakes faces like `FaceBakery` (variant x/y, element rotation + rescale, face uv rotation, uvlock approximated
  as world-aligned default uv, cullface after rotation); `schematicMesh.ts` uses them and falls back to `shapeOf`
  when a block has no model (BE-rendered: chests, Create belt; IE machine parts, Firmalife greenhouse panels) or
  the model is known to be incomplete (`CODE_DRAWN`: Create fluid pipe — the jar model is only walls, rims are
  code). Layer editor: top view baked from the model's up-facing faces (`blockTopView`, lower faces darker), else
  the old icon. Limits: tint colours are guessed by block name (code decides in game), no AO/emissive/animation,
  weighted random variants take the first — tracked as #444.
- **Create fluid pipe in 3D**: the jar core walls (multipart) plus the parts the game adds in code —
  `fluid_pipe/{connection,rim_connector,rim,drain}/north.json` copied into `entities/schematic/schematicMesh.ts`
  (`PIPE_PARTS`), turned to each connected side; which part by the neighbour as in
  `StandardPipeFluidTransportBehaviour.getRenderedRimAttachment` (Create 6.0.10, decompiled): straight pipe →
  pipe = connection, bend → rim_connector, empty/glass/encased/non-connecting pipe → rim, pump facing it → nothing,
  other pipes/valves/pumps → rim_connector, anything else → drain (fluid capability assumed). Layer view unchanged
  (icon).
- **Copycats in 3D**: copycat blockstates point at `block/air`, the game cuts the shape out of the material's
  model. `entities/schematic/copycats.ts` — registry of shapes by block id from mod code (Create 6.0.10 `AllShapes`
  STEP_BOTTOM/TOP, CASING_3PX; Copycats+ 3.0.8 `CCShapes`: slab, byte, byte panel, half panel, layer, slice,
  corner/vertical slice, vertical step, beam, board, slope as an 8-step staircase, stairs) and materials from the
  schematic block nbt (`Material`, or `material_data.<part>.material` for multi-part Copycats+); the schematic's
  replacements apply to materials too, none — `copycat_base`. Each box face gets the material model's largest face
  texture from that side, uv by position. Layer view still shows the icon; Create: Connected copycats and the
  vanilla-like Copycats+ doors/trapdoors/fences/walls are not covered — tracked as #444.
- **Block-entity data fixes on download**: `packages/core/src/schematicBlockFixes.ts` — rules by mod, run by
  `applyEdits` on every block after replacements. Copycats+ 3.0.8 `MigrationManager.migrateStructure` runs inside
  `StructureTemplate.load` on the schematic table: a multi-state copycat (board, byte, byte panel, half layer, slab,
  stacked/vertical half layer) with single-copycat data (`Material`) → IllegalStateException; the table has
  already taken the blank and gives nothing. Such data is dropped (copycat without material). A single Copycats+
  copycat with `id: create:copycat` would NPE in the same method — id rewritten to `copycats:copycat`. The game's
  `SchematicItem.loadSchematic` fails on such a download with exception (41,1,3) — the 7 blocks are
  `MultiStateCopycatBlock` subclasses. No library source has such data — only site replacements create it, so
  direct uploads need no addon fix.
- **Copycat materials in the file**: `applyEdits` applies the replacement map to copycat materials too
  (`replaceCopycatMaterials` in `schematicBlockFixes.ts`, same target as the 3D preview — `copycatMaterialTarget`):
  `Material`+`Item` (Create `CopycatBlockEntity`) and `material_data.<part>.material`+`consumedItem` (Copycats+
  `MaterialItemStorage`) change together; removed/air → `create:copycat_base`, item air/0; an empty item next to a
  material (part filled by the Copycats+ migration) stays empty. Create resets a copycat whose item doesn't place
  the material block; Create Schematic Checker (`NbtFunc.NBTCheck`) flags item ≠ material or count ≠ 1.
  `countBlocks` counts copycat materials, so materials found only inside copycats show up in the block list.
- **Create parts drawn by code**: builder `block-models.mjs` adds `pm` (path → model) with every `models/block/**`
  of mods in `PARTIAL_NAMESPACES` (Create: 1887 incl. 444 never referenced by blockstates; create.json ~140 →
  ~230 KB gz). Site `partialQuads(ref, turns)` (blockModels.ts) bakes one with turns around the centre;
  `entities/schematic/createParts.ts` — registry by block id from Create 6.0.10 visuals/renderers: belt
  (BeltRenderer: start/middle/end + bottom, diagonal, pulley), gearbox halves, encased shafts/chain
  drive/adjustable gearshift/speed controller/pistons (shaft), clutch/gearshift/sequenced (split halves), creative
  motor, cuckoo clock, encased fan (half + propeller), drill head, pump cog, millstone inner, crushing wheel,
  powered shaft, crafter cog, press (shaft + head), mixer (cog, pole, head), deployer (shaft, pole, pointing hand),
  encased cogs (shaftless cog + halves by top/bottom_shaft). Machines at rest (press head up, deployer retracted).
  Missing `pm` (old data) → the old look. Not drawn by code (absent from the registry): mechanical arm, steam
  engine, flywheel, hand crank, saw, water wheels, bearings, gauges, funnels/tunnels flaps — tracked as #445.
- **Chests in schematics**: vanilla and TFC chests have no block model (ChestRenderer). The item-icon registry
  `scripts/mcp/models/` handlers take an optional `block(id)` → `{ rotate: 'facing', variants(ctx) }` (`chestBlock`
  in `minecraft.mjs`: single + double halves `createDoubleBodyLeft/RightLayer`, textures `*_left`/`*_right`);
  `codeBlockModel` (index.mjs) → `codeBlock` (render.mjs) → `icons3d.blockCode` → `writeBlockModels({ codeBlock })`
  turns the quads into OBJ triangles and writes variants `facing=…,type=…` (south = y 0, ChestRenderer
  −facing.toYRot). 75 blocks; entity chest textures copied into `icons/`.
- **Library preview** (`entities/schematic/schematicRender.ts`): on save the browser draws a 480×320 webp
  (~15–20 KB) with replacements into the `preview` field (rule: ≤300k chars); old records have a «нарисовать
  превью» button.
- Library is a plain list; clicking opens a right panel: preview (draw/redraw), title and description (Markdown,
  `description` ≤ 4000 chars), edited in place, saved on blur.

## Building generator

- Round volumes (`shape: 'round'` — oval inscribed in w×d; `inPlan` is shape-aware, so walls/openings/floors work
  unchanged) with roof «конус» (ellipse distance field, stairs face the centre by the dominant axis); «шедовая»
  roof (`sawtooth`, `tooth` 3–12: shed teeth with a pane strip up to the previous tooth top); chimney height above
  the roof `chimneyH` and section `chimneySize` 1|2. Types: «Цех с шедовой крышей», «Склад» (ribbon windows high
  up), «Котельная» (2×2 chimney 14 above the roof), «Силос / башня» (round, cone). Forms: «С пристройкой» (lower
  wing on the south side, shared wall), «Двор» (ring, courtyard ≥ 3×3).
- Roof pitch 2 («крутая» 2:1 — full block every 2 in, steps on both rows) and `upturned` (gable/hip, overhang ≥ 1:
  corner outline cell raised by 2, its edge neighbours by 1). Stacked volumes: foundation only under cells with no
  building below; a shared tier row (upper volume's `y0` = lower one's top) becomes a slab row («ceiling» if any
  volume tops there, else «floor» by `(y - y0) % floorH` over any containing volume); a lower volume's roof is
  suppressed where an upper volume's plan covers it (`inPlan` of any other box with `y0 > b.y0`). Forms «С
  эркером» (3–5×4 south bay, `lower: 1` when multi-floor, own gable roof, grow = 1) and «Ярусы» (up to 3 volumes,
  each −4 per side and −1 floor, standing on the previous top). Styles «Скандинавский» (pitch 2 gable, birch planks
  - spruce log corners/bands, spruce plank roof) and «Японский» (hip pitch 1, overhang 2, upturned; white wattle +
    rosewood frame every 3, `tfc:rock/bricks/basalt` roof). Family axis regexes (`^basalt` etc.) apply only to
    single-segment ids, so tfc basalt bricks don't get a bogus `axis=y`.
- **Copycat + material pairs in replacements**: `packages/core/src/copycatPairs.ts`. A filled copycat is counted as
  one row `block+material` (per filled part), not as the copycat and its material apart; `+` never occurs in a
  block id, so pairs live in the same `{from,to}` lists (library, favorites, MCP `schematic_put`). `from` pair —
  only those copycats; `to` pair — place that copycat with that material, works from any block (stairs →
  `copycats:copycat_slope+<material>`, slab → `copycats:copycat_slab+<material>`). `resolvePairs` applies them per
  cell on the clone in `applyEdits`, before plain rules; a material chosen by a pair is not touched by plain rules.
  Plain rules on a copycat or a material still reach pairs without their own rule (row shows «Сейчас: …»,
  `inheritedTarget`); old saved rules stay valid via `hasBlock` and get their own row. BE data from Copycats+ 3.0.8
  `CCBlockEntityTypes`/`MaterialItemStorage`: single-state `copycats:copycat` / `create:copycat` with Item +
  Material, slab `copycats:multistate_copycat` with `material_data.<bottom|top>` by `type`. Other multi-part (byte,
  board, half layers) depend on properties plain blocks lack, cogwheel/shaft/pipe/sliding door have other BEs,
  `create_connected` copycats not studied — those stay plain targets (`canHoldMaterial`). 3D with pair rules draws
  the exported file. Layer editor: pairs are placed in selected cells, in the menu and via favorites (`editCells`
  writes the new BE data into the source); selection, groups, legend, hover and «такие же» work per cell by
  `cellKey`/`cellTarget`, 2D draws the material with a copycat icon in the corner. A cell with different materials
  in its parts is shown by the first one. Stairs → slope keeps `facing`/`half`, inner/outer corners become straight
  slopes.
- **Copycat trim** — `details.trim` {slopes, surround, cornice, lattice} (`spec.ts`, `trim.ts`). Slopes:
  roof/eave/verge stairs → `copycats:copycat_slope`, slabs → `copycat_slope_layer` (layers 2), block choice without
  the family (any full block of the role goes into the cell's `mats[i]`). Surround: `create:copycat_panel` in the
  empty outside neighbour of every lintel/sill/jamb cell, facing out, keeps the source role. Cornice:
  `copycats:copycat_beam` in the cell under the outermost eave cell (edge = neighbour against the rise direction
  `(f+2)%4` not roofed), axis across the slope. Lattice: glass → role «Переплёт» (`cpane`) only when
  `roles.lattice.on !== false` and it has blocks. `toNbt.ts`: a cell with a material writes BE nbt
  (`copycats:copycat` / `create:copycat` by prefix; Item = material, count Int 1, Material.Name) — NBT shapes from
  decompiled Copycats+ 3.0.8 / Create 6.0.10 (single-state BE; the game drops the material if Item does not place
  it). `materials()` counts both the copycat and its material. Render shapes in `entities/schematic/copycats.ts`:
  slope_layer (CCShapes: base = layers>4 ? 4(l−4) : 0, top = min(16, 4·layers)) and pane (post + side arms). UI: 4
  checkboxes in «Отделка», role «Переплёт» visible when trim.lattice is on.
- Palettes: `packages/core/src/building/palettes.ts` — materials apart from the style; host priority: concrete and
  bricks, industrial. Style «Индустриальный» (pitch 0.5, plinth 2, `piers` — solid wall columns between window
  columns take the frame role), type «Цех». 7 industrial palettes (Create Deco bricks with their corner variant,
  IE concrete/steel, clinker, Create andesite) + 10 TFC ones. Family rule for IE prefixes (`stairs_x`, `slab_x`).
  UI: palette select (fitting the style first), «Применить пресет» / «Только палитру». The colour builder skips
  interlaced/broken PNGs instead of failing the pack build.
- Brush: selection in 3D — click (Shift adds/removes), frame = visible solid blocks with an open face, «выделить»
  on a role row = all its cells. Selection panel: «Сделать ролью» (keeps stair/slab/glass shape), a block (same
  shape of the chosen material, else full), «Воздух» (also Delete), «ничего», reset. Overrides live in
  `spec.overrides` in spec coordinates; applied only where the building still has a cell (role ≠ empty) — others
  are `gen.lost`, shown as «не применены» with a remove button (no floating blocks after shrinking). Undo/redo
  (buttons, Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y) over the whole spec, edits within 0.7 s merge into one step; selection
  resets when the grid size/offset changes.
- Page `/builder` (`pages/builder`): presets, volumes, openings, details, texture degree + seed; 3D via the shared
  `SchematicView3D` from `@/entities/schematic` (`[data-schematic-view] ~ .hint` keeps the overlay hint on top);
  hover shows role and block, the eye button highlights a role's cells; roles panel lists roles with cells plus
  their parents (timber has no plain wall cells, infill takes the wall's blocks); per role — chosen blocks (order =
  share, manual weight), search, pattern, «Подобрать» (picker groups). Output: materials, download .nbt,
  save/update in the schematic library with `building` (BuildingSpec) in the record — library rows with it get a
  generator button, `/builder?from=<id>` reopens. Update re-uploads the file and removes the previous one. Library
  save/open lives in `entities/schematic/librarySave.ts` (shared by both pages).
- Colours: `block-colors.json` if published, else computed in the browser (~5–16 s, blocks with their own block
  texture and a 3D icon; machines with block textures can still appear until the published file adds full-cube
  info).
- Core `@tfc/core/building/*`: `spec.ts` (BuildingSpec v1), `presets.ts` (styles stone/timber/log, types
  house/barn/workshop, forms rect/L/T/U → `makeSpec`), `massing.ts` (walls on the 8-neighbour outline of the volume
  union — junctions open), `openings.ts` (facade runs over the whole grid, door on the longest run of its side),
  `roof.ts` (distance field: gable/hip/shed, pitch 1 and 0.5, overhang 0–2; overlaps keep the higher roof inside a
  volume's plan → valleys; gables and attic air), `roles.ts` (corner/quoins, plinth, belt, lintel/sill/jamb with
  side extension, frame/infill, eave/verge), `fill.ts` (texture degree 0–4: exact shares by noise rank, patches,
  gradient; stair shape = vanilla `getStairsShape`), `toNbt.ts` (DataVersion 3955), `generate.ts`.
- Picker: `color.ts` (Lab, CIEDE2000 — matches Sharma reference values), `similar.ts` (groups family / close /
  lighter / darker / textured; score 0.45 colour + 0.25 family + 0.15 tags + 0.15 spread), data
  `public/block-colors.json` from `scripts/mods/block-colors.mjs` (side texture of the first model; not on Hosting
  until the host rebuilds and publishes).

## Datapacks, KubeJS scripts, recipes, tags

- **Datapacks**: template / replace / remove recipes, arbitrary files, zip, «К задаче», «Сохранить как файл» (zip
  in Documents without a task, replaces a file with the same name), checks (stale source, missing items, **«KubeJS
  удалит»**), export as a KubeJS script. «Ставить в мир» flag (`install`, «в мир» badge) — for the `tfc` app; test
  packs are not flagged. Files are built by `packages/core/src/datapackFiles.ts`, shared with Node.
- **KubeJS scripts** (`kubejsScripts`, list under datapacks): file name, text, «Ставить на сервер»; edit, download,
  delete; the «KubeJS удалит» builder saves a script via «На сайт». Installed by `tfc pull kubejs` (datapacks —
  `tfc pull datapacks`, schematics — `tfc pull schematics`). Schematic replacements and shape — shared module
  `packages/core/src/schematicFile.ts`.
- **Recipes**: full catalogue without limit, statuses including KubeJS, **builder** to work around removals.
- **Tags**: members by mod and KubeJS, search by id and content, datapack edit editor (add / remove / replace).
  Tag kind is a coloured label (items / blocks / fluids / entities); same id in another kind links to it. Datapack
  check warns when a recipe references a tag absent from items and fluids (block tag or non-existent) — the slot
  would be empty in game.
- Install selector: datapack cards on `/datapacks` have a three-way `Segmented` selector («Не ставить / В мир /
  В сборку», `installTarget: 'world' | 'pack'` with `install: boolean` kept for backward compatibility). When set
  to «В сборку», `tfc pull` installs the ZIP directly from the site card into `kubejs/data/tfc-plans-<id>.zip`
  without requiring a selected world or separate `confirm`, and cleans up matching world duplicates.
- The «Куда ставить датапак» switch follows the published snapshot: a card in `kubejs.json` → `datapacks` shows
  «В сборку», locked, with a `tfc datapacks unconfirm <id>` hint; published `kubejs.json.datapacks` supplies
  path/hash/confirmer without Firestore reads; a later card edit leaves the pinned version active and the UI
  explains retesting through `tfc datapacks unconfirm`. The value is derived on render; the card's
  `install`/`installTarget` are not written. Labels follow the published snapshot and can lag the server's build
  queue — the site learns of a confirm only after pack data is published.
- Shared datapack validation rejects empty/dot/parent path segments before export/write, matching CLI delivery; an
  own block-tag does not hide a missing item/fluid-tag warning in the recipe editor. MCP uses the same path
  validation and tag-kind rule.

## Reference

- Card topics: «Мир и ресурсы», «Предметы и рецепты», «Еда и сельское хозяйство», «Электричество», «Мультиблоки»,
  «Квесты», «Все гайды». Topic contents use the sidebar/mobile section list described in «Wiki navigation» above.
- Metals and food respect the pack datapack (`kubejs/data`): a record with the same id replaces mod data
  (aluminium 1550 °C instead of 1740), metals table shows a «kubejs/data» badge.
- Ore smelting and chains are recomputed by `npm run kubejs` from recipes that remain in game (mods + `kubejs/data`
  − KubeJS removals + script additions; input/output replacements and tag edits by scripts are not counted). All 48
  graded ores smelt directly, 10/20/30 mB (`ore.js`).
- `event.recipes.tfc.heating(...)` from scripts is parsed fully (ingredient, temperature, fluid) per the schema in
  the KubeJS TFC jar; other mod helpers — still without full JSON — tracked as #446.
- Pack oddity: aluminium as a metal is 1550 °C (`fluid_heat`), bauxite melts by recipe at 650 °C
  (`metal_temperature.aluminum` in `const/tfc.js`).
- Fuel is one tab with sub-sections: solid (no wood) and liquid with oil (`?tab=fuel&sub=liquid`; old `tab=liquid`
  redirects). Liquid fuel separates CDG burner and the ordinary blaze burner (Create Liquid Fuel). The comparison
  lists concrete fluid IDs, modes, consumption and time per bucket, with a simulated CDG valve. CLF `compat`
  resources from any namespace are merged with KubeJS by resource ID in shared `liquidFuel.ts`, used by both the
  site and MCP; a shared tag never extends CLF compatibility to other fluids. Source is preserved. Fuel namespaces
  are checked against installed jar mod IDs; compatibility folders do not imply an installed mod. Jar extraction
  includes `data/<ns>/compat`; cache marker v24 invalidates the old incomplete extraction. Reference and KubeJS
  JSON requests revalidate the browser cache, so a data publication is visible on reload. CDG heat uses Java float
  arithmetic (ethanol 0.9 does not reach the double 1.8 threshold); consumption counts drain events over its
  40000-tick cycle. CLF consumption is the long-term average; initial buffering is explained. TFC/Wooden Cog
  temperature is explicitly outside the comparison.
- Food (plan `docs/plans/food.md`): products, composite meals with calculators, cooked meals by method. Вкладка
  «Еда» (`MealsTab`) стилизована локальными классами `MealsTab.module.css`; зависимостей от `ReferenceShared.css`
  и `:global` в ней нет.

### Quests

- `/reference?tab=quests` («Квесты»): the pack's FTB Quests book from `public/quests.json` (published by the pack
  server, part `quests` of `npm run pack`). Sidebar — chapter groups and chapters (a select on phones); chapter
  map — quest nodes at their book x/y with dependency lines and item icons (quest icon, first task item, or first
  member of a tag); quest card — subtitle, description, tasks (item/tag chips link to the item catalogue and
  tags), rewards, «Откроется после» and «Открывает» (also across chapters). Search across the whole book (`find=`).
  URL: `ch=<filename>`, `quest=<id>`. Formatting codes are stripped; custom PNG icons and `{image:…}` are not shown — tracked as #446.

### Geology

Tab «Геология» (`/reference?tab=geology`, `pages/reference/tabs/GeologyTab/GeologyTab.tsx` + `model/geology.ts`):
intro from the TFC field guide (`the_world/geology`), 21 rock cards with ru/en name search (also by ore name →
rocks hosting it) and a category filter. Static facts from TFC 4.2.9 jar in `model/geology.ts`: categories/acidity
(`Rock` enum), tool durability (`TFCTiers`), flux (`#tfc:fluxstone`), igneous-only rock anvils, layer relations
from the only world preset (`overworld.json` `rock_layer_settings`). Tuff is in no layer but is placed by surface
builders (stratovolcano strata, tuff rings of shield volcanoes, badlands; TFC Real World keeps those biomes) — its
card lists those places. Ores per rock — live from `reference.json` veins (`kind: 'ore'`); «жилы →» opens «Руды»
with `?rock=` preselected. Re-check the constants on a TFC update.

### Botany

Reference tab, side menu: crops / bushes / trees. Climate ranges, fruits and seeds, T/humidity filter; from mod
code — N/P/K use, crop type, monthly season calendar, sapling growth, ripening time (growth multiplier from server
config), month length from the world save, crop yield from loot tables, where the plant spawns naturally, fruit per
harvest, server sapling timings, calendar in game hours, light and soils, where the harvest goes (without composite
meals), death of overripe crops. «Теплица» sub-tab (Firmalife): 63 plants, bed, wall material by tier,
fertilisers. Grapes: seasons, growth speed and harvest quality conditions from code. Greenhouse ripening time.
Card: range bars, fertiliser blocks, calendar with month labels. `.class` parsing — `scripts/mods/classfile.mjs`.

### Multiblocks

- `?tab=multiblocks&mb=<name>`: 24 IE structures and 4 Advanced TFC Tech from jar templates
  (`scripts/mods/multiblocks.mjs` → `public/multiblocks.json`, `public/multiblocks/*.nbt`).
- 3D view — the schematics editor's three.js view (`SchematicView3D`); CSS 3D only without WebGL — and top layer
  view with slider, mirrored variant, hammer-strike block (from code), materials with IE tag substitutes
  (scaffolding, sheet metal, storage; hopper and tank — any sheet metal), energy use from `power.json`, recipe
  links, book text (IE — English as in game; Advanced TFC Tech and TFC-IE Crossover — Russian), .nbt download.
  Arc furnace — TFC-IE Crossover variant (TFC fire bricks).
- «Постройка | Итог» toggle: finished-machine model from jar (OBJ + textures, three.js,
  `scripts/mods/multiblock-models.mjs`), aligned with the build cells (exact for all 27). Missing for the
  excavator bucket (drawn by code); moving parts not shown; animated textures — first frame — tracked as #445. Texture V: every model reads V the standard OBJ way (both `neoforge:obj` with `flip_v` and `ie_obj` take
  `1 − v`), so the viewer always keeps `flipY = true`; the `flipV` field in data is ignored.
- Guides section «Мультиблоки» (`?tab=guides&sub=multiblocks`, `section: multiblocks`): widget `::multiblock id=…
[full] [materials]`; articles mb-assembly, mb-tfc (arc furnace from fire bricks, IE blast bricks not craftable
  in the pack, smelter via KubeJS), mb-coke-oven, mb-excavator.
- Firestore guide `ie-mineral-veins` covers surveying, core samples, mineral outputs from IE and TFC-IE Crossover,
  and `/ie mineral`; the excavator guide links to it. `coe-prospecting` lists all 27 translated vein names and IDs
  and documents `/coe locate`, `setvein`, `removevein`.
- Group «Добыча Create» (Create Ore Excavation): coe-prospecting — veins (chunk, «one per square», infinite,
  Chinese names from the pack script), detector, atlas, sampling drill, table of all veins; coe-drilling — setup,
  iron drill suffices, 30 rpm steps, 256 SU per rpm, calculator. From mod code and pack scripts. Pack oddities:
  the gem vein drops all 7 gems per cycle (the script expects «one of seven»); the script removes the water vein —
  the pump rig is useless.

### Electricity (plan — `docs/plans/electricity.md`)

- Каркас `PowerTab` (`.power` и отступы его абзацев) локален в `PowerTab.module.css`; таблицы `PowerIeLoads`
  («Сеть IE» и набор нагрузки для калькулятора гайда) — в `PowerIeLoads.module.css`. Общие правила `.power-*`
  остаются в `PowerShared.css`, поскольку нужны гайдам, аддонам и загрузкам IE; остальные потребители тоже остаются
  на нём.
- How Create (SU), Electro Energetics (V/A/W) and IE (FE/t) relate: conversion rates and calculators for
  generator, motor, W ↔ FE; EE loads under voltage and device limits; IE wires and generators. Formulas and
  defaults from bytecode (`scripts/mods/power.mjs` → `public/power.json`), settings from server config («сервер»
  badge on changed ones).
- EE generator: stator = 3 «magnets» for the rotor, 144 W per rpm, shaft pays ≈ 1 SU per 1 W (+6 SU/rpm per
  rotor); the generator → motor loop loses ~21 % (the «8 W per SU, loop in profit» figure was a parsing error).
- Rectifiers (and any EE diode bridge) on a generator are unstable at `simulation.microTicks = 1` (server): the
  diode is linearised from the previous solve. Solved by the addon (diode-free rectifiers, now EE Extras).
- EE diode above ~9 mA — 0.8 V + ~5.6 Ω (code + simulation).

## Guides

- The reference home has a «Химия» tile linking directly to the chemistry section of «Гайды».
- Firestore guide `chem-vat` covers unpowered reactions, the controller screen, Create pump plumbing, liquid and
  gas outlets, item transfer, temperature, pressure and vent controls (per the pack's Destroy 0.4.6-eligibbs jar).
- «Гайды» (`?tab=guides[&sub=<section>][&g=<id>]`) is the only catalogue of reference articles. Sections and groups
  come from the guides themselves (`section`, `group`); labels, intros and order — `guideSection` in
  `src/features/guides/guideMeta.ts` (an unknown `section` shows under its id, last). Current sections: `power`,
  `logistics`, `mining`, `multiblocks`, `chemistry`, `site`; to add one, set `section` on a guide (`guide_put` or
  the editor's «Раздел» select) and add a label there. Left nav — sections with counts, groups of the open
  section, search over all guides; phone — a section select. One kit for all sections: power formulas/widgets
  - `::multiblock`. The «Гайды» subtabs of «Электричество»/«Мультиблоки» no longer exist: `legacyReferenceTarget`
    sends `tab=power|multiblocks&sub=guides` to the catalogue; `?g=` finds the article whatever `sub` says. The
    catalogue reads every non-addon guide (≈50 docs per visit). Addon authoring stays at `/addons?sub=guides`.
- Guide embeds for every section (`features/guides/commonWidgets.tsx`): `::craft recipe=<id>` — `RecipeGrid`
  (`shared/pack-data`, parser `craftGrid.ts`): shaped/shapeless/TFC advanced/Create mechanical crafting up to 9×9,
  empty cells, tags and alternatives cycle (static under reduced motion), result count, KubeJS status badges; the
  same grid sits above the JSON in the recipe catalogue and serves multiblock guides. `::schematic id=<card>
ver=<updatedAt> [layer=N] [materials]` — a library card via `entities/schematic/library.ts` (1 doc read + file
  chunks, cached per tab, loads when scrolled near), replacements and shape applied with the same `applyEdits` as
  the download button, then `entities/block-structure` (`shapeFromNbt`, copycats by material). Missing card /
  unreadable file / card edited after `ver` are shown explicitly. Editor: «Рецепт…» (by output item) and «Схема…»
  (library search with previews) insert the widget line; MCP `schematic_get` prints the same line. There is no
  `::pumpjack` widget — the CDG guide uses two library schematic cards. Tags the site doesn't know show the tag
  tail instead of an icon (`c:*` from NeoForge).
- `entities/block-structure/BlockStructureViewer` is the viewer in «Мультиблоки» (IE keeps «Итог», mirror, hammer
  block, material alternatives): layer slider, x/z axes, click-to-select (cell, cube or material → all such blocks
  highlighted, name/props/coords), container-width layout for narrow previews and phones; over 3000 blocks —
  layers only. The schematics page keeps its own three.js editor (not switched to this viewer).
- The schematics editor's three.js view is the reference for schematic rendering. `SchematicView3D` lives in
  `entities/schematic/ui/SchematicView3D` (exported lazily from `@/entities/schematic`) and is used by the editor
  and by `BlockStructureViewer` in `viewer` mode (LMB/finger rotate, Ctrl+wheel/pinch zoom, plain wheel scrolls the
  page, «Вернуть вид», mirror via a holder group, hammer-block outline, layer slider = cut, selection = marks).
  Guides pass the card's parsed NBT; IE shapes go through `nbtFromShape` — models, partial blocks, copycats by
  material and schematics over 3000 blocks are drawn as in the editor. CSS 3D remains only as the no-WebGL
  fallback (≤3000 blocks, rough forms). Editor: materials of the layer or the whole schematic with search, click
  selects all such blocks, «Все такие же» and the selected block's name/id in the selection panel, x/z axes on the
  layer canvas, materials under the view on phones. The data builder `scripts/mods.mjs` adds NeoForge universal
  jar data (`c:*` tags) right after vanilla (version from the snapshot's loader, locally from the addon platform);
  the recipe grid shows TFC `fluid_content` as the fluid's bucket with mB and unknown mod ingredients by type name
  with a JEI hint.
- Section `addon` — addon pages `/addons/<mod>` (guide id `addon-<mod>`), not listed under «Гайды»;
  see [addons.md](addons.md).
- Articles live in Firestore `guides`, editable on the site by anyone, with revision history; calculators are
  described in the article as ```calc blocks, see [docs/plans/guides.md](../plans/guides.md);
  `npm run guides -- pull|push` — files ↔ database.
- Electricity articles: first generator (assembly, stator orientation, sizing calculator); optimal generator mode
  (load model from code, ~100 A optimum; sizing and check calculators, load set from IE machines); «Сеть IE» tab —
  IE and Advanced TFC Tech consumer tables (multiblocks by pack recipes, devices by config); rectification (who
  needs DC, schemes, EE diodes and microTicks, rectifier calculator); AC pump (pump speed by ticks); long-distance
  line (wires with allowed current, transformers, grounding, line calculator); EE ↔ IE (converter: FE only through
  the back face, pulls/pushes itself, limit U²/20, IE connector, calculator); electric motor (U²/R SU headroom at
  any rpm, «🔓» mode, idle ≈ 21 % of draw; on raw AC with microTicks = 1 the SU headroom wobbles — averaged over
  only 3 solves); heater (Create basin — heated only, Farmer's Delight; always 45 Ω in the grid but heats by
  setting — server 15 Ω makes it 3× «hotter» than it draws); battery (cell 24 V / 0.1 Ω / 10 Ah ≈ 214 Wh,
  calculator; vs IE capacitors — HV ≈ 1333 Wh per block vs ≈ 428, but via converter); protection (fuse and breaker
  heat like a wire: rating below the wire's continuous current; breaker also trips instantly above 5× rating; arc
  on break above 1000 V); «Горят провода у генератора» (`wire-burn`: generator 100 A at full load, up to 200 A
  when overloaded, insulated copper burns from 121 A; second cause — lower-voltage consumers without a step-down
  transformer).
- «Аддоны» has two sub-sections: «Аддоны сборки» and «Как написать свой» — six from-scratch articles for
  programmers who never wrote mods (jar and loading, JDK 21 + IDEA + MDK, first block with resources, compileOnly
  on jars from `mods/` and the TFC calendar, mixins, testing and release). Mixin caveat: a wrong method name with
  `defaultRequire: 1` crashes startup. The articles recommend NeoForge 21.1.248 (the pack minimum; TFC needs
  ≥ 21.1.234). Dev environment — `~/.gradle/local-tools` (JDK 21, Gradle 8.14.3).
- «О сайте» (`?tab=guides&sub=site`, section `site`): eight `site-*` articles (overview, tasks/plans/files,
  schematics, datapacks/recipes/tags, item search, reference and map, updates and addons, how to edit guides). The
  «проверено в игре» badge is hidden in this section. `[[id]]` inside code spans/blocks is shown literally, not as
  an icon — across all site Markdown.

## Onboarding hints

First visit — «Знакомство с сайтом» (header), then on first entry into each section 1–4 steps with highlighted
elements (`lib/onboarding.ts` — texts and selectors, `widgets/onboarding/Onboarding/Onboarding.tsx`). Skippable
(Esc, «Пропустить»), «Больше не показывать подсказки» disables all; «?» in the header — show again, toggle, reset.
Shown state — Firestore `onboarding/{uid}` (anonymous uid, i.e. per browser) + localStorage copy. If a step's
target isn't found in 2.5 s — the step is centred.

## Site analytics

- Own log in Firestore, no Google Analytics. `src/shared/api/analytics.ts`: events buffered in memory, one batch
  every 30 s and on tab hide → `visits/{id}` (one doc per tab visit: uid, nick, device, `events[]` ≤ 400,
  `expireAt`) + `visitDays/{YYYY-MM-DD}` counters via `increment` (visits, views by section, actions, searches
  incl. `<where>:пусто`, events per nick).
- What is recorded: section views (`VisitTracker`, path + `?tab=`), `?task=` / `?g=` opens, all store writes
  (`tasks.status` with target status, `tasks.assignee/checklist/rating`,
  `<collection>.create/edit/delete`), file upload, any `a[download]` click, guide save, Gemini calls (no text),
  search text + result count in tasks, plans, schematics, recipes (+ recipe by item), tags, item search,
  ores/fuel/food/metals (`useSearchTrack`, 1.5 s debounce). Not tracked: botany, meals, map, guide search — tracked as #446.
- Not recorded: dev server, nick `ClaudeTest`, browsers with «не считать меня» (localStorage `tfc-analytics-off`).
  Dev check: localStorage `tfc-analytics-dev=1` → visits marked `dev`, day counters in `dev-YYYY-MM-DD`; console
  `__analytics.analyticsDebug()` / `.flush()`.
- `/stats` — hidden route (not in the menu): period today/7/30, tiles, visits per day, sections (views, people,
  time from view→next view/hide, idle capped at 30 min), actions, «искали и не нашли», frequent searches, people →
  visit timeline. Reads: one doc per day + visits of the period.
- Retention: `visits.expireAt` = start + 90 days. No Firestore TTL policy (it needs the Blaze plan): a systemd timer on
  the pack server removes expired visits daily at 02:00 UTC (200 per batch, ≤ 2000 per run, `visitDays` kept —
  [server/maintenance/README.md](../../server/maintenance/README.md)); `/stats` also purges ≤ 200 expired visits on open
  (`purgeExpired`; rules allow deleting any expired visit). `events` excluded from indexing (`firestore.indexes.json`). Rules: visit written
  only by its uid; day docs — only known keys (increments themselves are not enforced).

## World map and pack updates

- TFC Real World map: projection from the mod, normal view and layers, click → coordinates, cities, distances,
  spawn; world parameters from the imported server config.
- Pack updates: a record on deploy + model-written patch notes.
- Pack freshness `/freshness` (switch «Лента обновлений / Свежесть модов» on both pages): static report from the
  build, filter by colour, search, «Перепроверить Modrinth» (live from the browser, CurseForge rows kept),
  «Скачать отчёт (JSON)». Mods not found in Modrinth/CurseForge are hand-built: `tfcr-fixes`, `woodencog-…-TFCR`,
  `TFCBetterBlastFurnace-TFCR`, `tfc_ability_fix`, `kaleidoscopetfctavern`. Third source «Гит сборки»: GitHub
  releases of the pack devs (`PACK_GIT` in `packages/core/src/freshness.ts`, repos from `local-mods/README.md` of
  github.com/GranniXXie/TerraFirmaRebirth), only for mods still not found. The recheck button rechecks Modrinth
  and git live; on a GitHub error git rows are kept from the report. Skill `update-plan` («план обновления»,
  `.claude/skills/update-plan/`) turns the report into a plan.
- Integration analysis: skill `integration-plan` (`.claude/skills/integration-plan/`) — pack inventory by MCP →
  candidate mod by its jar → overlaps with TFC/energy/Create → routes (config / KubeJS / datapack / addon / don't
  install) → plan doc on the task (someone else's report is not overwritten, a new doc «Анализ интеграции: …» is
  added). A jar that is not in the pack: MCP `candidate_get` (a local path, a Modrinth slug or a URL), then the jar tools
  with `jar=candidate:<file>`.

## Firebase diagnostics

- Guide and addon-version listeners recover after a credential error and a Firebase session refresh; addon panels
  clear a previous error when data arrives again. Reads require anonymous Auth plus App Check; a player key is
  only required for edits.
- `?firebaseDebug=1` opts into console diagnostics of anonymous Auth, forced App Check refresh, and a read of the
  same reserved schematic document via Firestore SDK and REST. No writes, token values, document content or user
  identifiers are logged. Normal links do not load the diagnostic module. An isolated SDK probe uses the same
  account and App Check token with an in-memory cache, then closes its resources.
- Production rules match the repository; anonymous Auth is enabled.
- Firestore uses the single-tab persistence manager: the first tab keeps disk persistence and additional tabs fall
  back to memory. This avoids using a frozen primary tab with stale credentials. After five minutes hidden, return
  from bfcache, or reconnecting, Auth/App Check refresh together. Failed live lists resubscribe without a page
  reload; credential errors also trigger one coalesced recovery attempt, throttled to once per 30 seconds.
- Home: a full-height introduction presents TFC Studio as the team's development of TerraFirmaCraft RealWorld; the
  pack story sits between the introduction and the section directory. The directory jump scrolls smoothly and
  respects reduced motion.
- Shared Modal uses native `dialog.showModal()` with browser-managed modal layers, focus and Escape. Scroll
  locking follows `html:has(dialog:modal)` instead of saving/restoring body styles per window, avoiding a stale
  lock when dialogs overlap or close out of order. The image lightbox also uses a native dialog so it stays
  interactive above task dialogs; cancel events stop at their own dialog (including React portal propagation).
