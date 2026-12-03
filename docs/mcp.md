# Pack MCP (`tfc-pack`)

The pack MCP server is a local program the coding agent (Claude Code, Codex, …) uses to ask about the pack: items,
recipes, tags, reference, settings, mod books, map, guides and site content — instead of grepping large JSON and
unzipping jars. A tool's `description` and parameter descriptions are its primary documentation: the server sends
every definition at session start (`tools/list`); this file does not restate them. It keeps only what the server
cannot say about itself: connection, shell calls, data sources, the usual path, workflows and gotchas.

## Connection

- Server — `scripts/mcp/server.mjs`, stdio, registered in `.mcp.json` at the project root. Claude Code starts it when
  the project is open; other agents — their own config, see [agents.md](agents.md).
- No dependencies: the MCP protocol (line-delimited JSON-RPC 2.0) is implemented in the server itself, without
  `@modelcontextprotocol/sdk`.
- Firestore is read with the MCP service key (`TFC_FIRESTORE_KEY` in `.mcp.json`, default
  `~/.config/tfc/mcp-firestore.json`; moved into `GOOGLE_APPLICATION_CREDENTIALS` of the server process only —
  setup in `scripts/mcp/firestore-key.example.md`), else as `firebase login`, via `scripts/firestore-rest.mjs`.
  Without login everything works except configs, guides, pack updates and site content.
- `javap` for `jar_javap` — system JDK; decompiler for `decompile` — Vineflower from the Gradle cache or
  `TFC_DECOMPILER`; Java — JDK 21 from `~/.gradle/local-tools/jdk21` or system.
- **After editing code in `scripts/mcp/`** restart the server (Claude Code — `/mcp`; desktop apps — a new session).
  Data (`public/`, jars, KubeJS) is re-read automatically when files change.

## Calling from a shell

`scripts/mcp-call.mjs` starts a server from `.mcp.json` (`tfc-pack`, `tfc-plans-dev`), makes one call and exits. For
an agent without the servers connected, or one whose harness call timeout is shorter than the tool. Works from any
folder and worktree; writes are signed as usual (`TFC_AGENT_NICK` or the detected agent). No need to write a
JSON-RPC client.

```bash
node scripts/mcp-call.mjs                              # servers
node scripts/mcp-call.mjs tfc-pack                     # tools of a server
```

- Arguments: a JSON string, `@file`, or `-` (stdin). A file is the way around shell quoting (PowerShell).
- `--timeout <s>` — default 300, `0` — no limit. It stops the MCP server, and the server stops the stand it started.
  A stand took 478 s in a real run, so pass more than the default for stands
  (`pack_devserver` — 900 s to boot plus commands and shutdown; `pack_client` — sync, up to 900 s to the menu/world:
  `--timeout 1500`).
- `--out <dir>` — where images go; the path is printed. `--json` — the raw result; `--verbose` — the server log on
  stderr.
- Tool text goes to stdout, a tool error to stderr. Exit code: `0` success, `1` tool or server error, `2` bad call,
  `124` timeout.
- Each call is a new server process (`tfc-pack` code index and caches start cold), so don't loop it where a
  connected server is available.

## Data sources

The server builds nothing itself: it reads what the site scripts built. Stale site data → stale answers.

- Items, recipes, tags, reference, mod manifest — `public/*.json`; refresh — `npm run mods`.
- KubeJS rules and recipes, `kubejs/data` — `public/kubejs.json`, `kubejs-data.json`; refresh — `npm run kubejs`.
- KubeJS sources — `instance/kubejs/<layer>/`; refresh — `npm run pack:fetch -- --kubejs`.
- Quest book (FTB Quests) — `~/.cache/tfc-plans/pack/config/ftbquests/quests/`; refresh — `npm run pack:fetch`.
- Mod code, books, translations, loot tables — `~/.cache/tfc-plans/pack/mods/*.jar` (and nested jar-in-jar); refresh —
  `npm run pack:fetch`.
- Candidate mods (not in the pack) — `<root>/.cache/mcp/candidates/*.jar`; refresh — `candidate_get` (path / Modrinth /
  link).
- Minecraft + NeoForge code and sources (Mojang names) — `tools/<addon>/build/moddev/artifacts/neoforge-*.jar`,
  `-sources.jar`; refresh — addon build (docs/addons.md).
- Vanilla translations — `.cache/assets/minecraft-1.21.1/`; refresh — `npm run mods`.
- Resource packs — `instance/resourcepacks/`; refresh — `npm run pack:fetch`.
- Minecraft and NeoForge resources (models, textures) —
  `tools/<addon>/build/moddev/artifacts/neoforge-*-client-extra-aka-minecraft-resources.jar`, `neoforge-*.jar`; refresh
  — addon build.
- Addon resources and classes — `tools/<mod>/src/main/resources`, `build/classes/java/main`; refresh — addon edit,
  `./gradlew build`.
- Server and world configs — Firestore `config`; refresh — `npm run serverconfig`, `npm run world`.
- Guides, tasks, datapacks (also as a recipe layer), schematics, site scripts — Firestore; refresh — site edits.
- Pack updates — Firestore `packUpdates`; refresh — written on deploy (`pack-release.mjs`).

A git worktree has no `public/` or `instance/`: the server finds the main checkout (`git rev-parse
--git-common-dir`) and reads from there. Pack jars live outside the repo, one snapshot copy per machine
(`scripts/pack-cache.mjs`), filled by `npm run pack:fetch` (address and key — `TFC_PACK_URL`/`TFC_PACK_TOKEN` or the
`tfc` app login); without it the jar tools answer «нет папки модов … npm run pack:fetch», data tools work from
`public/`.

Paths can be set via env vars (for running on the pack server):

- `TFC_PACK_ROOT` — main checkout root.
- `TFC_PUBLIC_DIR` — `<root>/public`.
- `TFC_PACK_CACHE` — `~/.cache/tfc-plans/pack`.
- `TFC_MODS_DIR` — `$TFC_PACK_CACHE/mods`; when set, `.cache/mcp`, `instance/`, `tools/` are looked up next to it
  (pack server).
- `TFC_INSTANCE_DIR` — `<root>/instance`.
- `TFC_KUBEJS_DIR` — `<root>/instance/kubejs`.
- `TFC_VANILLA_DIR` — `<root>/.cache/assets/minecraft-1.21.1`.
- ``TFC_PLATFORM_JAR` / `TFC_PLATFORM_SOURCES`` — newest `neoforge-X.jar` / `-sources.jar` in
  `tools/*/build/moddev/artifacts`.
- `TFC_DECOMPILER` — newest Vineflower in the Gradle cache.
- `TFC_AGENT_NICK` — launching agent (`Claude`, `Kimi`…; unknown — `Агент?`) — author/`updatedBy` of every write; set
  per agent, see [agents.md](agents.md).

## Agent's usual path

The server sends a short version of this to agents as its instructions (`INSTRUCTIONS` in `tools.mjs`).

- Game facts, recipes, tags, configs, mod code, logs, guides and site content — this server first, not grep over
  `public/*.json` or unzipping jars. Where each kind of data lives — [Data sources](#data-sources).
- Mod code: `decompile method=` to read; `bytecode` instead of `javap` in a shell.
- Crash / "what broke" → start with `log_analyze`. How an Electroenergetics circuit behaves (LC, filters, sources,
  diodes, energy growth) → `ee_circuit`, not a hand-written Java program or the stand.
- A mod not in the pack (integration analysis) → `candidate_get`, then jar tools with `jar=candidate:<file>`.
- Editing addon resources → `resources_check` + `model_render`. Developing an addon (new addon, block, mixin) →
  skill `addon-dev`; releasing an addon to the site → skill `addon-release` (`addon_check`). An addon's devtest
  scene in the full client → `addon_stand addon=<path> scene=<name>`, then `addon_stand job=<id> task=<dev id>`;
  persistence across a restart, a saved world to log into → `addon_stand chain=<name>` from
  `tools/<mod>/stand.json`.
- Pack config changes → `config_propose`, not "edit the file".
- Other pack file changes (KubeJS scripts, lang, resources, whole files) → check the overlay on the whole pack
  first — `pack_devserver overlay=<dir>` (production dedicated server with full KubeJS, no game needed; on `test1a`
  — `stand_submit kind=server overlay=<dir>`; client-side resources, GUI or client crashes — `pack_client
overlay=<dir> world=flat`) — then `npm run tfc -- admin propose <overlay dir> --note …` (agent key in the `tfc`
  app settings — see `cli/lib/config.mjs`); the host approves via `tfc admin updates`.
- Site tasks/plans/guides/datapacks → its write tools (signed with `TFC_AGENT_NICK`, with `baseRevision`), not
  ad-hoc scripts. Site-content tools cost Firestore reads — don't loop them.
- A needed tool is missing or answers wrongly, and you had to fall back to grep/unzip/a script → finish the current
  task by the workaround, then propose a separate session (own worktree, branch `feat/mcp-<short>`) to add the tool
  per [Adding a tool](#adding-a-tool); in the brief say what you looked for, the workaround, and the desired answer.

## Tools

The server reports the live list itself (`tools/list`, or `node scripts/mcp-call.mjs tfc-pack`). Per section only
the tool names, then what the descriptions do not say: merging rules, conventions, workflows, gotchas.

Regex queries (`query` of `log_analyze`, `regex=true` in searches, `grep`, `members`) are case-insensitive; leading
Java/PCRE flags (`(?i)…`, `(?s)…`) are accepted and translated into JS flags. Non-regex search understands «`a|b`» —
any of. Lists are paged (`limit`, `offset`); a page ends with «дальше: offset=…».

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
  works. `dependencyOverrides` from `config/fml.toml` are not taken into account — tracked as #455.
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

Players' reports: a player runs `tfc report` (`cli/lib/reports.mjs`) — logs or crash reports from the game folder go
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
`en_us`); SNBT round trip — `@tfc/core/snbt` (byte-exact), edits — `@tfc/core/ftbQuestsEdit`.

Workflow: `quest_chapter format=spec` → `quest_chapter_put` → `quest_chapter overlay=…` to read it back →
`stand_submit kind=server overlay=…` (FTB Quests loads the book at start; errors are in `latest.log`) → the host
gets the folder via `npm run tfc -- admin propose <overlay> --note …`. Lang files in the overlay are whole files:
propose them from a fresh overlay, not over an older pack version. Quest positions and look are not visible without
the game (accepted — no client from MCP) — the host can move nodes in the in-game editor.

**Ids.** FTB Quests reads an id with `Long.parseLong(hex)`: 16 digits starting with 8–F overflow, and the mod
silently gives the object a random id on every load — its lang texts and dependencies are lost (chapter shows
«Безымянный»). New ids therefore start with 0–7 (`newQuestId` in `@tfc/core/ftbQuests`). Any `quest_chapter_put` on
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
addon folders `tools/<mod>/src/main/resources` → mod jars → Minecraft and NeoForge. An addon edited in a git
worktree — pass `addon=<path>`: its resources become the first layer instead of the same-named `tools/` folder; an
older build of the same addon among pack jars doesn't substitute files.

The renderer is `scripts/mcp/render.mjs`; `display.gui` [x, y, z] rotation as in game. Atlas-only textures
(`paletted_permutations` in `atlases/blocks.json` of any mod) resolve too: TFC bookshelves, lumber, boats, signs by
wood. `tintindex` colouring only where the colour is known from code; grass and leaves grey; animation — first
frame.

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

The same code is the **only icon generator** for addons (`tools/<mod>/icons/*.png` → site, addon release):
`node scripts/mcp/render.mjs <addon folder> <id…> --out out/icons --size 256`. First argument — addon folder (or a
folder with `assets/`), then ids; file — `<id path, "/" → "_">.png`; default `--kind icon`, also `--state`,
`--view`, `--aa` (1 — no AA). Foreign `parent` and textures come from pack jars and Minecraft. Exit code 1 if
something didn't render.

### World map

Tools: `map_point`, `map_rocks`, `map_find`, `map_regions`.

Projection — the same `packages/core/src/projection.ts` as the site. Climate reimplemented from TFC Real World and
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
`recipes/`, duplicate paths (shared `datapackIssues` in `packages/core/src/datapackFiles.ts`), bad namespace,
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
`schematic_print_recheck` (`tools/schematics.mjs`, render — `schematic-render.mjs`).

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

**Background status:** the check of every library schematic (`scripts/print-worker.mjs` on test1a) is surfaced by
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
  `tools/<mod>/stand.json`): every step a queue job after the previous one passed (server with `save` → new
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
  through `npm run stand-install` on the host (see [state/stand.md](state/stand.md#installing-the-standalone-worker-npm-run-stand-install)).
- Standalone worker: `stand_submit declaration=<spec.json> requestKey=<key>` submits a self-contained client/server
  graph. Configure `TFC_STAND_TARGET=/absolute/path/target.json` or `~/.config/tfc/minecraft-stand-target.json`;
  `TFC_STAND_CACHE` overrides its cache. Repeated identical keys return the same id; conflicting inputs are refused.
  The default key is the frozen job SHA256. Use `stand_submit retry=<stand-id> requestKey=<new-key>` for a terminal
  failed/cancelled job with unchanged inputs. `stand-…` IDs select that transport for wait/log/cancel;
  `stand_jobs standalone=true` lists it. Existing TFC IDs retain their routing and result layout.
- The external [minecraft-stand](https://github.com/Jason1258t/minecraft-stand) release supports prepared JVM,
  Minecraft server and visible client backends, TFC and printing adapters. The TFC frontend profile routes the old
  `kind=server|client` interface to that worker. Acceptance evidence is in dev #430; installation and support
  boundaries are in [state/stand.md](state/stand.md#standalone-package-tfcminecraft-stand).

## Limits

- Answers are capped at 20 000 chars: longer ones are cut with «сузьте запрос».
- Firestore free tier — 50k reads/day for everyone. Configs cached 5 min, guides 1, pack updates 10, site content
  lists 3, site datapacks 10. Don't call site-content tools in a loop.
- First recipe request — 1–3 s (catalogue load), then tens of ms.
- `resources_check` of a big mod (TFC) ~15 s, an addon < 1 s; `model_render` — fractions of a second.

## Code layout

```
scripts/mcp/
  server.mjs        MCP protocol over stdio; answers to stdout, log to stderr
  tools.mjs         base tools, the combined TOOLS list, INSTRUCTIONS
  fmt.mjs           shared helpers: paging, clip, search words
  env.mjs           env var expansion, agent nick detection
  data.mjs          public/ data: merging mods and KubeJS as on the site; cache by file mtime
  jars.mjs          jar listing and reading without unzipping (nested, Minecraft + NeoForge), javap
  bytecode.mjs      .class parsing: annotations, line numbers, locals, instruction refs
  code-index.mjs    class index, mixin targets, neoforge.mods.toml (own mini-TOML), Maven/FML versions
  (candidates)      jars.mjs `candidate:` ids, code-index.mjs `candidateIndex`, tools/candidates.mjs `candidate_get`
  firestore.mjs     Firestore REST: api, listAll, cached; configs, config edits, guides
  site-datapacks.mjs  site datapacks as a recipe layer (recipes(site) in data.mjs)
  datapack-write.mjs  datapack_put and scripts' --upload: entries, checks, pinned-version notice, write with revision
  resources.mjs     client resource layers (resource packs, KubeJS, addons, jars, Minecraft), model with parent
  render.mjs        model rasteriser to PNG (model_render, texture_get) and CLI icon generator
  entityModels.mjs  entity model tools (ModelPart, pose); geoModels.mjs — GeckoLib models (.geo.json)
  models/           drawn-by-code registry, one module per mod (index.mjs — GROUPS)
  ee/EeCircuit.java ee_circuit solver, run as `java <file>.java` (tools/ee.mjs wraps it)
  tools/<section>.mjs  section tools: code, disasm, logs, reports, pack, candidates, config, kubejs, books,
                      quests, blocks, blockstates, resources, site (tasks, groups, plan docs, datapacks with
                      writes; site scripts), datapack-pack, schematics, printcheck, addons, devserver (stands),
                      ee (ee_circuit), map (+map-climate, map-png)
```

Data merging repeats the site (`src/shared/pack-data`, `src/lib/reference.ts`) — those modules pull React and
fetch; import-free ones (`recipeFilter.ts`, `recipeRefs.ts`, `lib/projection.ts`) are imported directly. Changed
merging on the site — change `data.mjs` too.

### Adding a tool

1. New section — file `scripts/mcp/tools/<section>.mjs` with `export const TOOLS = [{ name, description,
inputSchema, handler }]` and an import + a line in the `TOOLS` list at the end of `tools.mjs` (a commented-out
   line drops the tool from the server). A tool in an existing section — into its file.
2. `handler(args)` returns text (may be `async`) or `{ text, images: [PNG Buffer] }` — images go out as MCP
   `image` content. Lists — via `page(list, args, fmt)`, item ids — via `named(id)`. Input error —
   `throw new Error('…')`: the server returns it as `isError`.
3. Tool and parameter descriptions in English (short: what it returns and where the data comes from); answer text
   in Russian. Keep Russian UI labels and values the tool matches («дальше», «ставить») verbatim.
4. Verify with a scratchpad node script that starts `server.mjs`, sends `initialize`, `tools/list` and calls, and
   compares answers with direct reads of files, jars or Firestore. Then `npx oxlint scripts/mcp` and
   `npx prettier --write` on your files.
5. Firestore writes from MCP (`guide_put`, `task_create`/`task_update`, `artifact_put`, `datapack_put`,
   `schematic_put` fields, `addon_version_put`, `config_propose` / `config_changes cancel=…`) all go through a
   revision precondition — `baseRevision` = the `updateTime` read before; `config_propose` uses its own
   `configChanges` collection. A new write needs the same protection against overwriting others.
6. The tool documents itself in its `description` — do not list it here. If it changes the agent's usual path
   (like `log_analyze` for crashes) — also update `INSTRUCTIONS` in `tools.mjs` and «Agent's usual path» above,
   and add a one-line pointer in the matching section of this file.

## What's next

- Wishlist of new tools — [plans/mcp-next.md](plans/mcp-next.md).
- Moving to the pack server (HTTP instead of stdio) so MCP works from any device without jars and `public/` —
  stage 4 of [plans/pack-cli.md](plans/pack-cli.md). Tools don't depend on transport; paths are already
  env-configurable.
- World generation (what spawns where) isn't indexed (accepted — in TFC it depends on climate and rocks; without
  running the mod the answer would be inaccurate).
