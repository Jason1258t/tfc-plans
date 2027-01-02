# MCP tool details

Read only the section for the tool you need. Tool selection and data sources: [MCP reference](mcp.md).

## Measuring session overhead

`node scripts/run.mjs mcp-tools-size.mjs` measures compact JSON `tools/list` and initialize instructions over stdio
without calling handlers. `npm run agent:docs -- --ci` checks both sizes; tools/list has an 80 KiB budget and
instructions 4 KiB. Above-budget sizes use the same ratchet in `docs/agent-docs.baseline.json` as documents:
`--update-baseline` records a reviewed reduction; increasing the ceiling needs an optimization task. Token
estimates use bytes / 3.5, not a tokenizer.

Reduction and contract verification procedure — skill
[`agent-budget`](../.claude/skills/agent-budget/SKILL.md).

## Pagination

`offset` is zero-based except `kubejs_read` (source line number, starts at 1); `limit` bounds records or lines. Follow the returned next offset; defaults and units below are tool-specific.

- `items_search`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `recipes_for`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `recipes_using`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `tag_members`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `tags_of`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `reference_get`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `guides_list`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `guide_get`: `offset` — start line; `limit` — how many lines.
- `guide_search`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `jar_find`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `jar_read`: `offset` — start line; `limit` — how many lines (300).
- `jar_javap`: `offset` — start line; `limit` — how many lines (400).
- `class_find`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `class_hierarchy`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `code_refs`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `event_listeners`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `mixins`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `decompile`: `offset` — start line; `limit` — how many lines (400).
- `jar_grep`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `mods_check`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `bytecode`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `log_analyze`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `reports_list`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `report_get`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `mods_list`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `pack_updates`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `mods_freshness`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `candidate_get`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `config_get`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `config_changes`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `kubejs_files`: `limit` — how many files (default 100); `offset` — start offset (for «дальше»).
- `kubejs_search`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `kubejs_read`: `offset` — start line (1 — beginning); `limit` — how many lines (default 200).
- `books_list`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `book_search`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `book_entry`: `limit` — how many pages (default 100); `offset` — start page (for «дальше»).
- `quests_list`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `quest_chapter`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `lang_search`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `loot_for`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `loot_sources`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `resources_check`: `limit` — lines per section (60).
- `tasks_list`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `groups_list`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `users_list`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `artifacts_list`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `artifact_get`: `offset` — start line; `limit` — how many lines (300).
- `datapacks_list`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `datapack_get`: `offset` — start line; `limit` — how many lines (300).
- `kubejs_site_list`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `kubejs_site_get`: `offset` — start line; `limit` — how many lines (300).
- `schematics_list`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `schematic_get`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `datapacks_inventory`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `datapack_pack_get`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `recipe_conflicts`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `map_rocks`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).
- `map_find`: `limit` — how many records (default 20); `offset` — start offset (for «дальше»).

## reference_get

Pack reference (as on the site, with kubejs/data corrections). Sections: ores — ore veins; smelt — ore/powder smelting: item id → fluid, mB, °C; chains — ore processing chains; metals — metals: fluid, melting point, heat capacity (modMelt — the mod value); fuels — TFC solid fuel; liquid — liquid fuel: families, engines, burners; foods — TFC food: hunger, saturation, water, decay, nutrients; botany — plants/trees/crops: climate, life cycle; greenhouse — Firmalife greenhouse; meals — composite meals; skillet — Cuisine Delight skillet; multiblocks — IE multiblocks; power — electricity: `ee.*`, `ie.*`, `create.*`, `att.*` (settings — config_get). kubejs/data overrides mod data where it exists. Without section — list of sections. filter — words (over record JSON and item names), id — one record in full.

## bytecode

Compact bytecode reader (own parser, no JDK) — instead of javap in a shell. Without method: one line per method — calls, fields read/WRITTEN, strings, numbers, created classes (query — only methods mentioning it). method (regex) — the method as a per-source-line op stream without stack noise (locals by name, constants, fields, calls, branches with target lines, switch, lambdas, string concat). jar — pack jar/mod id/«minecraft»/«candidate:<file>» OR a path on disk: a .jar, a classes folder (TFC_ADDONS_DIR or the addon's `build/classes/java/main`, run/.mixin.out/class — class after mixins), a .class. diff — another version (jar or path): with class — fields/methods added/removed/changed with call/field/constant differences; with method — line diff; without class — which classes changed between two jars. Readable source — decompile.

## candidate_get

Candidate mod jar NOT in the pack (for integration analysis): register it from a local path (scratchpad), Modrinth (slug + version, newest NeoForge 1.21.1 release by default) or a direct file URL (Modrinth CDN, forgecdn, GitHub) into .cache/mcp/candidates, then report: mod ids/versions, license, deps checked against the pack like mods_check (as a replacement if the mod is already in the pack), jar-in-jar, side, content counts from lang/blockstates with ru_ru coverage, recipes by type, tags (c:), worldgen and biome modifiers, ModConfigSpec classes, mixin configs and targets also mixed by pack mods. Downloads only with download=true — ask the user first (file, source, size); without it reports what would be downloaded. No args — list registered candidates. Afterwards jar_find/jar_read/jar_grep/class_find/class_info/decompile/jar_javap accept jar="candidate:<file>". Candidates never enter the pack index (items, recipes, classes).

## quest_chapter_put

Create or edit an FTB Quests chapter into an overlay folder (not the pack): writes config/ftbquests/quests/chapters/<filename>.snbt and the whole lang/ru_ru.snbt (+ en_us.snbt if en texts given) = pack file + your lines. Validates item ids/tags against the pack, dependencies, overlaps; prints new ids. Then check with pack_devserver overlay=… and hand the folder to the host (tfc admin propose). spec: {filename (new chapter, a-z0-9_), title, subtitle, group (chapter group id from quests_list), icon (item), order, mode: merge (default; listed quests added/updated, others kept, remove:[ids]) | replace (chapter = exactly these quests), quests: [{id (existing) | ref (new, any label for deps), title, subtitle, desc (string or lines), x, y (grid units; neighbours ~1.5 apart), size, shape, icon, deps: [ids or refs, other chapters allowed], depMode: all|one, optional, tasks: [{id (existing; only id = keep as is) | new: item:"mod:id"|"#tag" or items:[…] (any of), count, title, optional; type:"checkmark" (title); type:"advancement", advancement, criterion}], rewards: [{xp:N} | {item, count} | {id} keep]}]}. Text fields: string = Russian, or {ru, en}. Existing quests keep fields the spec does not mention. Start from quest_chapter format=spec to edit.

## model_render

The renderer is `scripts/mcp/render.mjs`; `display.gui` [x, y, z] rotation as in game. Atlas-only textures
(`paletted_permutations` in `atlases/blocks.json` of any mod) resolve too: TFC bookshelves, lumber, boats, signs by
wood. `tintindex` colouring only where the colour is known from code; grass and leaves grey; animation — first
frame.

Render a block or item model as a PNG image (no client): blockstate → variant (state) → model with parent, variant and element x/y rotations, face uv and rotation, display.gui; item/generated items — layers. GeckoLib models (assets/<ns>/geo/*.geo.json; kind=geo or id ns:geo/…) — bones and cubes as in GeckoLib 4.8 with texture=, armour over a player silhouette; text lists bones, cube count, faces with UV outside the texture or on transparent areas. Resolves by layer: resource packs, KubeJS, addon folders TFC_ADDONS_DIR/<mod>/src/main/resources or an explicit addon=<path> (e.g. a git worktree), mod jars, Minecraft. EE Extras dynamic details: caps with explicit runtime contact coordinates, panelInsets with slot centers and state facing; compare/beforeAddon returns labelled before/after images, task attaches evidence. Text: model chain, source of each texture, warnings (tint, loader, missing texture).

- `id`: block/item id (ee_extras:four_core_termination), model (ns:block/…) with kind=model, or GeckoLib model (miner_tools:geo/miner_helmet.geo.json)
- `kind`: what to draw (default: block if it has a blockstate, else item, else model; id with geo/ or .geo.json — GeckoLib model)
- `texture`: for geo: model texture — ns:textures/models/armor/x.png, assets/ns/textures/….png or ns:entity/x (without it — search by model name in item/, entity/, armor/, models/armor/, block/)
- `silhouette`: for geo: translucent player silhouette under armour — auto (parts under armorHead/armorBody/… bones with cubes, default), all (whole player), none
- `caps`: EE Extras cable caps. Runtime contact positions AFTER state orientation, in block units; outward is the cover normal. Caller verifies pair eligibility in game/mod code.
- `panelInsets`: EE Extras duplex panel inlets, positioned as PanelInlet.render; center is ElectricalPanelSlot.center BEFORE panel facing rotation, in block units.
- `addon`: addon folder (path, e.g. a tfc-addons worktree or `/…/miner-tools-mod`, or a name in TFC_ADDONS_DIR): resources are taken from it instead of the same-named folder from TFC_ADDONS_DIR

## resources_check

Check a mod's or addon's resources without a client: every block has a blockstate covering all property combinations (properties from createBlockStateDefinition bytecode incl. ancestors), property values valid, models and parents exist (incl. foreign namespaces and Minecraft), textures exist, element coordinates and angles valid, items have models (incl. items from a mod's own register helpers and item models with a name in en_us), models the code loads by path or prefix template (ModelResourceLocation.standalone) and atlas palette textures, translation keys from code (everything passed to Component.translatable — incl. ternary branches — and strings with the mod's key prefixes) and block/item names exist in en_us and ru_ru (missing in ru_ru is an error for an addon), PartialModel.of points to a model, blocks have loot.

## datapack_put

Create or change a site datapack (**write to the shared database**, signed with the agent nick) instead of ad-hoc scripts. Without id — new (name required, namespace default tfc_plans). With id — needs baseRevision from datapack_get; only passed fields change. Files: entries replaces all; upsert adds/replaces by path; remove deletes by path; rename moves a path. kind is inferred (non-recipe → file, neoforge:false stub → remove, recipe id already in the pack → replace, else add); sourceRecipe/sourceHash kept or computed. Refused on bad JSON, path not data/<ns>/…, duplicate paths, Firestore limits; warns like the site editor (missing items/tags, KubeJS removal, changed source recipe) and when the pack has a confirmed pinned version (editing the card does not change it). dry_run — check only.

## schematic_get

One schematic from the library, read from its .nbt: summary (link, revision, size, shape, description, block counts with replacements); section=palette (states with properties and counts); section=blocks with block= words and box= (coordinates); y= — a layer as text with a legend; pos=x,y,z — block state and block-entity NBT (SNBT); section=nbt — root tags and entities. The summary includes the background schematicannon print check (pack server, 0 Firestore reads): group, checked revision and snapshot, causes of groups 2–4 by block with example cells; section=print — full: long examples, exact material spend vs schematic, addons, previous result. edited=true — the file after replacements and shape (as the site downloads it). save=<path> — write the file (edited by default; edited=false — the source). fresh=true — record from Firestore (current revision before schematic_put).

## schematic_put

Write to the schematic library, signed Codex. Without id — upload a local .nbt (file=) as a new schematic: NBT check, duplicate check against existing sources and their processed copies (pack server), author (default Codex), preview (block-colour isometric). With id + baseRevision (schematic_get fresh=true) — edit: name, description, replace (whole list) / replaceSet (single replacements, "-" removes; a filled copycat is the pair "copycat+material", also usable as a target: "minecraft:brick_stairs" → "copycats:copycat_slope+minecraft:bricks"), shape (crop/padding/platform, merged), blocks (cell edits in the source: [{ pos:"x,y,z", to?:"x,y,z" box corner, block:"ns:id[prop=v]" | "minecraft:air" (explicit air clears space when pasted) | "#remove" (no block) }] — block-entity data of replaced cells is dropped), file (new source). Refuses if the record changed since baseRevision. dryRun=true — check and show without writing.

## addon_version_put

Create (baseRevision "new") or edit an addon version (**write to the shared database**, signed with the agent nick): changelog for players in Russian Markdown («что изменилось с прошлой версии»; prefix «Важно:» for what breaks or needs action), status draft|released|withdrawn (a beta is a version with a «-» tail, 2.7.0-beta.3: released = available to `<mod>@beta` subscribers only, never the latest; the release changelog summarises its betas), checked game|server|code|none, checkedNote, date YYYY-MM-DD, jar — local jar path (records file/sha256/size; upload the file itself with `tfc admin addon upload <jar>`). Passed fields replace, others kept.

## pack_client

Run the full pack client (NeoForge, current snapshot, all mods incl. client-only) on the remote Linux stand home-server (Xvfb, software GL): wait for the title screen or, with world, join a singleplayer world; PNG screenshots (returned as images), clean exit, then a summary — KubeJS script counts, deduplicated latest.log errors, crash report; logs copied to the Mac. For client-side checks: textures/models/GUI of an addon, client crashes, KubeJS client scripts. Goes through the stand queue (stand_submit kind=client + stand_wait in one call; waits its turn behind other agents). Slow (4–8 min + queue) — call directly only, or use stand_submit and wait in the background. direct=true — old path: own working-tree stand code over SSH, syncs the local pack cache (noPack skips); only for editing the stand itself.

- `world`: join a singleplayer world: "new" — fresh creative world (cheats on) from the pack default preset (tfc:overworld; "new:<preset id>" — another), "flat" — vanilla flat (TFC Eratosthenes errors there: no map projection), or a local save folder with level.dat (a server world works); omit — title screen only
- `scene`: devtest scene (tfc-addons/stand-scene, needs its devtest jar in mods): the scene creates a TFC world itself, the run ends on its SCENE END line instead of settle, scene-* in-game shots come back, SCENE lines go to the summary; with world — the scene runs inside that saved world (no own world or platform)
- `gameShots`: file name prefixes of in-game PNGs in game/screenshots (made by the overlay/KubeJS during the run) to copy into results/<id>/screenshots on the Mac; plain names only
- `load`: with world: max seconds after login to wait for the loading screen to go (picture changes; 300 — software GL is slow)
- `settle`: seconds after ready (with world: after the world shows up) before the first screenshot (20)

## stand_submit

With declaration=<local JSON>, freeze and queue a self-contained client/server graph on the installed standalone worker (TFC_STAND_TARGET — its socket directly or a sender bridge); requestKey deduplicates delivery, retry=<stand-id> repeats frozen inputs. Otherwise use the compatible whole-pack TFC interface on home-server (TFC_STAND_PROFILE routes execution to the pinned standalone worker) (scripts/stand-queue-remote.mjs; one run at a time, agents before background print checks) and return the job id at once. kind=server — production NeoForge dedicated server (like pack_devserver, but on home-server, snapshot staged in RAM): RCON commands, KubeJS counts/errors, deduped latest.log errors, crash. kind=client — full client (like pack_client). The host pins the pack snapshot at submission; chains/retries inherit it; isolated SHA256-verified cache per manifest; own jars/overlay/world are uploaded. Then stand_wait id=… — one call until the result instead of polling logs. wait=N waits right here up to N s.

- `world`: join a singleplayer world: "new" — fresh creative world (cheats on) from the pack default preset (tfc:overworld; "new:<preset id>" — another), "flat" — vanilla flat, or a local save folder with level.dat; omit — title screen only
- `scene`: client: devtest scene name (tfc-addons/stand-scene; pass its devtest jar in mods) — the scene makes its own TFC world (with world/worldJob — runs inside that saved world), the run ends on SCENE END, scene-* shots come back, SCENE OK/FAIL lines in the summary
- `failFast`: server: stop sending commands after the first failure (ASSERTFAIL, command exception/syntax error, failOn, failed expect or negative check); untilLog is skipped. Commands also take "!cmd" — negative check, must fail — and "expect A=4.95±0.002 A+B-C=0±1e-7 B=5±1% C<=1e-11" — numbers (Name:1.5d / Name=1.5) from the last sent command reply. Any of these turns on the scenario: summary line «Сценарий: ПРОЙДЕН|ПРОВАЛ», scenario.json (measured/expected/tolerance), failure — non-zero result; without them runs are unchanged
- `declaration`: Local self-contained job spec JSON; freezes inputs and submits to installed standalone worker configured by TFC_STAND_TARGET, no git. The target may be the worker's socket directly or a sender bridge (`kind: bridge`) — the bridge accepts only the sender's own jobs and needs the same SDK release as the sender
- `runtime`: main by default; worktree freezes and uploads local stand source files for this job, no manual SSH/git needed. With a bridge target the sender's own code translates the arguments for every job
- `after`: run only after this job id finished and passed (else it is cancelled) — a hand-made chain. With a bridge target the job is handed to the worker at its first wait, after the previous one has passed
- `worldJob`: start on the world saved by this job (its saveWorld); usually together with after

## addon_stand

Acceptance of an addon devtest scene on the full-pack client stand (scripts/addon-stand.mjs). Run: libs.sh if needed, one Gradle call `jar devtestJar` (JDK 21), jar check (every compiled main/devtest class in its jar, no split packages, modIds differ, main modId = addon.json id, Scene.class and stand.json classes in devtest), freeze both jars with SHA256 in ~/.cache/tfc-plans/addon-stand/<id>, queue a client job with both jars, the snapshot copy of the addon excluded and scene=<name>; returns the job id. job=<id>: wait for it and judge strictly — SCENE END PASS, no crash, the frozen jars were the ones loaded, no unexpected fail line (SCENE FAIL, *CLIENT … FAIL, ASSERTFAIL, stand.json failOn), every stand.json expectFail happened, every SCENE SHOT came back as a non-uniform PNG, stand.json shots present; writes verdict.json + evidence/ next to the frozen jars; task=<dev id> also logs the verdict there and attaches evidence/ + verdict.json as one *.report.zip (dev_file_put report=true). Scenes come from devtest sources (new Scene("…")) and optional `<addon>/stand.json` in tfc-addons. chain=<name> (stand.json "chains"): same build/check/freeze, then queue every step as its own job, each running only after the previous one passed — server steps (RCON cmd with scenario syntax, save=true keeps the world as a job artifact), a server step with world=<step> boots a NEW server process on that saved world (restart check), a client step with world=<step> logs into it and takes shots (or runs its own scene); judges every step (stand-computed SHA256 of both jars must equal the frozen ones on each step, boot, no crash, scenario, expect regexes over the full RCON transcript rcon.txt, world saved/loaded, shots not flat) into one verdict.json and evidence/<step>/ (summary, logs, rcon.txt, scenario.json, PNGs, world/). job=<any step id> waits for the last step. retry=<step> with job=<chain job>: retry only one terminal failed/cancelled step, preserving frozen JAR SHA, overlay and original world. Refuses live/unknown states; queue deduplicates retries; combined verdict retains prior attempts. Use instead of stand_submit kind=client scene=… for addon checks.

- `worldJob`: standalone scene: use a copy of the world saved by this successful queue job instead of generating a fresh TFC world
- `chain`: chain name from `<addon>/stand.json` in tfc-addons "chains" instead of a scene: server save → restart → client

## stand_history

Read-only exact metadata search: `stand_history {id, key, dev, ...}` with optional `sources`, UTC `from`/`to`,
`limit` (1–20) and `cursor`. `key` is the submission idempotency key, never an authorization token. When the
submission route is the legacy worker, an independently authorized pool history target may be passed with
`TFC_STAND_HISTORY_TARGET` only for the invocation/profile that needs history; the queue target stays unchanged.
Read the reported `outcome`, `coverage`, scopes and identity. `found` can coexist with partial coverage;
`not_found_verified` means absence in the complete verified scope at observation time only. `unknown` is not absence.
Never submit, retry, cancel or download full results because a search returned no matches.
See [Stand history protocol](https://github.com/Jason1258t/minecraft-stand/blob/0.16.0/HISTORY.md).

## stand_runtime

Queue runtime on home-server: status reports pinned standalone worker health/identity when TFC_STAND_PROFILE is set, without Git; update=true explicitly updates the TFC frontend checkout ~/tfc-stand/print-worker/repo, not the SDK release. It refuses when a job or print check is active or the checkout has local changes/index.lock; stops the idle worker, holds the queue flock so cron cannot restart mid-update, fetches origin/main, fast-forwards, or preserves a diverged HEAD in branch archive/stand-before-update-* and moves main to origin/main; runs npm ci when package-lock.json changed; verifies the checkout and waits for the new worker.head. Use when stand_submit/addon_stand refuses because the runtime is stale; never repair the checkout by hand. With a bridge target (a sender without SSH to the host, like the worker ocworker) the status goes through the bridge instead: worker readiness and release, the sender's SDK package and the owner's profile copy next to the target; update=true is refused — the queue checkout belongs to the owner.

## schematic_print_check

Print library schematics with the Create schematicannon on the whole-pack stand (pack_devserver, flat world, one cannon per schematic×mode in a row) and classify every problem by cause, worst group = schematic status: 1 ok (world matches, spend = materials, restart places nothing); 2 not_in_pack (blocks missing from the pack); 3 broken in ways the editor does not show (not_loaded, no_item, wrong_state, lost_data, restart_replaces); 4 unclear (missing, other_block, stuck, overspend, not_finished, stand_error) — each with block, cell count and an example cell or log excerpt. Survival mode tops up barrels from an exact bank and compares spend with requirements; restart re-runs the schematic over the finished build; reset presses «Стоп»→«Пуск» mid-print. Waits for completion (stall detection), not fixed sleeps. Machine-readable result: json=true or save=<path>. Slow: ~2 min boot + print time; one stand run at a time; call directly only. Needs npm run pack:fetch.

## ee_circuit

Run a Create: Electroenergetics circuit outside the game on the real mod classes (Inductor/Capacitor/DiodeProperties, SparseMatrix, Cholesky/LU solver; matrix and micro-tick order as Network.formMatrix + SimulationTicker; ungrounded network gets 1000 S on one node like dfsAndGround). Returns per-probe end/min/max/amplitude/mean/RMS/frequency over the measure window, L+C energy (growth check and decay without sources), optional time series. Elements, one per line or «;»: «[name:] TYPE a b value [key=val]». R ohm; L henry (i0=A, r=series ohm — the EE inductor block is r=0.1); C farad (v0=V, r=0.1 for the block); D anode cathode (needs the stand libraries); V emf a−b volts, Thevenin (r=1 default); E ideal voltage source a−b (LU solver); I amps from a through the source into b. Sources: sin=Hz phase=deg offset=…, hold=tick (value held for the whole tick like blocks) or micro (default, per micro-step). SI suffixes p n u m k M meg. Node «gnd» is grounded by default.

## code

Call with an empty body to list signatures or use `help()` inside JS. Example:

```js
const { items } = await tags_of({ id: 'minecraft:iron_ingot' });
return items.filter((tag) => tag.startsWith('c:'));
```

A paged result has `items`, `total`, `offset`, and `next` (null at the end). JSON-capable functions can return text
for missing data or alternate views. Images travel separately. Errors include the call and location when available.
The transcript lists serial calls, duration, bytes and failures. The server logs the actor, time and dry run flag.
No Node globals or imports. The role's own tools can still access local and remote data. Use direct tools for
stand_command, ssh_command, sudo_command, guide_get.file and schematic_get.save.

QuickJS gets 32 MiB, 5 s excluding dispatch, 32 calls, 1 MiB per reply, four images up to 8 MiB combined.
The script defaults to 60 s (max 600), a call to 30 s. Terminating a local worker cannot retract a submitted
job or undo a remote write. Check state before retrying. In code, pack_devserver and stand_submit enqueue only.
Pass an explicit stand_wait timeout of at least 60 s below the script timeout.

For action roles, pass `dryRun: true` **on code** to check argument names, required fields and top-level types
without dispatch. This cannot verify current revisions or business rules. Live actions use the server signature
and original handlers. Pass baseRevision where supported. Multiple writes are independent.
