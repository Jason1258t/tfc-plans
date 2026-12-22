# State: Site navigation, shared UI and runtime

Part of [STATE.md](../STATE.md); [site topic index](site.md). UI labels are quoted in Russian as they appear in the code.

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

Dev-only browser acceptance uses local Auth/Firestore emulators and synthetic accounts through the real Firebase SDK.
The fixed demo project, network boundary, commands and evidence are described in
[test/auth-acceptance/README.md](../../test/auth-acceptance/README.md). Production login keeps the player-key flow.

## Wiki navigation

- `/` is a visual directory of the site's main tools; player tasks live at `/tasks`, with legacy root query links
  preserved. `/reference` is a card directory of «Мир и ресурсы», «Предметы и рецепты», «Еда и сельское хозяйство»,
  «Электричество», «Мультиблоки» and «Все гайды». Inside a topic the sidebar/mobile section list remains, with
  «Все разделы» leading back to the cards; the old top-level reference tabs are gone.
- Items, recipes and tags are reference material under `/reference?tab=items`, separate from datapack editing. Item
  cards link to obtaining/usage recipes and tags. Food and botany share «Еда и сельское хозяйство». Power and
  multiblock guides live inside their topics as well as in the common guide catalogue; addon authoring stays on
  `/addons`.
- Chemistry articles and the draft gasoline datapack are described in [Guides](site-guides.md).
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
  `shared/pack-data/RecipeGrid`; the addon card recipe (from the pinned catalog snapshot) is turned into a shaped recipe
  (`toRecipe`) and addon item pictures are passed as `icons`. Don't add separate recipe grids.
- Map belongs to «Мир и ресурсы» (`/reference?tab=world&sub=map`). Full-page doc — `/doc/{id}` (old `/docs/{id}` and
  `/map?x=…` redirect).

## Notifications

- `shared/ui/Toast` wraps Sonner; the app mounts one `ToastLayer`. Import `toast` from `@/shared/ui`:
  `success`, `info`, `warning`, `error` (also accepts an exception), `loading`, `promise`, `dismiss`.
  Ordinary messages last 5 seconds; errors last 8 seconds; loading lasts until updated or dismissed.
- Icons and semantic colors use site tokens in both themes. Notifications appear at the bottom right, have Russian
  accessible labels and a close button; Alt+T focuses the notification area. They do not block the page.
- `toast.copyText(text)` shows a selectable read-only field until closed when clipboard access fails.
- `shared/ui/Confirm` — yes/no questions: `confirmDialog({ title, text, confirmText, cancelText, danger })` from
  `@/shared/ui` returns `Promise<boolean>`; the app mounts one `ConfirmLayer` (a narrow `Modal`). Esc, a click
  outside the card and «Отмена» mean `false`; `danger` makes the action button red and puts focus on «Отмена».
  The site never calls browser `confirm()`; notifications do not replace a yes/no question.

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
  [server/maintenance/README.md](https://github.com/Jason1258t/tfc-server/blob/main/maintenance/README.md)); `/stats` also purges ≤ 200 expired visits on open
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
  releases of the pack devs (`PACK_GIT` in `@tfc/core/freshness`, repos from `local-mods/README.md` of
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

## Worker workspace

Development's worker pages share `pages/dev/ui/WorkerNavigation` and `WorkerFrame`: common section links, snapshot
freshness and the same 1100 px content width. The overview keeps its state card in normal flow, with the site's
theme tokens; executor cards show visible reasons instead of hover-only problem dots. Domain behaviour and data
limits live in [worker detail pages](site-worker-detail.md).
