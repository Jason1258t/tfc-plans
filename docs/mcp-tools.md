# MCP tool notes

Part of the MCP reference — connection, shell calls, data sources, the usual path, conventions and limits:
[mcp.md](mcp.md). Formats, defaults and acceptance rules of one tool: [tool details](mcp-tool-details.md).

Read only the section for the work at hand. The server reports the live tool list itself (`tools/list`); per section
here — the tool names, then what the descriptions do not say: merging rules, conventions, workflows, gotchas. The read
server also has `code` — a sandbox where every read tool is an async function (chains and aggregation; see its
description and [mcp.md](mcp.md)).

### Items, recipes, tags

Tools: `items_search`, `item_get`, `recipes_for`, `recipes_using`, `recipe_get`, `recipe_conflicts`, `tag_members`,
`tags_of`.

Merging is as on the site: recipes from `kubejs/data` and scripts replace a mod recipe with the same id; KubeJS
removals apply only to datapack recipes; `replaceInput`/`replaceOutput` are applied to inputs and outputs.

Beyond the site, `recipes_for`, `recipes_using` and `recipe_get` include **site datapacks** (Firestore
`datapacks`): flagged «ставить» (`install = true`) form a layer over mods (same-id recipe replaced, source
«датапак сайта <name>»), below `kubejs/data` and scripts; KubeJS removals and replacements apply to it. Unflagged
datapacks appear as «есть на сайте, но не ставится». The collection is read whole (~10 reads) every 10 minutes; a
`datapack_put` resets the layer. Without Firestore login — no layer.

Recipe status in answers: «работает», «изменён KubeJS», «удалён KubeJS», «отключён заглушкой датапака» or
«работает, но есть удаление с неразборчивым фильтром».

### Reference and settings

Tools: `reference_get`, `config_get`, `config_propose`, `config_changes`.

`config_get` reads TOML (`<mod>-server/common.toml`, `<mod>/server.toml`) and JSON5 at the root of `config/`
(`worldborder.json5` and other Collective mods; nested `*.json5` — import with `--all`); unapplied edits are marked
⏳. Propose flow: `config_propose` checks key, type and range against mod code, writes Firestore `configChanges`;
the host applies the files — `tfc admin changes pull` (docs/tfc-app.md) — and `config_changes` shows the per-key
result.

### Pack

Tools: `mods_list`, `mod_get`, `pack_updates`, `mods_freshness`.

Freshness checks need `CURSE_FORGE_API_KEY` (CurseForge fingerprints) and, for the pack devs' GitHub releases, a
`GITHUB_TOKEN` / `gh` login; `deps=true` downloads the new jar to `.cache/mcp/fresh/` next to `mods/`. Update plan
from the report — skill `update-plan`; background — [plans/mod-freshness.md](plans/mod-freshness.md).

### KubeJS sources

Tools: `kubejs_files`, `kubejs_search`, `kubejs_read`.

Parse marks in answers: `−` remove, `~` replaceInput/Output, `+` recipe, `#` tag, `@` own item — what the site
parsed from the line. If files are newer than the parse, the tool warns: time for `npm run kubejs` (`npm run dev`
replaces a local parse with the snapshot's unless `TFC_KEEP_MODS=1`).

### Pack debugging: mod code, mixins, dependencies, logs

Tools: `jar_find`, `jar_read`, `jar_javap`, `jar_grep`, `class_find`, `class_info`, `class_hierarchy`, `code_refs`,
`event_listeners`, `mixins`, `bytecode`, `decompile`, `mods_check`, `log_analyze`.

The class index covers all pack jars, their nested libraries (jar-in-jar via `META-INF/jarjar/metadata.json`, and
nested-in-nested) and Minecraft + NeoForge with Mojang names from the addon build cache. Built in memory in ~3.5 s
on first request, then rebuilt only for changed jars. `.class` parsing is own (`bytecode.mjs`), no JDK. `jar` —
file name, part of it or mod id; nested — `<jar>!<path>`; Minecraft + NeoForge — `minecraft`.

How the checks mirror the loader, from its code:

- `mods_check` mirrors FML 4.0.42 (`ModSorter.verifyDependencyVersions`, `VersionSupportMatrix`): dependencies of
  the other side aren't checked, `optional` only if the mod is present; on Minecraft 1.21.1 a dependency counts if
  the range includes `1.21` (for `minecraft`) or `21.0.166` (for `neoforge`) — hence JEI with `[1.21, 1.21.1)`
  works. `dependencyOverrides` from the pack `config/fml.toml` are applied: `-id` drops the mod's own constraint on
  `id` (any type), `+id` only fixes the load order; the answer lists what was dropped.
- Mixins (Mixin 0.8.7): targets without a class — only WARN, mixin skipped (`@Pseudo` silently); an apply error in
  a `required` config — crash, otherwise WARN.
- Minecraft sources — the newest NeoForge `-sources.jar` in the addon caches; `decompile` prints the version.
  Minecraft line numbers in a game stack may differ (game — Mojang bytecode, here — recompiled sources); mod class
  line numbers come from bytecode and match the stack.
- Code side (`code_refs`, `event_listeners`): «клиент» — package `client`, `@OnlyIn(CLIENT)`,
  `@EventBusSubscriber(Dist.CLIENT)` or a client-class parameter; «обе стороны» — handlers of `LevelEvent*`,
  `EntityJoin/LeaveLevelEvent`, `EntityTickEvent`, `LevelTickEvent`, `PlayerTickEvent` — they fire for the client
  world too. In singleplayer and «host world» client and integrated server share one process and static fields.
- The "client only" warning in `class_info`/`mixins` covers `net/minecraft/client`, `net/neoforged/neoforge/client`,
  `com/mojang/blaze3d` and mods' `…/client/…` packages: a dedicated server doesn't load them (RuntimeDistCleaner); a
  mixin that rewrote a common class with such references can fail on frame recomputation.

`log_analyze level=timeline` — game chronology only: server start, joins (with coordinates), dimension changes,
commands and replies, `MinecraftServer` chat/deaths/saves, «Can't keep up», errors after joining; client chat
duplicating a server line is collapsed; LOD, ChunkBuilder, JEI/EMI noise removed. `query` adds own lines.

Players' reports: a player runs `tfc report` (`@tfc/cli/reports`) — logs or crash reports from the game folder go
to the pack server (own `reports.db` + files by sha256; player IPs masked before upload); the site shows them in
«Разработка» → «Краш-репорты»/«Логи» with a copy-for-agent button. `reports_list`/`report_get` read the pack
server (`GET /reports`) — zero Firestore reads; report files are cached (`TFC_REPORTS_CACHE`; a file id never
changes).

### Candidate mods (not in the pack)

Tools: `candidate_get`. For integration analysis — skill `integration-plan`.

After `candidate_get`, `jar="candidate:<file or part>"` (nested: `candidate:<file>!META-INF/jarjar/x.jar`) works in
`jar_find`, `jar_read`, `jar_grep`, `jar_javap`, `class_find`, `class_info`, `class_hierarchy` (ancestors) and
`decompile`. Candidates never enter the pack class index, recipes or items: `class_find` without `jar`, `mixins`,
`code_refs` stay pack-only.

### Mod books

Tools: `books_list`, `book_search`, `book_entry`.

TFC field guide (Patchouli, with entries from addons and pack KubeJS) and the IE engineer's manual. Layers: jar →
KubeJS → resource packs, top wins. Not indexed (accepted — built by code, not data): IE code-built entries
(deposits, shaders) and Ponder scenes.

### Quest book (FTB Quests)

Tools: `quests_list`, `quest_chapter`, `quest_chapter_put`.

Quests live in `config/ftbquests/quests/` of the pack snapshot (next to the jars), read live; `overlay=` reads a
folder of edits over it. Texts live apart from chapters, one file per language (`lang/ru_ru.snbt`, fallback
`en_us`); SNBT round trip — `@jason1258t/ftb-quests-toolkit/snbt` via `@tfc/core/snbt` (byte-exact), edits —
`@tfc/core/ftbQuestsEdit`.

Workflow: `quest_chapter format=spec` → `quest_chapter_put` → `quest_chapter overlay=…` to read it back →
`stand_submit kind=server overlay=…` (FTB Quests loads the book at start; errors are in `latest.log`) → the host
gets the folder via `tfc admin propose <overlay> --note …`. Lang files in the overlay are whole files:
propose them from a fresh overlay, not over an older pack version. Quest positions and look are not visible without
the game (accepted — no client from MCP) — the host can move nodes in the in-game editor.

**Ids.** FTB Quests reads an id with `Long.parseLong(hex)`: 16 digits starting with 8–F overflow, and the mod
silently gives the object a random id on every load — its lang texts and dependencies are lost (chapter shows
«Безымянный»). New ids therefore start with 0–7 (`newQuestId` in `@jason1258t/ftb-quests-toolkit/ftbQuests`). Any `quest_chapter_put` on
an existing chapter replaces unreadable ids in it and renames their lang keys; dependencies from other chapters on
the old ids are only warned about. To repair a chapter, put an empty spec `{}` into a fresh overlay.

### Blocks, entities, loot

Tools: `lang_search`, `block_get`, `loot_for`, `loot_sources`, `blockstate_check`.

The item library is items only. Blocks without items, entities, fluids, effects are found via translations. Tables
from `kubejs/data` override mod loot files with the same path.

`blockstate_check` checks states against the site block models `block-models/<ns>.json`: data —
`public/block-models` of the main checkout, else the live site (published only by the pack server; kept in memory
15 min); matching repeats `src/entities/schematic/blockModels.ts`.

### Client resources: models, textures, checks

Tools: `model_render`, `texture_get`, `resources_check`.

The Minecraft client can't run from MCP (no display), so what it does with resources at load time is reimplemented
here. Resources are resolved by layer as in game (first that has the file): pack resource packs → KubeJS assets →
addon folders `TFC_ADDONS_DIR/<mod>/src/main/resources` → mod jars → Minecraft and NeoForge. An addon edited in a git
worktree — pass `addon=<path>`: its resources become the first layer instead of the same-named folder from
`TFC_ADDONS_DIR`; an older build of the same addon among pack jars doesn't substitute files.

Drawn-by-code models — **registry `scripts/mcp/models/`**, one module per mod, ported from code, registered in
`GROUPS` (`models/index.mjs`); the engine (`render.mjs`) knows no mod names. A handler that crashed or didn't
recognise data after a mod update is «не умею»: the item stays a texture, the reason goes to warnings, the build
doesn't stop. An item without data is drawn as JEI shows it — without contents; a filled TFC pan isn't drawn at
all; IE feedthrough insulator stays a texture.

**Hidden items** (`scripts/mods/visibility/`, field `h` in `items.json` — the reason): present in jar resources but
not visible to players; one rule module per mod from its code. Site and MCP hide them from search; by id they're
still found (schematic icons, recipes), `item_get` gives the reason. A failing or stale rule — warning in the
`npm run mods` log, not a stop.

**GeckoLib** (`scripts/mcp/geoModels.mjs`): `assets/<ns>/geo/*.geo.json` (Bedrock 1.12+), a port of GeckoLib 4.8.3
baking. The model faces south like entities in game (180° Y): `view=south` — front (the file `north` face is the
front), `gui` — from above, front and the model's right side. Without `texture` — search by model name in the geo
subfolder, `entity/`, `models/armor/`, `item/`, `block/`. Armour (template bones `armorHead`, `armorBody`…) is
placed where the player parts are, over a translucent player silhouette for scale: `silhouette=auto|all|none`;
`bones=` — only these bones.

The same code is the **only icon generator** for addons (`TFC_ADDONS_DIR/<mod>/icons/*.png` → site, addon release):
`node scripts/mcp/render.mjs <addon folder> <id…> --out out/icons --size 256`. First argument — addon folder (or a
folder with `assets/`), then ids; file — `<id path, "/" → "_">.png`; default `--kind icon`, also `--state`,
`--view`, `--aa` (1 — no AA). Foreign `parent` and textures come from pack jars and Minecraft. Exit code 1 if
something didn't render.

### World map

Tools: `map_point`, `map_rocks`, `map_find`, `map_regions`.

Projection — the same `@tfc/core/projection` package module as the site. Climate reimplemented from TFC Real World and
TFC bytecode. Scale, profile and spawn — from the server config. Caveats (accepted — the world seed and the data
decide): `map_rocks` gives options, not an answer; no country borders — a region is named by the nearest city.

### Electric circuits: Create: Electroenergetics

Tools: `ee_circuit` (solver — `scripts/mcp/ee/EeCircuit.java`, run as `java <file>.java`, no build; on the mod's
own classes — elements and solvers from the pack jar).

Not repeated (accepted — out of scope of a circuit run): topology optimisation, transformers
(`CoupledProperties`) and other device classes (alternators, accumulators).

Circuit syntax — one element per line or «;»: `[name:] TYPE a b value [key=val]`. `R` ohm; `L` henry (`i0`, `r` —
series resistance via an internal node; the EE inductor block is `L … r=0.1`, as `InductorDevice.preTick`); `C`
farad (`v0`, `r=0.1` for the block); `D anode cathode`; `V` EMF a−b, Thevenin (`r`, default 1 Ω); `E` ideal
voltage source; `I` amps from a through the source into b. Sources: `sin=<Hz> phase=<deg> offset=…`, `hold=tick`
keeps the value for the whole tick as blocks set it in `preTick` (default `micro` — per micro-step). SI suffixes
`p n u m k M meg`. Node `gnd` is grounded unless `ground=` names others. `n` defaults to 8 — the pack's
`simulation.microTicks`.

Classpath: the EE jar from the snapshot cache + the newest stand's NeoForge libraries
(`~/.cache/tfc-plans/stand/neoforge-*/libraries`: fastutil, and for the diode — the Minecraft server jar with
everything `net.minecraft.util.Mth` pulls in). Without the stand — fastutil from the Gradle cache, no diode.

### Reference guides

Tools: `guides_list`, `guide_search`, `guide_get`, `guide_put`.

`guide_put` refuses if the article changed after `guide_get` (Firestore precondition on `updateTime`); for a new
article `baseRevision` is `"new"`. A long guide comes in pages that are never clipped (header «ЧАСТЬ гайда»); to
edit one, use `guide_get file=<abs path>` → edit the file → `guide_put file=<path>`. `guide_put` also refuses text
with the clipped-output marker «… обрезано:» and text more than 30% (and 2000+ chars) shorter than the stored one
unless `allowShrink=true`.

### Pack addons

Tools: `addons_list`, `addon_check`, `addon_versions`, `addon_version_get`, `addon_version_put`, `addon_devserver`.

`root` — repo root to read cards from (a git worktree with the new release); default — main checkout. The site page
is itself a guide: `guide_get addon-<mod>` → `guide_put`. Reads: one Firestore document per addon plus
`/addons/index.json` from the site. Release steps — skill `addon-release`; devtest acceptance on the client stand —
`addon_stand` (see «Stand rules»).

### Site content: tasks, plan docs, datapacks

Tools: `tasks_list`, `task_get`, `groups_list`, `users_list`, `task_create`, `task_update`, `artifacts_list`,
`artifact_get`, `artifact_put`, `datapacks_list`, `datapack_get`, `datapack_put`, `datapacks_inventory`,
`datapack_pack_get`, `kubejs_site_list`, `kubejs_site_get`.

Each answer states how many Firestore reads it cost. Lists are read with a field mask and cached for minutes; a
full document is a separate request. Tasks, plan docs and datapacks are written (author and `updatedBy` —
`TFC_AGENT_NICK`, default `Claude`); site scripts are read-only.

**Revision rules.** `task_update`, `artifact_put` and `datapack_put` with `id` refuse if the record changed after
`task_get`/`artifact_get`/`datapack_get`: `baseRevision` is its `revision` (Firestore `updateTime`; checked before
writing and as the write's precondition). The site also changes task revisions — e.g. the «Что важнее?» comparison
edits the rating; on refusal re-read and retry. There's no delete: remove temporary records from tests with a
one-off script via `scripts/firestore-rest.mjs`. Repo plans (`docs/plans/*.md`) have no tool — plain files.

**Datapack writes** (`datapack_put`; logic — `scripts/mcp/datapack-write.mjs`): `kind` is inferred when omitted
(`file` / `remove` / `replace` / `add`). Refused (nothing written): bad JSON, path not `data/<ns>/…` or
`recipes/`, duplicate paths (shared `datapackIssues` in `@tfc/core/datapackFiles`), bad namespace,
name > 80, > 300 entries, document > 1 MB. Warnings repeat the site editor's `staleIssues`/`kubejsIssues`. A
datapack pinned in the pack (`kubejs.json.datapacks`) gets the site's «В сборке» notice: the card edit does not
change the confirmed ZIP — the host runs `tfc datapacks unconfirm <id>` to retest. `dry_run` shows the result
without writing. Cost: 1 read (+ the datapack list on a new name). Deleting a datapack is not exposed — do it on
the site.

**Live inventory** (`datapacks_inventory`, `datapack_pack_get`): read-only pack-server reads; a player key
suffices. `refresh=true` bypasses the source-card cache (Firestore reads on the server); the snapshot is always
current. Server-cache revisions are not a substitute for `datapack_get`'s current `revision` when editing. A
missing/unreachable server or a revision race is reported, not silently replaced with published static data.

**Deployment levels:** `datapacks_list`/`datapack_get` combine live source cards with confirmed deployment
metadata from the published snapshot (`kubejs.json.datapacks`): pack path, pinned content hash, confirmer and
later card edits. Recipe tools keep a confirmed card out of the live-site layer; its pinned ZIP is parsed by the
KubeJS builder, so unconfirmed recipe ids do not leak into the active catalogue. Deployment metadata is static (no
extra reads) and can lag a queued build. Promotion is a host operation after game verification (`confirm`,
`unconfirm`), not an MCP write to the `install` flag. Authoring route —
[agents-datapacks.md](agents-datapacks.md); details — [plans/datapacks-pack.md](plans/datapacks-pack.md).

### Create schematics

Tools: `schematics_list`, `schematic_get`, `schematic_render`, `schematic_put`, `schematic_print_check`,
`schematic_print_recheck` (`scripts/mcp/tools/schematics.mjs`, render — `schematic-render.mjs`).

List and sources go through the pack server (`GET /site/schematics`, `GET /site/files/:id`; 0 Firestore reads for
MCP, the server's list lags up to 5 min). Sources are cached at `~/.cache/tfc-plans/schematics/<fileId>` (a file
id never changes content); block colours for renders — `colors.json` there.

**Print check** (`schematic_print_check`): prints library schematics with the Create schematicannon on the
whole-pack stand and sorts every problem by cause; the worst group becomes the schematic's status (groups 1 ok …
4 unclear — semantics in the tool description). Comparison walks the printer's own cells, so block-entity data is
compared for every block entity. Completion: `runStand` polls `logs/kubejs/server.log` for «[CT] ВСЁ»/«ОШИБКА»;
no «[CT] старт» within 60 s after `ct start` — the harness did not load, stop. Slow: ~2 min boot + minutes of
printing — from a shell pass `--timeout 3600`. One run at a time: `runStand` takes
`~/.cache/tfc-plans/stand/stand.lock` — `run/` and the ports are shared; a second stand needs its own
`TFC_STAND_DIR` and `port`; the Mac has 8 GB — one stand at a time (accepted — hardware). A mod-loading race
(«An uncaught parallel processing error») gets one automatic retry. The harness —
`scripts/mcp/print-check.kubejs.js`, in the stand `kubejs/server_scripts/zz_print_check.js` (Rhino): `var` in
loops, classes via `Java.loadClass`, stacks via `AllItems.X.asStack()` / `Item.of`, ids via `BuiltInRegistries`.

**Background status:** the check of every library schematic (`scripts/print-worker.mjs` on home-server) is surfaced by
`schematics_list`, `schematic_get` and `schematic_print_recheck` via the pack server `GET /print-checks` — cached
1 min, 0 extra Firestore reads. Per schematic: queue position or result group, checked revision, snapshot +
addons, causes of groups 2–4 by block. A schematic edited after the server last saw it counts as queued, as on
the site. The pack server down → one line with the reason, the rest of the answer still works. Recheck needs the
admin key (`tfc login` with the host key); the worker drains the queue every 10 min.

**Upload/edit** (`schematic_put`): a new source (`file` or `blocks` cell edits) goes via the pack server
`POST /site/schematics` (NBT and duplicate checks); name, description, replacements, shape and preview — Firestore
PATCH with the `updateTime` precondition. Preview is written only when the source changes or with `preview=true`
— the site's own 3D preview is better. Block edits: `{ pos, to?, block }`, `block` — `ns:id[prop=v]`,
`minecraft:air` (explicit air, clears space on paste) or `#remove`; replaced cells lose block-entity data;
multi-palette schematics are refused.

### Dev tracker (`tfc-plans-dev`)

Tools: `dev_list`, `dev_get`, `dev_create`, `dev_update`, `dev_start`, `dev_check`, `dev_finish`, `dev_note`,
`dev_log`, `dev_find`, `dev_doc_list`, `dev_doc_get`, `dev_doc_edit`, `dev_doc_append`, `dev_doc_put`,
`dev_file_get`, `dev_file_put`, `dev_open`, `dev_link`, `dev_unlink`.

Development tasks and the agents' work log live on the pack server (SQLite, `/dev/…`), not in Firestore — zero
reads. Site page — «Разработка» (`/dev`). Connection — the `tfc` key (`TFC_PACK_URL`/`TFC_PACK_TOKEN`,
`.env.local` or `tfc login`); writes signed with `TFC_AGENT_NICK`. Plan —
[plans/dev-tracker.md](plans/dev-tracker.md).

- Doc sections are addressed by heading text (case ignored); several equal headings — an error with the list. The
  tools refuse unknown fields with a hint, on the server too.
- Refs in task descriptions, checklist items, log entries and docs: `#175`, `#175.3`, `doc:12`, `doc:12#Раздел`,
  `note:881` (not inside code, URLs or markdown links). The server indexes them on write into the `links` table
  (`server/pack-server/lib/dev-refs.mjs` — the only parser, the site imports it too). A ref to something missing
  never fails a write and shows as broken. `item` links a log entry or doc to a checklist item; `dev_link` also
  relates a doc to more tasks (`docs.task_id` stays the main one).
- `dev_check` edits checklist items by stable number, all or nothing, without changing the task `rev`;
  `dev_update` needs `baseRev` with `title`/`body` (409 if changed).
- A task does not quietly become «готово»: `dev_finish`, `dev_update status=done` and `dev_create status=done`
  are refused (409, `closureGaps`) while checklist items are unmarked, a task blocking it (`blocks`) is
  unfinished, or its report/note declares a remainder («заблокировано», «блокер», «не выполнено», «не удалось»,
  «невозможно», «не готово», «отложено», «осталось»). A line with a negation («блокер снят», «устранено»,
  «не оставляет») and «не проверено» are not remainders: naming what was not checked is required of every report.
  Finish the items, move the rest into a follow-up task (`dev_create`) and remove those items
  (`dev_check remove`), or close explicitly with `force=true` and the reason in `note` — the reason goes to the
  work log. Dropping (`status=dropped`) is not held by unfinished items.

### Stand rules

Tools: `addon_devserver`, `pack_devserver`, `pack_client`, `stand_submit`, `stand_wait`, `stand_log`,
`stand_jobs`, `stand_runtime`, `addon_stand`. Host, queue, scenes and chains —
[state/stand.md](state/stand.md).

- Queue: `stand_submit` returns the job id and queue place at once; `stand_wait` — one call until the result,
  never poll the log (`stand_log` for a targeted read). Observation timeouts return a cursor without resubmitting or cancelling. A failed request with an unknown outcome must be reconciled against
  `stand_jobs`, never bypassed by manual submission.
- Verdicts: `addon_stand job=<id>` judges strictly — `SCENE END PASS`, frozen jars loaded, unexpected/expected
  fail lines, every shot a non-uniform PNG — and writes `verdict.json` + `evidence/`; `task=<dev id>` logs the
  verdict. Menu acceptance needs clean fresh TitleScreen frames without an overlay; scenes require
  `SCENE END PASS`.
- Frozen jars: `addon_stand` builds once, checks compiled classes vs jar, freezes with SHA256 in
  `~/.cache/tfc-plans/addon-stand/<id>`; every chain step checks the same SHA256. Chains (`chain=<name>` from
  `TFC_ADDONS_DIR/<mod>/stand.json`): every step a queue job after the previous one passed (server with `save` → new
  server process on that world → client login or scene), per-step `evidence/<step>/`.
- Retry: `addon_stand job=<chain job> retry=<step name>` repeats one terminal failed/cancelled step. It refuses
  running/unknown jobs, successful steps, missing saved parameters, changed frozen jars/overlay or unavailable
  input worlds; all chain jobs must be terminal. The same saved arguments and original `worldJob` are used — no
  build or new world selection. Retry inherits the original job's pinned pack manifest, frozen stand runtime,
  frozen jars, overlay and input world; old candidates without recorded step parameters must be restarted
  normally. Retrying clears the previous accepted verdict.
- Pinned inputs: `stand_submit` pins the current pack manifest **at submission**, not when its turn starts;
  `snapshot=<id>` selects an exact existing snapshot; `after`, `worldJob` and `retryOf` inherit it, conflicting
  references are refused. The worker keeps a separate cache per manifest SHA256, checks every file and refuses
  changed/missing bytes — it never falls back to the newer current snapshot. A configured standalone worker must
  be ready and match the pinned release identity.
- `worldJob=<id>` (also a standalone scene: `addon_stand addon=… scene=… worldJob=<saved job>`) reuses a saved
  world: the source must be terminal, successful and contain `world/level.dat`; the original world is never
  edited.
- TFC adapter changes — `stand_submit runtime=worktree`: frontend source files from the caller's worktree are
  frozen and uploaded; dependencies must match the installed host lock — dependency changes ship first. SDK code
  comes from its pinned external release. With `TFC_STAND_PROFILE`, ordinary `runtime=main` submissions and runtime
  health checks use the installed standalone worker without freezing or pulling Git. Frontend maintenance remains
  explicit: `stand_runtime update=true` refuses active jobs and preserves local commits/changes. SDK updates go
  through `npm run stand-install` on the host ([stand-operations.md](stand-operations.md#installing-the-standalone-worker)).
- Standalone worker: `stand_submit declaration=<spec.json> requestKey=<key>` submits a self-contained client/server
  graph. Configure `TFC_STAND_TARGET=/absolute/path/target.json` or `~/.config/tfc/minecraft-stand-target.json`;
  `TFC_STAND_CACHE` overrides its cache. Repeated identical keys return the same id; conflicting inputs are refused.
  The default key is the frozen job SHA256. Use `stand_submit retry=<stand-id> requestKey=<new-key>` for a terminal
  failed/cancelled job with unchanged inputs. `stand-…` IDs select that transport for wait/log/cancel;
  `stand_jobs standalone=true` lists it. Existing TFC IDs retain their routing and result layout.
- External [minecraft-stand](https://github.com/Jason1258t/minecraft-stand): backends, installation and support
  boundaries — [state/stand.md](state/stand.md#standalone-package-tfcminecraft-stand).
