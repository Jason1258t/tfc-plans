# Pack MCP (`tfc-pack`)

The pack MCP server is a local program the coding agent (Claude Code, Codex, …) uses to ask about the pack: items, recipes, tags,
reference, settings, mod books, map, guides and site content. Without it the agent greps large JSON
(`public/recipes.json` — 7.7 MB) and unzips jars; with it answers are short, paged and already include the pack's
KubeJS changes.

People don't use it directly. This document covers how it works, what it can do and how to extend it. Tool descriptions
and parameter descriptions are in English (the agent reads them); tool output stays in Russian.

## Connection

- Server — `scripts/mcp/server.mjs`, stdio, registered in `.mcp.json` at the project root. Claude Code starts it when
  the project is open; other agents — their own config, see [agents.md](agents.md).
- No dependencies: the MCP protocol (line-delimited JSON-RPC 2.0: `initialize`, `tools/list`, `tools/call`, `ping`) is
  implemented in the server itself, without `@modelcontextprotocol/sdk`, so it's easy to move to the pack server.
- Firestore is read with the MCP service key (`TFC_FIRESTORE_KEY` in `.mcp.json`, default
  `~/.config/tfc/mcp-firestore.json`, role Cloud Datastore User; moved into `GOOGLE_APPLICATION_CREDENTIALS` of the
  server process only — setup in `scripts/mcp/firestore-key.example.md`), else as `firebase login`, via
  `scripts/firestore-rest.mjs`. On 401 `api()` refetches the token and retries once. Without login everything works except configs, guides, pack updates and site content.
- `javap` for `jar_javap` — system JDK; decompiler for `decompile` — Vineflower from the Gradle cache
  (`~/.gradle/caches/…/org.vineflower`, put there by the addon build) or `TFC_DECOMPILER`; Java — JDK 21 from
  `~/.gradle/local-tools/jdk21` or system.
- **After editing code in `scripts/mcp/`** restart the server: `/mcp` in terminal Claude Code or a new session in the
  app. Data (`public/`, jars, KubeJS) is re-read automatically when files change.

## Calling from a shell

`scripts/mcp-call.mjs` starts a server from `.mcp.json` (`tfc-pack`, `tfc-plans-dev`), makes one call and exits. For an
agent without the servers connected, or one whose harness call timeout is shorter than the tool. Works from any folder
and worktree; writes are signed as usual (`TFC_AGENT_NICK` or the detected agent). No need to write a JSON-RPC client.

```bash
node scripts/mcp-call.mjs                                     # servers
node scripts/mcp-call.mjs tfc-pack                            # tools of a server
node scripts/mcp-call.mjs tfc-plans-dev dev_get --schema      # parameters of a tool
node scripts/mcp-call.mjs tfc-pack item_get '{"id":"tfc:powder/flux"}'
node scripts/mcp-call.mjs tfc-pack pack_devserver @args.json --timeout 1200
```

- Arguments: a JSON string, `@file`, or `-` (stdin). A file is the way around shell quoting (PowerShell).
- `--timeout <s>` — default 300, `0` — no limit. It stops the MCP server, and the server stops the stand it started. A stand
  took 478 s in a real run, so pass more than the default for it, above the tool's own `timeout` (`pack_devserver` —
  900 s to boot, plus the commands and shutdown; `pack_client` — sync, up to 900 s to the menu/world, shots, exit:
  `--timeout 1500`).
- `--out <dir>` — where images go (default a new temp folder); the path is printed. `--json` — the raw result.
  `--verbose` — the server log on stderr.
- Tool text goes to stdout, a tool error to stderr. Exit code: `0` success, `1` tool or server error, `2` bad call,
  `124` timeout.
- Each call is a new server process (`tfc-pack` code index and caches start cold), so don't loop it where a connected
  server is available.

## Data sources

The server builds nothing itself: it reads what the site scripts built. Stale site data → stale answers.

| What                                                                        | From                                                                                                            | Refresh with                                    |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Items, recipes, tags, reference, mod manifest                               | `public/*.json`                                                                                                 | `npm run mods`                                  |
| KubeJS rules and recipes, `kubejs/data`                                     | `public/kubejs.json`, `kubejs-data.json`                                                                        | `npm run kubejs`                                |
| KubeJS sources                                                              | `instance/kubejs/<layer>/`                                                                                      | `npm run pack:fetch -- --kubejs`                |
| Quest book (FTB Quests)                                                     | `~/.cache/tfc-plans/pack/config/ftbquests/quests/`                                                              | `npm run pack:fetch`                            |
| Mod code, books, translations, loot tables                                  | `~/.cache/tfc-plans/pack/mods/*.jar` (and nested jar-in-jar)                                                    | `npm run pack:fetch`                            |
| Candidate mods (not in the pack)                                            | `<root>/.cache/mcp/candidates/*.jar`                                                                            | `candidate_get` (path / Modrinth / link)        |
| Minecraft + NeoForge code and sources (Mojang names)                        | `tools/<addon>/build/moddev/artifacts/neoforge-*.jar`, `-sources.jar`                                           | addon build (`./gradlew build`, docs/addons.md) |
| Vanilla translations                                                        | `.cache/assets/minecraft-1.21.1/`                                                                               | `npm run mods` (fills the cache)                |
| Resource packs                                                              | `instance/resourcepacks/`                                                                                       | `npm run pack:fetch`                            |
| Minecraft and NeoForge resources (models, textures)                         | `tools/<addon>/build/moddev/artifacts/neoforge-*-client-extra-aka-minecraft-resources.jar` and `neoforge-*.jar` | addon build                                     |
| Addon resources and classes                                                 | `tools/<mod>/src/main/resources`, `build/classes/java/main`                                                     | addon edit, `./gradlew build`                   |
| Server and world configs                                                    | Firestore `config`                                                                                              | `npm run serverconfig`, `npm run world`         |
| Guides, tasks, datapacks (also as a recipe layer), schematics, site scripts | Firestore                                                                                                       | site edits                                      |
| Pack updates                                                                | Firestore `packUpdates`                                                                                         | written on deploy (`pack-release.mjs`)          |

A git worktree has no `public/` or `instance/`: the server finds the main checkout
(`git rev-parse --git-common-dir`) and reads from there. Pack jars are not in the repo at all: they live in the snapshot
cache outside it (one copy per machine, `scripts/pack-cache.mjs`), filled by `npm run pack:fetch` (address and key —
`TFC_PACK_URL`/`TFC_PACK_TOKEN` or the `tfc` app login). Without it the jar tools answer «нет папки модов … npm run
pack:fetch»; data tools (items, recipes, tags) work from `public/`.

Paths can be set via env vars (for running on the pack server):

| Variable                                    | Default                                                                                                                                  |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `TFC_PACK_ROOT`                             | main checkout root                                                                                                                       |
| `TFC_PUBLIC_DIR`                            | `<root>/public`                                                                                                                          |
| `TFC_PACK_CACHE`                            | `~/.cache/tfc-plans/pack` (snapshot copy from `npm run pack:fetch`)                                                                      |
| `TFC_MODS_DIR`                              | `$TFC_PACK_CACHE/mods`; when set, `.cache/mcp`, `instance/`, `tools/` are looked up next to it (pack server)                             |
| `TFC_INSTANCE_DIR`                          | `<root>/instance`                                                                                                                        |
| `TFC_KUBEJS_DIR`                            | `<root>/instance/kubejs`                                                                                                                 |
| `TFC_VANILLA_DIR`                           | `<root>/.cache/assets/minecraft-1.21.1`                                                                                                  |
| `TFC_PLATFORM_JAR` / `TFC_PLATFORM_SOURCES` | newest `neoforge-X.jar` / `-sources.jar` in `tools/*/build/moddev/artifacts`                                                             |
| `TFC_DECOMPILER`                            | newest Vineflower in the Gradle cache                                                                                                    |
| `TFC_AGENT_NICK`                            | launching agent (`Claude`, `Kimi`…; unknown — `Агент?`) — author / `updatedBy` of every write; set per agent, see [agents.md](agents.md) |

## Agent's usual path

The server sends a short version of this to agents as its instructions.

- Game facts, recipes, tags, configs, mod code, logs, guides and site content — this server first, not grep over
  `public/*.json` or unzipping jars. In a worktree it reads `public/` of the main checkout; pack jars — from the snapshot
  cache `~/.cache/tfc-plans/pack/mods`, filled by `npm run pack:fetch`; there is no `mods/` in the repo.
- Mod code: `decompile method=` to read; `bytecode` instead of `javap` in a shell — method outline, any jar or classes
  folder on disk (addon `libs/`, `build/classes`, `.mixin.out`), `diff` of two mod versions.
- Crash / "what broke" → start with `log_analyze`.
- How an Electroenergetics circuit behaves (LC, filters, sources, diodes, energy growth) → `ee_circuit`, not a
  hand-written Java program or the stand.
- A mod not in the pack (integration analysis) → `candidate_get`, then jar tools with `jar=candidate:<file>`.
- Editing addon resources → `resources_check` + `model_render`. Developing an addon (new addon, block, mixin) → skill
  `addon-dev`; releasing an addon to the site → skill `addon-release` (`addon_check`). An addon's devtest scene in the
  full client → `addon_stand addon=<path> scene=<name>`, then `addon_stand job=<id> task=<dev id>` (not a hand-made
  jar + `stand_submit`). Persistence across a restart, a saved world to log into → `addon_stand chain=<name>` from
  `tools/<mod>/stand.json` (not a hand export + rsync of the world).
- Pack config changes → `config_propose`, not "edit the file".
- Other pack file changes (KubeJS scripts, lang, resources, whole files) → check the overlay on the whole pack first —
  `pack_devserver overlay=<dir>` (production dedicated server with full KubeJS, no game needed; the same on `test1a`
  without loading the Mac — `stand_submit kind=server overlay=<dir>`; client-side resources, GUI or client crashes —
  `pack_client overlay=<dir> world=flat`, full client on `test1a`) — then
  `npm run tfc -- admin propose <overlay dir> --note …` (agent key in the `tfc` app settings —
  `%APPDATA%\tfc\config.json` on Windows, `~/.config/tfc/config.json` on macOS/Linux, see `cli/lib/config.mjs`; base on
  the current snapshot, `tfc admin updates` to see status); the host subscribes a test profile
  (`tfc admin updates subscribe <id> --profile тест`) or pulls, then approves. Jars — `--jar <file>` (old versions of the
  same jar are removed automatically, shown in the plan; `--keep-old`), site datapacks to confirm with the snapshot —
  `--datapack <id|name>`, preview — `--dry-run`.
- Site tasks/plans/guides/datapacks → its write tools (signed with `TFC_AGENT_NICK` or the detected agent, with
  `baseRevision`), not ad-hoc scripts. Site-content tools cost Firestore reads — don't loop them.
- A needed tool is missing or answers wrongly, and you had to fall back to grep/unzip/a script → finish the current task
  by the workaround, then propose a separate session (own worktree, branch `feat/mcp-<short>`) to add the tool per
  [Adding a tool](#adding-a-tool); in the brief say what you looked for, the workaround, and the desired answer. Bigger
  things — [plans/mcp-next.md](plans/mcp-next.md).

## Tools

86 in total. Asterisk — required parameter. Lists have `limit` and `offset`; the answer says «дальше: offset=…».

Regex queries (`query` of `log_analyze`, `regex=true` in searches, `grep`, `members`) are case-insensitive; leading
Java/PCRE flags (`(?i)…`, `(?s)…`) are accepted. Non-regex search understands «`a|b`» — any of.

### Items, recipes, tags

Merging is as on the site: recipes from `kubejs/data` and scripts replace a mod recipe with the same id; KubeJS removals
apply only to datapack recipes; `replaceInput`/`replaceOutput` are applied to inputs and outputs.

Beyond the site, `recipes_for`, `recipes_using` and `recipe_get` include **site datapacks** (Firestore `datapacks`):
flagged «ставить» (`install = true`, the `tfc` app puts them into the world) form a layer over mods (same-id recipe
replaced, source «датапак сайта <name>»), below `kubejs/data` and scripts; KubeJS removals and replacements apply to it.
The order «`kubejs/data` over world datapacks» follows the site, not checked in game. Unflagged datapacks appear as a
separate line «есть на сайте, но не ставится». Files are built by the same `packages/core/src/datapackFiles.ts` as the site; the
collection is read whole (~10 reads) every 10 minutes. Without Firestore login — no layer, with a warning.

| Tool                                                  | Does                                                                                                                                                                                                                |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `items_search(query*, mod)`                           | find an item by Russian/English name or id                                                                                                                                                                          |
| `item_get(id*)`                                       | item: mod, jar, tags, recipe count, food/fuel/melting/botany                                                                                                                                                        |
| `recipes_for(output*, status, type)`                  | how to obtain: recipes with the item, fluid or tag as output, with in-game status                                                                                                                                   |
| `recipes_using(input*, via_tags, status, type)`       | where used: directly, via tags and after KubeJS replacements                                                                                                                                                        |
| `recipe_get(id*)`                                     | full recipe: source, which KubeJS rule removes or changes it (file:line), JEI-like layout, JSON                                                                                                                     |
| `recipe_conflicts(type, recipe, id, inputs, outputs)` | would a new recipe be intercepted: same type + same inputs (tags considered) or same shaped grid (mirror); same id → replaced. Sources: mods, kubejs/data, KubeJS scripts, site datapacks (KubeJS removals applied) |
| `tag_members(tag*, kind, expand)`                     | tag members after mods and KubeJS, nested tags expanded                                                                                                                                                             |
| `tags_of(id*, kind)`                                  | tags containing an item, fluid or block                                                                                                                                                                             |

Recipe status: «работает», «изменён KubeJS», «удалён KubeJS», «отключён заглушкой датапака» or «работает, но есть
удаление с неразборчивым фильтром».

### Reference and settings

| Tool                                 | Does                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reference_get(section, filter, id)` | site reference sections: `ores`, `smelt`, `chains`, `metals`, `fuels`, `liquid`, `foods`, `botany`, `greenhouse`, `meals`, `skillet`, `multiblocks`, `power` (with `kubejs/data` corrections)                                                                                                                                                      |
| `config_get(file, key, mod)`         | mod settings by layer: world save > `serverconfig/` > pack `config/` > value from mod code. TOML (`<mod>-server/common.toml`, `<mod>/server.toml`) and since 2026-10-21 JSON5 at the root of `config/` (`worldborder.json5` and other Collective mods; nested `*.json5` — import with `--all`). Unapplied edits marked ⏳                          |
| `config_propose(note, edits)`        | propose a TOML config edit: `edits: [{ file, key, value }]`, full key (`blocks.crops.cropGrowthModifier`); checks key, type and range from mod code, layer (a world-save key is refused), no pending edit of the same key. Writes Firestore `configChanges` (signed `Claude`); the host applies files — `tfc admin changes pull` (docs/tfc-app.md) |
| `config_changes(status, id, cancel)` | edits and the host's per-key result (`pending` default, `applied`, `rejected`, `cancelled`, `all`); `cancel=<id>` cancels an unapplied one                                                                                                                                                                                                         |

### Pack

| Tool                                                                 | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mods_list(query, sort)`                                             | pack mods: id, name, version, jar, item and recipe counts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `mod_get(id*)`                                                       | mod: sha1, items, recipes by status, recipe types, tags, configs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `pack_updates(id, section, kind, mod, query)`                        | pack update history: feed, full record, mod changelog from Modrinth, patch notes. 10 min cache                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `mods_freshness(status, mod, deps, beta, neoforge, refresh, format)` | how far behind each mod is (Modrinth by sha1, CurseForge by fingerprint, needs `CURSE_FORGE_API_KEY`; pack devs' GitHub releases by jar name, optional `GITHUB_TOKEN` / `gh` login): colour by x/y/z lag, newer betas, new required deps; `mod` — one mod + changelogs of newer **releases**, oldest first, paged by version (`offset`/`limit`; HTML → text); `beta=true` — with betas, up to the newest beta; `deps=true` — downloads the new jar (cache `.cache/mcp/fresh/` next to `mods/`), checks its `neoforge.mods.toml` and jar-in-jar against the pack with our jar swapped out (as `mods_check`; `neoforge=` for NeoForge ranges), changed/removed ranges vs ours, pack mods whose ranges it breaks; `format=json` — raw report. Live, 10 min cache. Plan — [plans/mod-freshness.md](plans/mod-freshness.md); update plan from it — skill `update-plan` |

### KubeJS sources

Marks in answers: `−` remove, `~` replaceInput/Output, `+` recipe, `#` tag, `@` own item — what the site parsed from the
line. If files are newer than the parse, the tool warns: time for `npm run kubejs` (`npm run dev` replaces a local parse
with the snapshot's unless `TFC_KEEP_MODS=1`).

| Tool                                                         | Does                                                                            |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `kubejs_files(layer, folder, path)`                          | files by layer (`pack`, `world`) and folder, with line and parsed-record counts |
| `kubejs_search(query*, regex, context, layer, folder, path)` | search script text and `data`/`assets` files: words, «`a                        | b`», or regex (`regex=true`) |
| `kubejs_read(path*, grep, notes)`                            | file by lines with parse marks                                                  |

### Mod code

| Tool                              | Does                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------- |
| `jar_find(pattern*, jar, nested)` | files and classes in jars: path part, dotted class or glob (`data/tfc/**/*.json`) |
| `jar_read(jar*, path*, grep)`     | text file from a jar by lines                                                     |
| `jar_javap(class*, jar, method)`  | bytecode of a class or one method; without `jar` the class is found via the index |

`jar` — file name, part of it or mod id; nested — `<jar>!<path>` (or an unambiguous part of the name); Minecraft +
NeoForge — `minecraft`.

### Candidate mods (not in the pack)

For integration analysis (skill `integration-plan`): read a mod that isn't installed without unzip/javap.

| Tool                                                                         | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `candidate_get(jar, path, modrinth, version, url, download, section, query)` | registers a candidate jar into `.cache/mcp/candidates/`: `path` — local file (scratchpad), `modrinth` — slug/id (newest NeoForge 1.21.1 release or `version`; unknown slug → search hints), `url` — direct link from cdn.modrinth.com / forgecdn.net / GitHub. **Without `download=true` nothing is downloaded** — it reports file, source and size to ask the user. Summary: mods and versions, license, deps checked against the pack like `mods_check` (as a replacement if the mod is already in the pack), jar-in-jar vs pack versions, side, content by `block./item./fluid…` lang keys with ru_ru coverage, blockstates, recipes by type, tags (`c:`), worldgen and biome modifiers, other data, `ModConfigSpec` classes, mixin configs and targets also mixed by pack mods. `section=` `content`, `recipes`, `tags`, `worldgen`, `config` or `mixins` — full lists (`query` filters; tags show if the pack has the same tag). No args — registered candidates |

After `candidate_get`, `jar="candidate:<file or part>"` (nested: `candidate:<file>!META-INF/jarjar/x.jar`) works in
`jar_find`, `jar_read`, `jar_grep`, `jar_javap`, `class_find`, `class_info`, `class_hierarchy` (ancestors) and
`decompile`. Candidates never enter the pack class index, recipes or items: `class_find` without `jar`, `mixins`,
`code_refs` stay pack-only.

### Pack debugging: mod code, mixins, dependencies, logs

The class index covers all pack jars, their nested libraries (jar-in-jar via `META-INF/jarjar/metadata.json`, like
the loader, and nested-in-nested) and Minecraft + NeoForge with Mojang names from the addon build cache. Built in memory
in ~3.5 s on first request (~75k classes), then rebuilt only for changed jars. `.class` parsing is own
(`bytecode.mjs`), no JDK.

| Tool                                                                    | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `class_find(query*, jar, kind, mixin, platform)`                        | classes by name part, full name or glob (`*Furnace*`): kind, parent, jar and mod; mixin targets                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `class_info(class*, jar, members, synthetic)`                           | class from bytecode: ancestors with mods, interfaces, annotations, fields with constants, methods with signatures and source lines (`:66–89` — for crash stacks), mixins on the class, other jars with the same class; ⚠ if a common class references client-only classes (below)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `class_hierarchy(class*, jar, direction, depth, platform)`              | ancestors and all interfaces; tree of subclasses and implementations across the pack                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `code_refs(target*, kind, jar, subtypes, self, platform, access, side)` | who uses it — with method and line: class (`extends`, `new`, calls, signatures, annotations and mixin targets), method/field (`Owner#name`, `*#name`; `subtypes` — calls via subclasses; the owner class itself included; for a class — `self` to include it), string (`"tfc:…"`, config key). For fields — «ЗАПИСЬ»/«чтение» (`access=write` — only writers); each site shows the code side. ~2–6 s over the pack                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `event_listeners(event*, subtypes, platform, kubejs)`                   | who listens to a NeoForge event: `@SubscribeEvent` with the event, its ancestors and subclasses (priority, `@EventBusSubscriber`), `addListener(…)` with lambdas and method refs; KubeJS scripts — `NativeEvents.onEvent`/`Java.loadClass` with the class and KubeJS events (`PlayerEvents.loggedIn` …) dispatched from KubeJS's own handler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `mixins(target, method, class, mod, platform)`                          | `target` — mixins on a class by method (`@Inject`/`@Redirect`/`@Overwrite`/MixinExtras, `at`, priority, config), possible conflicts and ⚠ «mixin on this class may crash a dedicated server»; `class` — one mixin; `mod` — a mod's mixins and configs; no params — overview: targets without class, undeclared configs, classes mixed by many mods                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `bytecode(class, jar, method, query, diff)`                             | compact bytecode, own parser, no JDK — instead of `javap` in a shell. Without `method`: one line per method — calls, fields read/WRITTEN, strings, numbers, created classes (`query` — only methods mentioning it). `method` (regex): op stream per source line without stack noise — locals by name, constants, fields, calls, branches with target lines (`[a]` — target in the same line, `↑` — backwards = loop), `switch`, lambdas, string concat; boxing calls dropped. `jar` also takes a **path**: a `.jar`, a classes folder (`tools/<addon>/build/classes/java/main`, `run/.mixin.out/class` — class after mixins, libs from Gradle) or a `.class`. `diff=<jar or path>` — the other version: with `class` — fields/methods added/removed/changed with call/field/constant differences; with `method` — line diff; without `class` — which classes of two jars changed (byte-equal skipped, line-number-only counted separately) |
| `decompile(class*, jar, method, grep)`                                  | source: mods — Vineflower (cache `.cache/mcp/decompile`, ~1–4 s first time), Minecraft — `-sources.jar`; `method` — one method only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `jar_grep(query*, regex, path, jar, nested, context)`                   | text in jar files (json, toml, lang, mixins.json, data/, assets/), no classes; «`a                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | b`» |
| `mods_check(mod, neoforge, minecraft, side)`                            | dependencies from `neoforge.mods.toml` of all jars and nested: missing mod, wrong version, incompatible, mod in two jars, same classes in different jars, minimum NeoForge; `mod` — one mod and who depends on it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `log_analyze(path, text, level, query)`                                 | log or crash report (`latest.log`, `crash-*.txt`, `.gz`, game folder — takes the newest; or stack text): deduplicated errors, stack → mod, mixin handlers → mod, `NoSuchMethodError` decoding, missing class, mixin not applied, missing dependency, broken recipes and KubeJS scripts. Crash report: header (Connector, Sable ask to retry without them), thread, exception, mods in stack, mixins on top frames, section details (level, block, entity), system and player mod-list diff. `level=timeline` — game chronology (below). Player IPs hidden                                                                                                                                                                                                                                                                                                                                                                                  |

Verified against code, not memory:

- `mods_check` mirrors FML 4.0.42 (`ModSorter.verifyDependencyVersions`, `VersionSupportMatrix`): dependencies of the
  other side aren't checked, `optional` only if the mod is present, `discouraged` — log error without stopping; on
  Minecraft 1.21.1 a dependency counts if the range includes `1.21` (for `minecraft`) or `21.0.166` (for `neoforge`) —
  hence JEI with `[1.21, 1.21.1)` works. `dependencyOverrides` from `config/fml.toml` not handled.
- Mixins (Mixin 0.8.7): targets without a class — only WARN, mixin skipped (`@Pseudo` — silently); an apply error
  (inject didn't find the method) in a `required` config — crash, otherwise WARN (`MixinProcessor`).
- Minecraft sources — the newest NeoForge with `-sources.jar` in addon caches (`tools/*/build/moddev/artifacts` and one
  level deeper — `tools/rw-host-fix-mod/devserver/build/…`; now 21.1.251, same as the host); `decompile` prints the
  version. Minecraft line numbers in a game stack may differ (game — Mojang bytecode, here — recompiled sources). Mod
  class line numbers come from bytecode and match the stack.
- Code side (`code_refs`, `event_listeners`): «клиент» — package `client`, `@OnlyIn(CLIENT)`,
  `@EventBusSubscriber(Dist.CLIENT)` or a client-class parameter (`ClientPlayerNetworkEvent…`); «обе стороны» —
  handlers of `LevelEvent*`, `EntityJoin/LeaveLevelEvent`, `EntityTickEvent`, `LevelTickEvent`, `PlayerTickEvent`: they
  fire for the client world too. A handler is a method with `@SubscribeEvent` or a single event parameter
  (`addListener(this::onX)`). In singleplayer and «host world» client and integrated server share one process and static
  fields — that's how TFC Real World 4.1.4 wiped the server's map settings (`onLevelUnload` → `clearServerConfig`).
- "Client only" for the `class_info`/`mixins` warning: `net/minecraft/client`, `net/neoforged/neoforge/client`,
  `com/mojang/blaze3d` and mods' `…/client/…` packages. A dedicated server doesn't load them (RuntimeDistCleaner:
  «Attempted to load class … for invalid dist DEDICATED_SERVER»); a mixin that rewrote a common class with such
  references can fail on frame recomputation — that's how the first `rw-host-fix` crashed.

#### Log timeline (`log_analyze level=timeline`)

Game events only, in order: integrated/dedicated server start, join (with coordinates from `PlayerList`), leave,
dimension change (Iris «dimension change» and JourneyMap «Dimension change» — one line per change), commands
(`issued server command`) and their replies (`[Player: …]`: teleport, gamemode change), `MinecraftServer` lines — chat,
deaths, join/leave, saves (at most once per 30 s), «Can't keep up» and errors after joining (one per kind, ×N repeats).
Client chat duplicating a server line is collapsed. Noise from LOD (Voxy/Roxy), ChunkBuilder, ByePregen, recipes,
`ClientRecipeBook`, JEI/EMI, models and sounds removed. `query` adds own lines (e.g. `eratosthenes|portal`).

#### Players' reports (`reports_list`, `report_get`)

A player runs `tfc report` (cli/lib/reports.mjs): latest/N latest/named logs or crash reports from the game folder (host —
also the server folder) go to the pack server (`POST /site/reports`; since 2026-11-14, dev #360 — its own `reports.db` + files by sha256,
before that Firestore `files`; player IPs `/1.2.3.4:5678` → `/<ip>` before upload; several files — one zip,
a single file over 1 MB — zipped). The site shows them in «Разработка» → «Краш-репорты»/«Логи» with a copy-for-agent
button; the CLI prints the same line: `Отчёт «name» — tfc-report:<id> — …/dev?report=<id>`. Both tools read the pack server
(`GET /reports`, the `tfc` key or `TFC_PACK_URL`/`TFC_PACK_TOKEN`) — zero Firestore reads.

| Tool                                                      | What it answers                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reports_list(kind, author, query)`                       | uploaded reports, newest first: id, type, name, size, author, date, note, file count, task. `GET /reports` of the pack server, cached 1 min                                                                                                                                                                                                                                                                                             |
| `report_get(id, file, mode, level, query, limit, offset)` | `id` — bare id, `tfc-report:<id>` or the site link. Downloads into `~/.cache/tfc-plans/reports/<id>/` (`TFC_REPORTS_CACHE`; a file id never changes — next calls hit the cache), unzips zip/gz, lists files, then `mode=analyze` (default) — `log_analyze` on the main file (crash report / hs_err, else the newest log) or `file=`; `mode=text` — raw lines (`query` — regex filter); `mode=none` — list only. Size and SHA256 checked |

### Mod books

TFC field guide (Patchouli, with entries from 14 addons and pack KubeJS — 173 entries, 139 in Russian) and the IE
engineer's manual (133 entries, Russian only in addon sections). Layers: jar → KubeJS → resource packs, top wins. Index
built in memory in ~75 ms on first request.

| Tool                                        | Does                                                                                          |
| ------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `books_list(book, category, lang)`          | books; with `book` — table of contents with entry ids                                         |
| `book_search(query*, book, category, lang)` | full-text search (Russian words by stem: «крица» finds «крицы»)                               |
| `book_entry(id*, book, lang)`               | entry as readable text: no markup, recipes with pack status, climate and settings substituted |

Not indexed: IE entries built by code (deposits, shaders) and Ponder scenes.

### Quest book (FTB Quests)

The in-game quest book: `config/ftbquests/quests/` of the pack snapshot (next to the jars), read live; `overlay=` reads a
folder of edits over it. Texts live apart from chapters, one file per language (`lang/ru_ru.snbt`, fallback `en_us`);
SNBT parsing and writing — `@tfc/core/snbt` (byte-exact round trip of every pack file), model — `@tfc/core/ftbQuests`,
edits — `@tfc/core/ftbQuestsEdit`. The site shows the same book from `public/quests.json` (part `quests` of `npm run pack`).

| Tool                                                 | Does                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `quests_list(query, overlay)`                        | groups and chapters (title, quest count, filename, id); with `query` — quests by title/description/task items (item names too)                                                                                                                                                                                        |
| `quest_chapter(chapter*, quest, format, overlay)`    | `text` — quests with id, x/y, dependencies (titles, other chapters), tasks, rewards; `spec` — JSON for `quest_chapter_put`, raw texts with `&` codes, paged by size; `snbt` — the chapter file and its ru_ru lines                                                                                                    |
| `quest_chapter_put(spec*, chapter, overlay, dryRun)` | creates or edits a chapter **into an overlay folder** (default `.cache/mcp/quests-overlay`): chapter file + whole `lang/ru_ru.snbt` (and `en_us` with `en` texts). Merge by default, `replace`, `remove`; untouched fields, components and line order stay; checks items/tags, dependencies, overlaps; prints new ids |

Workflow: `quest_chapter format=spec` (or a new spec) → `quest_chapter_put` → `quest_chapter overlay=…` to read it back →
`stand_submit kind=server overlay=…` (FTB Quests loads the book at start; errors are in `latest.log`) → the host gets the
folder via `npm run tfc -- admin propose <overlay> --note …`. Lang files in the overlay are whole files: propose them
from a fresh overlay, not over an older pack version. Quest positions and look are not visible without the game — the host
can move nodes in the in-game editor.

**Ids.** FTB Quests reads an id with `Long.parseLong(hex)`: 16 digits starting with 8–F overflow, and the mod silently
gives the object a random id on every load — its lang texts and dependencies are lost (chapter shows «Безымянный»).
New ids therefore start with 0–7 (`newQuestId`, `isQuestIdReadable` in `@tfc/core/ftbQuests`). Any `quest_chapter_put`
on an existing chapter replaces unreadable ids in it (chapter, quests, tasks, rewards, quest links) and renames their
lang keys; dependencies from other chapters on the old ids are only warned about. To repair a chapter, put an empty spec
`{}` into a fresh overlay.

### Blocks, entities, loot

The item library is items only. Blocks without items, entities, fluids, effects are found via translations.

| Tool                             | Does                                                                                                |
| -------------------------------- | --------------------------------------------------------------------------------------------------- |
| `lang_search(query*, kind, mod)` | ru/en translations of all jars, vanilla, KubeJS and resource packs (~53k keys): entry kind, id, mod |
| `block_get(id*)`                 | block: names, whether it has an item, block tags, blockstate and models, drops                      |
| `loot_for(id*, kind, raw)`       | loot table of a block, entity, chest: pools, counts, conditions, NeoForge global modifiers          |
| `loot_sources(item*, kind)`      | where an item drops from: directly, via tag, nested table, modifier                                 |

Tables from `kubejs/data` override mod files with the same path.

`blockstate_check(states*, all)` — for code that builds block states itself (building generator #166, schematics):
each state `{ id, properties? }` or `"ns:path[k=v,…]"` (no namespace = `minecraft`) is checked against the site block
models `block-models/<ns>.json` (`scripts/mods/block-models.mjs`): ✓ block and variant exist, ⚠ incomplete (variant
properties not given, multipart value no part mentions, no part matches), ✗ no block / unknown value / no variant for
the combination, ? no data for the mod. Multipart — each property may come from its own part (glass pane); the answer
counts matched parts. Properties absent from the blockstate (`waterlogged`, TFC `natural`) don't affect the model — a
note, not a warning. Data: `public/block-models` of the main checkout, else the live site (they are published only
by the pack server; kept in memory 15 min); matching repeats `src/entities/schematic/blockModels.ts`. > 30 states —
only problems are listed unless `all=true`.

### Client resources: models, textures, checks

The Minecraft client can't run from MCP (no display), so what it does with resources at load time is reimplemented
here. Resources are resolved by layer as in game (first that has the file): pack resource packs → KubeJS assets → addon
folders `tools/<mod>/src/main/resources` (fresher than their jars) → mod jars → Minecraft and NeoForge.

| Tool                                                                                                                           | Does                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `model_render(id*, kind, state, view, size, addon, texture, bones, silhouette, caps, panelInsets, compare, beforeAddon, task)` | **PNG image**: blockstate → variant → model with `parent` → 3D under `display.gui` rotation (or top/side view); `item/generated` items — by layers; GeckoLib model (`kind=geo` or id `ns:geo/….geo.json`) with `texture=`. Text: model chain (GeckoLib — bone tree with cube counts), where each texture comes from, warnings |
| `texture_get(path*, size, colors, addon)`                                                                                      | texture **image** (nearest-neighbour upscale) and palette: frequent colours with shares, size, animation frames, source                                                                                                                                                                                                       |
| `resources_check(addon \| mod, props, filter, limit, verbose)`                                                                 | check a pack mod or an addon from `tools/`: errors, warnings, info                                                                                                                                                                                                                                                            |

EE Extras code-rendered details (dev #408): `caps=[{contacts:[0,1], nodes:[[x,y,z],[x,y,z]],
outward:[nx,ny,nz]}]` adds cable covers using `CableCapGeometry` and `CableCapRender` geometry. Coordinates
are in block units **after** the base block's `FACING`/`ROLL`; use positions from the actual runtime or verified
mod code, not guessed positions. `outward` is the renderer's outward normal (projected perpendicular to the pair).
This renders the supplied pair; it does not establish its accessibility, device compatibility or saved-world state.
`panelInsets=[{center:[x,y,z]}]` adds duplex inlets using `ElectricalPanelSlot.center` **before** facing rotation;
`state.facing` rotates the panel and its inlets together. Upper/lower placement, 0.5 scale and model state
`facing=up,roll=false,flip=false` match `PanelInlet.render`/`PanelInletGeometry`. Limits: 32 covers + 32 inlets.

`compare=true` returns two images, with Russian captions «До» (base) and «После» (details).
`beforeAddon=<old addon folder>` instead compares old/current resources with the **same supplied geometry**;
it does not execute historical Java code. `task=<dev id>` explicitly writes each PNG and a captions text file to
the task attachments. PNG order matches captions and filenames `before`/`after`; these are technical renders,
not client screenshots. Example (coordinates independently checked against the device's runtime layout):

```json
{
  "id": "ee_extras:bidirectional_converter",
  "addon": "tools/ee-extras-mod",
  "state": "facing=up,roll=false",
  "caps": [
    {
      "contacts": [0, 1],
      "nodes": [
        [0.1875, 0.3125, 0.1875],
        [0.8125, 0.3125, 0.1875]
      ],
      "outward": [0, 1, 0]
    }
  ],
  "compare": true,
  "task": 408
}
```

Renderer (`scripts/mcp/render.mjs`) — port of `tools/ee-extras-mod/art/iso.py` plus: `parent`, element rotation
(`rotation`, `rescale`), variant `x`/`y` rotation, default `uv`, face `rotation`, normal shading, translucency,
multipart. `display.gui` [x, y, z] rotation as in game (`rotationXYZ`, checked against Minecraft Wiki icons: furnace
mouth **right**, chest lock right; drawn mirrored before 2026-10-21). `tintindex` colouring only where the colour is
known from code (backpacks, fluid in buckets); grass and leaves grey; animation — first frame. Supports OBJ
(`neoforge:obj`, IE `ie_obj`, `.obj`/`.obj.ie` files; `ie_obj` has v flipped as in IE), `composite`,
`separate_transforms` (inventory view), IE `conf_sides`, Sophisticated Backpacks; models with only `overrides` — the
override at properties 0. Textures that exist only via the block atlas (`paletted_permutations` in
`assets/minecraft/atlases/blocks.json` of any mod — palette recolouring like Minecraft's `PalettedPermutations`) are
resolved too: TFC bookshelves, lumber, boats, signs by wood (`<texture>_<wood>`; `palettedTextures()` in render.mjs).

Drawn-by-code models — **registry `scripts/mcp/models/`**, one module per mod (ported from code, not checked in game).
A group module is `{ name, loaders, flat, items, objCallbacks }`: model-loader geometry, flat layered items,
`builtin/entity` items (item renderer in code) and visible OBJ groups; registered by a line in `GROUPS`
(`models/index.mjs`). The engine (`render.mjs`) calls the registry via `modelContext` and knows no mod names; a handler
that crashed or didn't recognise data after a mod update is «не умею»: the item stays a texture, the reason goes to
warnings, the build doesn't stop. Current groups:

- `minecraft.mjs` — chests, beds, shulkers, banners, heads (incl. dragon and piglin; mirrored cubes `mirror`), shield,
  conduit, decorated pot — Minecraft entity models (ModelPart tools — `scripts/mcp/entityModels.mjs`);
- `neoforge.mjs` — `composite`, `fluid_container` (fluid bucket: fluid texture and colour from mod classes,
  `scripts/mcp/fluids.mjs`; IE — texture from `FluidEntry.make("name", rl("…_still"))`);
- `tfc.mjs` — TFC wood chests, `tfc:fluid_container` (empty vessel), `tfc:trim` (armour without trim);
- `immersiveengineering.mjs` — `conf_sides`, `basic_split` multiblocks (whole `inner_model`, like an item without
  `SUBMODEL_OFFSET`), core sample `models/coresample` (stone column, front view unrotated: `getTransforms` =
  `NO_TRANSFORMS`), conveyors `models/conveyor` (`models/ieConveyor.mjs`: the item has no own model or picture — same
  `ModelConveyor` with defaults: north, horizontal, belt off, undyed, walls on; ported `getBaseConveyor`,
  `createBakedQuad/Box`, splitter, extractor, vertical and redstone-panel additions, GUI rotation — `TRANSFORMATION_MAP`
  matrix → `display.gui.matrix`), potion bucket `potion_bucket` (empty potion colour), tools (`ie_obj` with
  `callbacks`) — visible OBJ groups from `*Callbacks.shouldRenderGroup`;
- `functionalstorage.mjs` — drawers (block model rotated per `DrawerISTER`), framed (`framedblock` without decoration —
  child models); `computercraft.mjs` — turtle without upgrades; `sophisticatedbackpacks.mjs` — backpack;
  `cuisinedelight.mjs` — skillet (separate model `item/cuisine_skillet_base`);
- `create_submarine.mjs` — barometer-aquarium: block model + sand, stone and kelp (vanilla block models with the
  renderer pose — part field `affine`), pufferfish `PufferfishSmallModel` at rest, water (`water_still`, water tint,
  translucent); fish bobbing at t = 0.

**Empty items.** An item without data is drawn as JEI shows it — without contents: Functional Storage drawers without
items, Cuisine Delight skillet without food, IE core sample without minerals (stone), backpack without upgrades. A filled
TFC pan (`pan/filled`) isn't drawn at all — it exists only in hand while panning, always with contents; hidden on the
site (below). Not ported (stays a texture): IE feedthrough insulator (`feedthrough` — base block + connector models by
wire type).

**Hidden items** (`scripts/mods/visibility/`, field `h` in `items.json` — the reason): present in jar resources but not
visible to players. One rule module per mod from its code: Create Connected — `FeatureToggle.addCondition` conditions
(lambda bytecode, `Mods.X.isLoaded()` → is the mod installed; name from `REGISTRATE.block/item`, loop-concatenated →
template), TFC — `SelfTests.technicalItemsWithNoTab` (ore pan, snow and ice piles, bloom, melt, light, poured glass,
stone anvils). Site and MCP hide them from search; by id they're still found (schematic icons, recipes), `item_get`
gives the reason. A failing or stale rule — warning in the `npm run mods` log, not a stop.

**GeckoLib** models (`scripts/mcp/geoModels.mjs`): `assets/<ns>/geo/*.geo.json` (Bedrock 1.12+,
`minecraft:geometry[0].bones[].cubes[]`) — port of GeckoLib 4.8.3 `BakedModelFactory.Builtin`, `VertexSet`,
`GeoQuad.build` and `RenderUtil`: x mirrored, bone and cube `pivot`/`rotation` (order Z, Y, X), cube or bone
`inflate`, cube `mirror`, per-face UV (`uv`/`uv_size`, negative `uv_size` mirrors, `uv_rotation`) and box UV
(`uv: [u, v]`). Pose — rest from the file, no animations. The model faces south like entities and armour in game (180°
Y): `view=south` — front (file `north` face is the front), `gui` — from above, front and the model's right side.

- `id`: `miner_tools:geo/miner_helmet.geo.json`, `miner_tools:geo/miner_helmet` or `miner_tools:miner_helmet` with
  `kind=geo`; no file — list of GeckoLib models in that namespace.
- `texture`: `ns:textures/….png`, `assets/ns/textures/….png` or `ns:entity/x`. Without it — search by model name in
  `<geo subfolder>/`, `entity/`, `models/armor/`, `armor/`, `item/`, `block/` (preferring a matching UV size).
- Armour (GeckoLib template bones `armorHead`, `armorBody`, `armorLeftArm`…): at rest placed where the player parts are
  (`GeoArmorRenderer.applyBaseTransformations`), over a translucent player silhouette for scale: `silhouette=auto`
  (parts under armour bones with cubes), `all`, `none`. `bones=armorHead` — only these bones.
- Text: bone tree with cubes, total cubes and faces, warnings — UV outside the sheet, faces on fully transparent texture
  areas (invisible in game), texture proportions differ from the sheet, missing texture.
- Verified: Miner Tools helmet (`texture=miner_tools:textures/models/armor/miner_helmet.png`,
  `addon=tools/miner-tools-mod`) and a control model with a marked texture (head box UV — face front, mark top-left,
  right side from the west, like a player skin; negative `uv_size`). No other GeckoLib models in pack jars (2026-10-22:
  GeckoLib is there for the helmet; all 237 jars checked).

Edges are anti-aliased: the model is drawn 4× larger and averaged (alpha by coverage), faces include edges plus half a
pixel, so seams have no gaps; texture pixels are nearest as in game. `item/generated` — flat texture upscaled by an
integer factor, centred.

The same code is the **only icon generator** for addons (`tools/<mod>/icons/*.png` → site, addon release):

```bash
node scripts/mcp/render.mjs tools/ee-extras-mod ee_extras:four_core_termination ee_extras:four_core_cable_spool --out out/icons --size 256
```

First argument — addon folder (or a folder with `assets/`), then ids; file — `<id path, "/" → "_">.png`. Default
`--kind icon` (as in inventory: item model, else block), also `--state`, `--view`, `--aa` (1 — no AA). Foreign `parent`
and textures come from pack jars and Minecraft. Exit code 1 if something didn't render; warnings under the file line.

`resources_check` verifies:

- a block has a blockstate; its properties and values exist on the block; every property combination finds a variant.
  Properties from bytecode: `createBlockStateDefinition` of the class and ancestors (incl. EE and Minecraft classes),
  values from `<clinit>` (`BooleanProperty`, `IntegerProperty`, `DirectionProperty`, `EnumProperty` with
  `getSerializedName`). A property from an instance method or field (`getFluidProperty()` in TFC) — honestly «не
  разобрано», and then the blockstate isn't checked;
- block ↔ class — from registrations in code (`DeferredRegister.register`, Registrate `block/item`, a mod's own
  `register(…)` with a lambda); loop ids — by a single candidate class. A mod's helper with any name whose first
  parameter is a `String` and which registers with that variable (`PcbItems.item("id", 16)` → `ITEMS.register(id, …)`)
  is a registration too (nested helpers up to 4 levels); a helper that concatenates the name (`createBars("andesite")`
  → `name + "_bars"`) gives weak ids, used only when resources confirm them. Item models without a found registration:
  with a name `item.<ns>.<id>` in `en_us` — checked as items; without — one warning (addon) that they were checked
  softly, so a silent pass is never mistaken for full coverage;
- models and `parent` exist (a foreign namespace of a mod not in the pack — warning), textures exist, `#…` variables are
  set, element coordinates within −16…32, angles −45…45 in 22.5 steps, block models have `particle`. Models the code
  loads itself (`ModelResourceLocation.standalone`, `ModelEvent.RegisterAdditional`): a code string that is an existing
  model path, or a concat template with a folder (`"block/pcb_part/" + name`) — every model under that prefix counts as
  used (a bare `block/` / `item/` prefix doesn't). Such a model's errors are errors for an addon and warnings for a pack
  mod (a guess; the source is named); unset `#…` variables are skipped when the model is a `parent` of other models of
  the mod (template). Textures generated by atlases (`paletted_permutations` in any pack's `atlases/*.json`,
  `tfc:item/wood/boat` + `_acacia`) count as existing. Unreferenced models — warning for an addon, info for a mod;
- an item has a model; names `block.<ns>.<id>` / `item.<ns>.<id>` ("/" → ".") and translation keys from code strings
  exist in `en_us` (missing — error) and `ru_ru` (missing — error for an addon: players see ru_ru; warning for a mod
  from pack jars). A key from code is:
  - a string passed as the first argument to `Component.translatable*`, `I18n.get/exists`, `new TranslatableContents`
    — with any prefix (`miner_belt.on`): a direct `ldc` before the call or several `ldc`s in a row (ternary branches
    `on ? "a.on" : "a.off"` converge on one call); for `translatable(key, Object...)` the key is before `anewarray`,
    string args aren't confused with the key. A key not in the mod's translations is looked up in another mod's or
    Minecraft's `en_us` (nowhere — warning for an addon);
  - any string prefixed `block.<ns>.`, `item.<ns>.`, `<ns>.`;
  - a string starting with the first segment of the mod's own keys (`miner_belt.` from its `en_us`), not passed to
    `translatable` directly (field, parameter): present in `en_us` — counted, absent — info (may not be a key).

  Keys built by code (`key + ".tooltip"`, `"ns.cable." + x`) — only counted. The «проверено» line lists all checked keys
  (incl. names) and how many came from code;

- `PartialModel.of(…)` points to an existing model; blocks have a loot table (except fluids).

For an addon it uses `src/main/resources` and `build/classes/java/main` (without compiled classes — resources only); an
older build of the same addon among pack jars doesn't substitute files. Verified on EE Extras (no errors; on a copy with a
removed blockstate variant, translation key and texture — all found), EE 1.1.2 and TFC 4.2.9 (~15 s). Miner Tools
1.0.0: 16 keys (15 from code, all via `translatable`, half via ternaries), no errors; without `miner_belt.gui.any.off`
in `ru_ru` — an error with the code location (`BeltScreen.updateLabels`).

`model_render` and `texture_get` take addon resources from `tools/` of the main checkout. Editing an addon in a git
worktree — pass `addon=<path to the mod folder>` (or a name in `tools/`): its resources become the first layer instead
of the same-named `tools/` folder; the layer is labelled with that path in the answer.

### World map

Projection — the same `packages/core/src/projection.ts` as the site. Climate reimplemented from TFC Real World 4.1.4 and TFC
4.2.9 bytecode (including how Java reads greyscale maps). Scale, profile and spawn — from the server config.

| Tool                                                                 | Does                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `map_point(x, z, lat, lon, text, y)`                                 | block ↔ lat/lon (also accepts an F3 line), nearest cities, land/sea, average TFC climate, altitude correction, distance from spawn                                                                                                              |
| `map_rocks(x, z, lat, lon, text)`                                    | possible rocks at each depth with shares, ore veins in them                                                                                                                                                                                     |
| `map_find(query*)`                                                   | city, country or region → lat/lon and block; for a country — its cities                                                                                                                                                                         |
| `map_regions(x1, z1, x2, z2, x, z, radius, text, dim, kinds, world)` | block rectangle → `r.X.Z.mca` files (`region`, `entities`, `poi`) in the dimension folder (`DIM-1` — nether, `DIM1` — end, `dimensions/<ns>/…`) and PowerShell commands: list, copy, delete (delete commented out); an `ls` line for the server |

The world seed picks the exact rock, so `map_rocks` gives options, not an answer. The mod data has no country borders:
a region is named by the nearest city. Climate and rocks not compared with the game.

### Electric circuits: Create: Electroenergetics (`tools/ee.mjs`, dev #355)

| Tool                                                                      | Does                                                                                                                                                                                        |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ee_circuit(circuit*, n, seconds, measure_from, probes, ground, samples)` | run an EE circuit outside the game on the mod's own classes: per-probe end/min/max/amplitude/mean/RMS/frequency over the measure window, L+C energy (growth without sources, decay), series |

How it is faithful: elements are the mod's `ElectricalProperties`, `InductorProperties`, `CapacitorProperties`,
`DiodeProperties`; solvers — its `SparseMatrix` + `CholeskySolver` (`LUSolver` when an ideal source `E` is present). Matrix
assembly repeats `Network.formMatrix`, the micro-step order — `SimulationTicker.tick` (`tick()` of every micro-ticker →
matrix → solve → `afterTick()`), a fresh voltage array per tick; an ungrounded network gets 1000 S on one node like
`CircuitBuilder.dfsAndGround` (in game the block picks the node). Not repeated: topology optimisation (series resistors,
star→delta — rounding only), transformers (`CoupledProperties`) and other device classes (alternators, accumulators).

Circuit syntax — one element per line or «;»: `[name:] TYPE a b value [key=val]`. `R` ohm; `L` henry (`i0`, `r` — series
resistance via an internal node; the EE inductor block is `L … r=0.1`, as `InductorDevice.preTick`); `C` farad (`v0`,
`r=0.1` for the block); `D anode cathode`; `V` EMF a−b, Thevenin (`r`, default 1 Ω); `E` ideal voltage source; `I` amps
from a through the source into b. Sources: `sin=<Hz> phase=<deg> offset=…`, `hold=tick` keeps the value for the whole
tick as blocks set it in `preTick` (default `micro` — per micro-step). SI suffixes `p n u m k M meg`. Node `gnd` is
grounded unless `ground=` names others. `n` defaults to 8 — the pack's `simulation.microTicks`.

Classpath: the EE jar from the snapshot cache + the newest stand's NeoForge libraries
(`~/.cache/tfc-plans/stand/neoforge-*/libraries`: fastutil, and for the diode — the Minecraft server jar with everything
`net.minecraft.util.Mth` pulls in). Without the stand — fastutil from the Gradle cache, no diode. A 3200-step LC run takes
~20 ms plus ~0.7 s JVM start and compilation.

### Reference guides

| Tool                                                        | Does                                                                 |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| `guides_list(section, query)`                               | guides: id, title, section, verified flag, editors                   |
| `guide_search(query*, section)`                             | search guide text                                                    |
| `guide_get(id*, offset, limit, file)`                       | guide in `npm run guides` format and its `revision`                  |
| `guide_put(id*, markdown/file, baseRevision*, allowShrink)` | **write to the shared DB**: signed `Claude`, version goes to history |

`guide_put` refuses if the article changed after `guide_get` (Firestore precondition on `updateTime`); for a new article
`baseRevision` is `"new"`. A long guide comes in pages that are never clipped (header «ЧАСТЬ гайда»); to edit one, use
`guide_get file=<abs path>` → edit the file → `guide_put file=<path>`. `guide_put` also refuses text with the clipped-output
marker «… обрезано:» and text more than 30% (and 2000+ chars) shorter than the stored one unless `allowShrink=true`
(dev task #278: a page saved from a clipped answer lost 30k chars).

### Pack addons

| Tool                                                                                                                                               | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `addons_list(root)`                                                                                                                                | addon cards `tools/*/addon.json`: version, folder, side, blocks; flags source/jar/site version mismatch, missing page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `addon_devserver(addon*, commands, env, timeout)`                                                                                                  | run the addon test server (gradlew runServer + RCON), return replies and error lines; a failed build returns at once with the cause; a crash = process exit or an explicit failure line, not any `Exception` in the log; mods follow the `cp` lines of `test-server.sh` under `env` (`IE=1`, `DESTROY=1`…); other conditional steps (datapacks, `MICROTICKS`) are reported, not run; cross-platform, no python — replaces the manual `test-server.sh` run                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `pack_devserver(commands, mods, overlay, exclude, include, keep, memory, timeout, failFast, failOn)`                                               | whole pack on a production NeoForge dedicated server (`scripts/pack-stand.mjs`, `npm run stand`): snapshot mods minus client-only, config, full KubeJS; RCON commands; KubeJS script counts/errors, deduped `latest.log` errors, crash report. 3–6 min                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `pack_client(world, mods, exclude, overlay, shots, interval, settle, timeout, ready, memory, ram, noPack, images, gameShots, scene, direct, note)` | full pack **client** on the remote Linux stand `test1a`: title screen or, with `world=new                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | flat`/ a save folder, a singleplayer world; PNGs as images, KubeJS counts, deduped`latest.log`errors, crash report;`gameShots`— prefixes of in-game PNGs from`game/screenshots`brought back in`screenshots/`; `scene=<name>`— devtest scene on the shared scaffold (docs/state/infra.md «Scene scaffold»): own TFC world, run ends on`SCENE END`, `SCENE`lines in the summary. Goes through the stand queue (=`stand_submit kind=client`+`stand_wait`), logs in `~/.cache/tfc-plans/stand-queue/<id>`. `direct=true` — old path over SSH with the working-tree stand code and the Mac pack cache (`scripts/client-stand-remote.mjs`, logs in `~/.cache/tfc-plans/client-stand/results/<id>`) — for editing the stand itself. 4–8 min + queue; the stand is prepared once (`npm run client-stand -- prepare`) |
| `stand_submit(kind, note, wait, until, …)`                                                                                                         | queue a stand run on `test1a` (dev #310, `scripts/stand-queue-remote.mjs`, worker `scripts/stand-queue.mjs` — docs/state/infra.md «Stand queue»): `kind=server` — the `pack_devserver` stand on test1a (params `commands, mods, overlay, exclude, include, levelType, untilLog, untilFile, untilTimeout, failFast, failOn, memory, timeout`; acceptance scenario — docs/state/infra.md «Stand scenario with acceptance»), `kind=client` — the `pack_client` stand (its params). Returns the job id and queue place at once; `wait=N` waits here up to N s. The host takes the current snapshot itself; own jars/overlay/world are uploaded; `after=<id>` — run only after that job passed (else cancelled), `saveWorld` — keep the world as a job artifact, `worldJob=<id>` — start on the world that job saved (hand-made chains; for addons — `addon_stand chain=`)                                                          |
| `addon_stand(addon, scene, chain, job, task, build, libs, env, overlay, exclude, timeout, wait, note)`                                             | addon devtest scene acceptance on the full-pack client stand (dev #311, `scripts/addon-stand.mjs`, docs/state/infra.md «Addon scene acceptance»): one Gradle call `jar devtestJar`, jar check (compiled classes vs jar, split packages, modIds), freeze with SHA256 in `~/.cache/tfc-plans/addon-stand/<id>`, client job with both jars and `scene`; `job=<id>` waits and judges strictly (SCENE END PASS, frozen jars loaded, unexpected/expected fail lines, every shot a non-uniform PNG), writes `verdict.json` + `evidence/`, `task=` logs the verdict; `chain=<name>` (dev #356, `stand.json` `chains`): same build/check/freeze, every step a queue job after the previous one passed (server with `save` → new server process on that world → client login or scene), one SHA256 checked on every step, full RCON transcript `rcon.txt` per server step, one `verdict.json` + `evidence/<step>/` with the saved worlds |
| `stand_wait(id, timeout, since, until, images)`                                                                                                    | long-poll on the host until the job ends (or a progress line matches `until`, or `timeout`, 600 s, max 3600): state, queue place, new progress lines (stand stages, not the game log), and when done the summary + PNGs; logs copied to `~/.cache/tfc-plans/stand-queue/<id>`. **One call per wait — don't poll.** In the background from a shell: `node scripts/mcp-call.mjs tfc-pack stand_wait '{"id":"…"}' --timeout 1800`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `stand_log(id, source, grep, tail)`                                                                                                                | targeted read on the host: source=wrapper (default), client (console), latest (Minecraft); active job or saved terminal result, last 2 MiB, tail ≤400 lines, grep ≤300 characters; missing logs are explicit, paths confined to stand directories                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `stand_jobs(cancel)`                                                                                                                               | what runs now (an agent job or the background print check) and the last 20 jobs; `cancel=<id>` drops a queued job or stops a running one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `stand_runtime(update, wait)`                                                                                                                      | queue checkout on test1a: status (HEAD, origin/main, branch, ahead/behind, dirty, `index.lock`, loaded worker SHA); `update=true` — one safe update command (dev #429): refuses an active job/print check or local changes/`index.lock`, stops the idle worker, holds the queue flock, fast-forwards or archives a diverged HEAD as `archive/stand-before-update-*`, `npm ci` when `package-lock.json` changed, verifies the checkout and waits for the new `worker.head` (`wait=false` returns at once)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `addon_check(id*, root)`                                                                                                                           | release check: card vs `gradle.properties`/`build.sh` and jar (modId, version, items, sha256), version record in `addonVersions` (changelog, status, jar uploaded and matching), block ids, recipes, `icons/`, site page `addon-<mod>` (section, `::addon-block` widgets, version mentioned, jar items not described), deployed version                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `addon_versions(id*, full, root)`                                                                                                                  | versions of an addon (Firestore `addonVersions`): date, status, checked, jar on the pack server, changelog missing; `full` — with changelogs. One read per version                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `addon_version_get(id*, version*)`                                                                                                                 | one version: changelog, checkedNote, revision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `addon_version_put(id*, version*, baseRevision*, changelog, status, checked, checkedNote, date, jar)`                                              | create (`"new"`) or edit a version (signed Claude, revision kept); `jar` — local path, records file/sha256/size (the file itself goes up with `npm run tfc -- admin addon upload`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

`root` — repo root to read cards from (a git worktree with the new release); default — main checkout. The page itself
is a guide: `guide_get addon-<mod>` → `guide_put`. Reads: one Firestore document per addon plus `/addons/index.json`
from the site. Release steps — skill `addon-release`.

### Site content: tasks, plan docs, datapacks, schematics

Each answer states how many Firestore reads it cost. Lists are read with a field mask and cached for minutes; a full
document is a separate request. uids, cookies and tokens never appear in answers. Tasks, plan docs and datapacks are
written (author and `updatedBy` — `TFC_AGENT_NICK`, default `Claude`); site scripts are read-only. Schematics — see
«Create schematics» below.

| Tool                                                                                                              | Does                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tasks_list(query, status, assignee, group)` / `task_get(id*, doc_chars)`                                         | tasks and groups; a task with checklist, attachments (no content), docs, site link and `revision`                                                                                                                                               |
| `groups_list(query)`                                                                                              | task groups: id, name, icon, order — find a group by name («фиксы»)                                                                                                                                                                             |
| `users_list(query)`                                                                                               | site members (the nick directory written on every visit): nick, first and last seen — who a task can be assigned to                                                                                                                             |
| `task_create(title*, description, group, priority, status, checklist, icon, assignee, place)`                     | **write**: a task as from «Новая задача» (rating 1000, `completedAt` when `done`); `group` — id or name; `checklist` — strings, `{ text, done }` or resources `{ itemId, qty, got }` (item checked against the library)                         |
| `task_update(id*, baseRevision*, …task_create fields, checklist_add)`                                             | **write**: only passed fields change; `checklist` replaces the checklist (existing item ids kept), `checklist_add` appends; a status change sets/clears `completedAt`; `"-"` clears group, icon, assignee                                       |
| `artifacts_list(query, task)` / `artifact_get(id*, offset, limit)`                                                | plan docs (`artifacts`): list by title and task (`"-"` — unattached); doc by lines and its `revision`                                                                                                                                           |
| `artifact_put(id, baseRevision, title, content, task)`                                                            | **write**: without `id` — new doc («План: <task>» if no title), with `id` — edit passed fields; `content` — whole text                                                                                                                          |
| `datapacks_list(query, install)` / `datapack_get(id*, path)`                                                      | datapacks; zip file as the site builds it                                                                                                                                                                                                       |
| `datapack_put(id, baseRevision, name, namespace, description, install, entries, upsert, remove, rename, dry_run)` | **write**: without `id` — new datapack (`name` required, namespace default `tfc_plans`); with `id` — passed fields only. Files: `entries` replaces all, `upsert` adds/replaces by path, `remove` deletes paths, `rename` `{from,to}`. See below |
| `kubejs_site_list(query, install)` / `kubejs_site_get(id*)`                                                       | KubeJS scripts added on the site (not pack scripts)                                                                                                                                                                                             |

`task_update`, `artifact_put` and `datapack_put` with `id` refuse if the task/doc changed after `task_get`/`artifact_get`:
`baseRevision` is their `revision` (Firestore `updateTime`; checked before writing and as the write's precondition). The
site also changes task revisions — e.g. the «Что важнее?» comparison edits the rating; on refusal re-read and retry.
There's no delete: remove temporary records from tests with a one-off script via `scripts/firestore-rest.mjs`. Repo
plans (`docs/plans/*.md`) have no tool — they're plain files, read them directly.

### Create schematics (`tools/schematics.mjs`, render — `schematic-render.mjs`)

List and sources go through the pack server (`GET /site/schematics`, `GET /site/files/:id`; 0 Firestore reads for MCP,
the server's list lags up to 5 min). Sources are cached at `~/.cache/tfc-plans/schematics/<fileId>` (a file id never
changes content); block colours for renders — `colors.json` there. Parsing and the downloaded file are the site's
`@tfc/core/nbt` + `@tfc/core/schematicFile` (`applyEdits`). Site links — `/schematics?id=<id>` (opens the card).

| Tool                                                                                                                              | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schematics_list(query, blocks, print)`                                                                                           | id, name, file, size, description, link, background print-check status (`печать: <группа> …`, date, snapshot; queued — position, previous result); words not in metadata are searched in block ids/Russian names of each source (`blocks=false` — off); `print=ok\|not_in_pack\|broken\|unclear\|queued` — filter by check result                                                                                                                                                                                                            |
| `schematic_get(id*, section, block, y, pos, box, edited, save, fresh)`                                                            | summary (revision, size, shape, block counts with replacements, block «Проверка печати пушкой»); `palette`; `blocks` (positions, `block=` words, `box=`); `y=` — layer as text with legend; `pos=` — state + block-entity SNBT; `nbt` — root tags, entities; `print` — the whole print check (long examples, exact spend vs schematic, addons, previous result, current env and queue); `edited` — after replacements/shape; `save=` — write the .nbt (edited by default); `fresh` — record from Firestore (1 read) for the current revision |
| `schematic_render(id \| file, view, y, edited, shape, size)`                                                                      | PNG: `iso` / `top` / `layer`; block = cube coloured by its model (copycats — by material), no partial shapes; `file` — local .nbt before upload                                                                                                                                                                                                                                                                                                                                                                                              |
| `schematic_print_recheck(id \| all)`                                                                                              | **write** (admin key): put schematics (id or a list of ids/names) or `all=true` back into the background print-check queue, `POST /print-checks/recheck`; answers with queue positions. A schematic already on the stand loses the request when its batch finishes — repeat after                                                                                                                                                                                                                                                            |
| `schematic_put(id, baseRevision, file, name, description, author, replace, replaceSet, shape, blocks, asSource, preview, dryRun)` | **write**: no `id` — upload `file` (duplicate check by content hash, then pack server `POST /site/schematics`, author default `TFC_AGENT_NICK`, iso preview); with `id` + `baseRevision` — fields via Firestore PATCH with `updateTime` precondition, new source (`file` or `blocks` cell edits) via the pack server with the revision. `dryRun` — check only                                                                                                                                                                                |

#### Print check on the stand (`schematic_print_check`, `tools/printcheck.mjs`, dev #303)

`schematic_print_check(ids*, mode, restart, reset, resetAt, edited, mods, exclude, prefill, prefillHeight, replaceMode,
delay, stall, timeout, memory, port, json, save)` prints library schematics with the Create schematicannon on the
whole-pack stand (`pack_devserver`) and sorts every problem by cause. The worst group is the schematic's status (the
statuses of dev #305):

| Group | `status`      | Codes                                                                                                                                                                                                                                                                                             |
| ----- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `ok`          | — world matches, spend = requirements, restart places nothing                                                                                                                                                                                                                                     |
| 2     | `not_in_pack` | `not_in_pack` — palette block missing from the pack registry (the editor shows it, #19)                                                                                                                                                                                                           |
| 3     | `broken`      | `not_loaded` (printer could not load the file, #304), `no_item` (ItemRequirement invalid), `wrong_state` (same block, other properties), `lost_data` (block-entity keys of the schematic missing or different in the world), `restart_replaces` (a restart over the finished build places/spends) |
| 4     | `unclear`     | `missing`, `other_block`, `stuck` (no new block for `stall` s), `overspend`, `not_finished`, `stand_error`                                                                                                                                                                                        |

Each problem: `{ group, code, text (Russian), block, from?, cells, example }` — example is a cell
(`schematic state | world state @ x,y,z`, NBT for `lost_data`) or a log excerpt (`not_loaded`, `stand_error`). Missing
cells of a `no_item` block are counted only once, as `no_item`. `json=true` appends the machine-readable result,
`save=<path>` writes it: `{ version, checkedAt, snapshot, params, stand, schematics: [{ id, name, revision, status,
group, sites: [{ mode, status, group, required, invalid, placed, toPlace, spent, restart, problems }] }] }`.

- Files: the schematic as the site downloads it (`edited=false` — the source) goes to the overlay's
  `schematics/uploaded/Test/s<N>.nbt`; the KubeJS harness `scripts/mcp/print-check.kubejs.js` gets
  `var CT_CFG = {…}` (sites, palette counts) prepended and goes to `kubejs/server_scripts/zz_print_check.js`. Sites
  stand in a row along X (z = 200), cannon 6 blocks off the anchor's corner; `mode=creative` — creative crate under
  the cannon, `survival` — 5 barrels refilled every second from an exact bank (required × 1.1, × 2.2 with restart,
  - 16; TFC stacks are 16–32) plus gunpowder; `prefill=<block>` fills the bottom `prefillHeight` (4) layers of the box
    first (e.g. ore the cannon must replace); `mods` — built addon jars (`tools/<addon>/build/libs/*.jar`).
- Comparison walks the printer's own cells (`SchematicPrinter.handleCurrentTarget`), so block-entity data is compared
  for every block entity, not only Create's mergeable ones.
- Completion: `runStand`'s `waitFor` polls `logs/kubejs/server.log` every 5 s for «[CT] ВСЁ»/«ОШИБКА»; no «[CT] старт»
  within 60 s after `ct start` — the harness did not load, stop. Default `delay` 1 tick (Create's config 10).
- One run at a time: `runStand` (also `pack_devserver`, `npm run stand`) takes `~/.cache/tfc-plans/stand/stand.lock`
  and refuses while another live process holds it — `run/` and the ports are shared. A mod-loading race («An uncaught
  parallel processing error»; Create 6.0.10 `ExceptionInInitializerError` in `RegisterEvent` — `PackageStyles` empty,
  seen on a chain restart step, dev #356) gets one automatic retry. A second stand needs its own
  `TFC_STAND_DIR` and `port`. The Mac has 8 GB: one stand at a time there.
- Background check of every library schematic (dev #305) — `scripts/print-worker.mjs` on test1a calls `printCheck`;
  queue, results and API — [state/infra.md](state/infra.md) «Background print check». Group texts and hints for the
  site live in `@tfc/core/printCheck`.
- Elsewhere by hand: `printCheckPrepare(opts, overlayDir)` writes the overlay and
  returns `prep`; run `npm run stand -- --overlay <dir> --cmd "ct start" --until '\[CT\] (ВСЁ|ОШИБКА)' --until-timeout
2400` there (see [state/infra.md](state/infra.md) «Remote whole-pack stand»), copy back `logs/latest.log` and
  `logs/kubejs/server.log`, then `printCheckReport(prep, { booted, run, text })` gives `{ text, result }`.
- Slow: ~2 min boot + print (oil_facory, 33×26×60: minutes). From a shell:
  `node scripts/mcp-call.mjs tfc-pack schematic_print_check '{"ids":[…]}' --timeout 3600`.
- Harness quirks (Rhino): `var` in loops, classes via `Java.loadClass`, stacks via `AllItems.X.asStack()` /
  `Item.of`, ids via `BuiltInRegistries`.

Preview is written only when the source changes or with `preview=true`: the site's own 3D preview is better, so a
metadata edit keeps it. Block edits: `{ pos, to?, block }`, `block` — `ns:id[prop=v]`, `minecraft:air` (explicit air,
clears space on paste) or `#remove`; replaced cells lose block-entity data; multi-palette schematics are refused.

#### Background print-check status in MCP (dev #306)

`schematics_list`, `schematic_get` and `schematic_print_recheck` read the background check (dev #305) from the pack
server: `GET /print-checks` (any key, cached 1 min in the MCP process; the pack server reads Firestore only through its
5-minute schematic list — 0 extra reads). Per schematic: group `0` (в очереди N-я / проверяется; previous result
shown), `1`–`4` as in the table above, checked revision (with the current one if it differs), snapshot + addons, match
counts, restart, causes of groups 2–4 by block (`[code] block «name» — text; клеток N`, hint once per code, example
cell or log tail — 300 chars in the summary, 3000 in `section=print`, ≤ 10 causes per group in the summary). A schematic
edited after the server last saw it counts as queued, as on the site (`printView`). The pack server down → one line
with the reason, the rest of the answer still works. Recheck needs the admin key (`tfc login` with the host key); the
worker on test1a drains the queue every 10 min.

### Dev tracker (`tfc-plans-dev`)

Development tasks and the agents' work log live on the pack server (SQLite, `/dev/…`), not in Firestore — zero reads.
Site page — «Разработка» (`/dev`). Connection — the `tfc` key (`TFC_PACK_URL`/`TFC_PACK_TOKEN`, `.env.local` or `tfc
login`); writes signed with `TFC_AGENT_NICK`. Plan — [plans/dev-tracker.md](plans/dev-tracker.md).

| Tool                                                                                        | What it does                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dev_list(query, status, kind, area, assignee, all, limit, offset)`                         | open tasks by default (backlog/todo/doing/review), in-progress and important first; `#id`, status, branch, notes                                                                |
| `dev_get(id*, notes)`                                                                       | task: description, checklist, plan docs, all reports, last 5 log entries as `note:<id>` (long ones clipped; `notes` — how many), `rev`, attachments                             |
| `dev_create(title*, body, kind, area, status, priority, assignee, branch, checklist, note)` | **write**: new task                                                                                                                                                             |
| `dev_update(id*, baseRev, …fields, note, report)`                                           | **write**: passed fields only, not checklist items; `baseRev` required with `title`/`body`; 409 if changed since `dev_get`; a status change logs itself                         |
| `dev_start(id*, branch, reopen, takeover, note)`                                            | **write**: status `doing`, assignee = you, branch; no `baseRev`; refuses another agent's task and a closed one                                                                  |
| `dev_check(id*, done, undone, add, remove, edit, move, note)`                               | **write**: checklist items by stable number, all or nothing; no `baseRev`, task `rev` unchanged; unknown arguments are errors                                                   |
| `dev_finish(id*, report*, status, takeover)`                                                | **write**: close with a report; no `baseRev`; lists items still open                                                                                                            |
| `dev_note(id*, text*, report, item)`                                                        | **write**: append a log entry (no rev)                                                                                                                                          |
| `dev_log(id*, before, limit, kind, query)`                                                  | log page, whole texts, `note:<id>`; older page — `before=<id>` from the footer; `kind` — `note,status,report`, `query` — words in the text                                      |
| `dev_find(query*, kinds, limit)`                                                            | search tasks (with checklist), log (without status changes) and docs at once: all words, case and ё ignored; each hit — link (`#175`, `note:881`, `doc:12#Section`) and excerpt |
| `dev_doc_list(task, query)`                                                                 | plan docs: of a task (`-` — without one), words in title or text                                                                                                                |
| `dev_doc_get(id*, heading, offset, limit)`                                                  | plan doc: outline with line numbers (from 1), `rev`, lines (offset from 0); `heading` — one section with subsections, offset/limit count inside it                              |
| `dev_doc_edit(id*, old*, new*)`                                                             | **write**: replace one fragment, no rev; not found or several occurrences — error saying where                                                                                  |
| `dev_doc_append(id*, text*, heading)`                                                       | **write**: add to the end of the doc or section (before the next heading of the same or higher level), no rev                                                                   |
| `dev_doc_put(id, baseRev, title, content, task, item)`                                      | **write**: whole doc, without `id` — new; with `id` — `baseRev` required                                                                                                        |
| `dev_file_get(task*, id*)` / `dev_file_put(task*, path*, name, each, zip)`                  | attachment to a local cache (SHA256 checked, zip unpacked, images inline) / **write**: attach a file, folder (one zip) or list — stand evidence, screenshots, logs; up to 50 MB |
| `dev_open(ref*)` / `dev_link(from*, to*, kind)` / `dev_unlink(from*, to*, kind)`            | open by ref with incoming and outgoing links / **write**: explicit `related` or `blocks` link                                                                                   |

Sections are addressed by heading text (case ignored); several equal headings — an error with the list. The new tools
and `dev_doc_get` refuse unknown fields with a hint, on the server too. Server code — `server/pack-server/lib/dev-log.mjs`,
tools — `scripts/mcp-dev/devlog.mjs`.

Refs in task descriptions, checklist items, log entries and docs: `#175`, `#175.3`, `doc:12`, `doc:12#Раздел`,
`note:881` (not inside code, URLs or markdown links). The server indexes them on write into the `links` table
(`server/pack-server/lib/dev-refs.mjs` — the only parser, the site imports it too; `dev-links.mjs` — table and routes).
A ref to something missing never fails a write and shows as broken. `item` links a log entry or doc to a checklist item;
`dev_link` also relates a doc to more tasks (`docs.task_id` stays the main one). `dev_get` shows a short links block.

Kinds `feature|fix|refactor|docs|infra|idea`, areas `site|mcp|addon|server|pack|app|agents`, statuses
`backlog|todo|doing|review|done|dropped`. Old tasks from groups «Разработка»/«Фиксы» — `node scripts/dev-migrate.mjs`
(dry run; `--import`, then `--delete` after the host's yes).

## Limits

- Answers are capped at 20 000 chars: longer ones are cut with «сузьте запрос».
- Firestore free tier — 50k reads/day for everyone. Configs cached 5 min, guides 1, pack updates 10, site content lists 3. Don't call site-content tools in a loop.
- First recipe request — 1–3 s (catalogue load), then tens of ms.
- `resources_check` of a big mod (TFC) ~15 s, an addon < 1 s; `model_render` — fractions of a second.

## Code layout

```
scripts/mcp/
  server.mjs        MCP protocol over stdio; answers to stdout, log to stderr
  tools.mjs         base tools (items, recipes, tags, reference, guides, jars), the combined list and INSTRUCTIONS
  fmt.mjs           shared: page (paging), clip, named/nameOf (id with name), words/norm, schemas str/num/paging
  data.mjs          public/ data: merging mods and KubeJS as on the site; cache by file mtime
  jars.mjs          jar listing and reading without unzipping (nested, Minecraft + NeoForge), javap
  bytecode.mjs      .class parsing: annotations, line numbers, locals, exception handlers, instruction refs, signatures
  code-index.mjs    class index, mixin targets, neoforge.mods.toml (own mini-TOML), Maven/FML versions
  (candidates)      jars.mjs `candidate:` ids, code-index.mjs `candidateIndex`, tools/candidates.mjs `candidate_get`
  firestore.mjs     Firestore REST: api, listAll, cached; configs, config edits, guides
  site-datapacks.mjs  site datapacks as a recipe layer (recipes(site) in data.mjs)
  datapack-write.mjs  datapack_put and scripts' --upload: entries, checks, pinned-version notice, write with revision
  resources.mjs     client resource layers (resource packs, KubeJS, addons, jars, Minecraft), model with parent
  render.mjs        model rasteriser to PNG (model_render, texture_get) and CLI icon generator
  entityModels.mjs  entity model tools (ModelPart, pose); geoModels.mjs — GeckoLib models (.geo.json)
  models/           drawn-by-code registry, one module per mod (index.mjs — GROUPS; minecraft, neoforge, tfc,
                      immersiveengineering + ieConveyor, functionalstorage, computercraft, sophisticatedbackpacks,
                      cuisinedelight, create_submarine)
  tools/<section>.mjs  section tools: code (classes, mixins, decompile, deps), disasm (bytecode), logs, config (config_get,
                      config_propose, config_changes), pack, kubejs, books (+books-index), blocks (+blocks-data), blockstates, site
                      (tasks, groups, plan docs and datapacks with writes; site scripts), schematics (+schematic-render — library
                      schematics: read, render, upload/edit), printcheck (schematic_print_check, harness ../print-check.kubejs.js), map (+map-climate,
                      map-png — PNG read/write), resources (model_render, texture_get, resources_check), addons
                      (addons_list, addon_check, addon_versions, addon_version_get/put), candidates (candidate_get),
                      reports (reports_list, report_get — players' logs/crashes from the site, analysed by logs.mjs),
                      ee (ee_circuit; the solver itself — ../ee/EeCircuit.java, run as `java <file>.java`)
```

Data merging repeats the site (`src/shared/pack-data` — `items.ts`, `recipes.ts`, `tags.ts`; `src/lib/reference.ts`,
`meals.ts`) — those modules pull React and fetch. Import-free modules (`shared/pack-data/recipeFilter.ts`,
`shared/pack-data/recipeRefs.ts`, `lib/projection.ts`) are imported directly.
Changed merging on the site — change `data.mjs` too.

### Adding a tool

1. New section — file `scripts/mcp/tools/<section>.mjs` with `export const TOOLS = [{ name, description, inputSchema,
handler }]` and an import line in `tools.mjs` (the `TOOLS` list at the end). A tool in an existing section — into its
   file.
2. `handler(args)` returns text (may be `async`) or `{ text, images: [PNG Buffer] }` — images go out as MCP `image`
   content. Lists — via `page(list, args, fmt)`, item ids — via `named(id)`. Input error — `throw new Error('…')`: the
   server returns it as `isError`.
3. Tool and parameter descriptions in English (short: what it returns and where the data comes from); answer
   text in Russian. Keep Russian UI labels and values the tool matches («дальше», «ставить») verbatim.
4. Verify with a scratchpad node script that starts `server.mjs`, sends `initialize`, `tools/list` and calls, and
   compares answers with direct reads of files, jars or Firestore. Then `npx oxlint scripts/mcp` and
   `npx prettier --write` on your files.
5. Firestore writes from MCP: only `guide_put`, `task_update`, `artifact_put` (with revision check), `task_create` and
   `config_propose` / `config_changes cancel=…` (own collection `configChanges`, host applies files). A new write needs
   the same protection against overwriting others.
6. List the new tool in this file (with parameters); if it changes the agent's usual path (like `log_analyze` for
   crashes) — also in `INSTRUCTIONS` in `tools.mjs` and «Agent's usual path» above.

## What's next

- Wishlist of new tools (EE devices, block capabilities, Ponder, recipe conflicts, addon server runs; priority ① done) —
  [plans/mcp-next.md](plans/mcp-next.md).
- Moving to the pack server (HTTP instead of stdio) so MCP works from any device without jars and `public/` — stage 4 of
  [plans/pack-cli.md](plans/pack-cli.md). Tools don't depend on transport; paths are already env-configurable.
- World generation (what spawns where) isn't indexed: in TFC it depends on climate and rocks; without running the mod
  the answer would be inaccurate.

### Writing site datapacks (`datapack_put`, dev #153)

Replaces ad-hoc REST scripts. An entry is `{ path*, content, kind, note, sourceRecipe }`; `content` is text or a JSON
object (saved pretty-printed); an upserted entry keeps its id and fields. `kind` is inferred when omitted: not a recipe
→ `file`, a `neoforge:false` stub → `remove`, a recipe id already in the pack → `replace`, otherwise `add`;
`replace`/`remove` get `sourceRecipe` = their id, and `sourceHash` is computed from the current catalogue (as the site
editor's «взять рецепт»). Logic — `scripts/mcp/datapack-write.mjs`, also used by `scripts/*-datapack.mjs --upload`.

Refused (nothing written): bad JSON, path not `data/<ns>/…` or `recipes/`, duplicate paths (shared
`datapackIssues` in `packages/core/src/datapackFiles.ts`, same as the site's export check), bad namespace, name > 80, > 300
entries, document > 1 MB. Warnings repeat the site editor's `staleIssues`/`kubejsIssues` on MCP data: unknown items,
missing tags or tags of the wrong kind, source recipe gone or changed, a recipe KubeJS removes, `replace`/`remove`
of a recipe that does not exist, `add` over an existing id, a name shared with another datapack (checked only when
the name changes). A datapack pinned in the pack (`kubejs.json.datapacks`) gets the site's «В сборке» notice: the
card edit does not change the confirmed ZIP; the host runs `tfc datapacks unconfirm <id>` to retest. `dry_run` shows
the result and warnings without writing. Cost: 1 read for the current document (+ the datapack list on a new name).
Deleting a datapack is not exposed — do it on the site.

### Live datapack inventory and archive reads (dev #154)

| Tool                                                 | Source and contract                                                                                                                                                                                                               |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `datapacks_inventory(query, refresh, limit, offset)` | Live snapshot + source cards from the pack server: site/world/pack levels, ids, filenames, hashes and named pull commands. `refresh=true` bypasses the source-card cache (Firestore reads on server); snapshot is always current. |
| `datapack_pack_get(id*, path, limit, offset)`        | Exact ZIP in the live snapshot, by id/name/filename; no path lists files, path reads a text file by lines. SHA256 is checked. Pinned packs and ZIPs without a site card are supported; editable drafts remain `datapack_get`.     |

Read-only; a player key suffices (`tfc login`, or `TFC_PACK_URL`/`TFC_PACK_TOKEN`). No writes, promotion or host
confirmation. Source-card revisions in the server cache and old confirmed revisions are not a substitute for
`datapack_get`'s current `revision` when editing. Missing/unreachable server or a revision/snapshot race is reported,
not silently replaced with published static data. Restart MCP after updating its code to load these tools.

Authoring route and exact destinations: [agents-datapacks.md](agents-datapacks.md). Explicit CLI datapack pulls
refresh source cards after MCP writes; ordinary full pulls retain the normal five-minute cache.

### Datapack deployment levels (dev #125)

`datapacks_list` / `datapack_get` combine live source cards with confirmed deployment metadata from the published
snapshot (`kubejs.json.datapacks`): pack path, pinned content hash, confirmer and later card edits. ZIP sources
without a site card are included when published. Recipe tools keep a confirmed card out of the live-site layer;
its pinned ZIP is parsed by the KubeJS builder, so new unconfirmed recipe ids do not leak into the active catalogue.
Deployment metadata is static and costs no extra Firestore reads; it can lag a queued server build/publication.
For the live server/local inventory and filename → pack mapping use `tfc datapacks list` / `files`. Promotion is a
host operation after game verification (`confirm`, `unconfirm`), not an MCP write to the site's `install` flag.
See [datapacks-pack.md](plans/datapacks-pack.md).

### Stand regression smoke and step retry (dev #393/#418/#419)

`npm run stand:smoke` runs without Minecraft, SSH or credentials and is mandatory in CI. It starts the real MCP
stdio server (initialize, list, item_get on temporary data), checks queue exports, scene+world validation, positive
and negative verdicts, the exact OptiCore/Sodium compatibility profile, immutable step retry, own-JAR exclusion,
queue-side terminal-state checks and duplicate delivery, and runtime divergence/fetch failure on temporary git repos.

`addon_stand job=<any chain job> retry=<step name>` (CLI: `npm run addon-stand -- retry <job> --step <name>`) retries
one terminal failed/cancelled step. It refuses running/unknown jobs, successful steps, missing saved parameters, changed
frozen JARs/overlay or unavailable input worlds. All chain jobs must be terminal. The same saved arguments and original
`worldJob` are used; no build or new world selection occurs. Server exclusions cannot drop own JARs. Queue-side atomic
claim prevents simultaneous duplicate retries; redelivery returns the existing replacement job. A failed request with
unknown outcome must be reconciled against `stand_jobs`, never bypassed by manual submission. A stale local retry lock
must only be removed after checking that the submitting agent stopped and the queue outcome is known.

`addon_stand job=<old or new job>` produces a combined verdict using current step jobs, retaining prior jobs, their
logs and old verdicts under `evidence/attempts/<step>/`. Retrying clears the previous accepted verdict and runtime flag.
Old candidates without recorded step parameters must be restarted normally. Retry inherits the original job's pinned pack manifest and frozen stand runtime, in addition to frozen JARs, overlay and the original input world. Legacy jobs without a pinned manifest require a new run.

For a standalone scene, `addon_stand addon=… scene=… worldJob=<successful saved job>` uses a copy of an existing
TFC world instead of generating the RealWorld map again (CLI `--world-job`). The source must be terminal, successful
and contain world/level.dat. The candidate/verdict retains its id and acceptance checks the copied-world summary.
The original world is never edited; the scene may prepare its own area in the copy.

`stand_jobs` reports checkout HEAD, origin/main, branch, dirty state, ahead/behind and loaded worker SHA.
`stand_submit` refreshes and checks runtime before uploading inputs, and the host checks again before enqueueing.
Diverged/dirty/unknown runtime is an error. Recovery: docs/state/infra.md, “Восстановление checkout очереди”.

### Pinned stand inputs and worktree runtime (dev #425)

`stand_submit` pins the current pack manifest **at submission**, not when its turn starts. `snapshot=<id>` selects an
exact existing snapshot. `after`, `worldJob` and `retryOf` inherit that snapshot; conflicting references are refused.
The worker uses a separate cache per manifest SHA256, checks every file and refuses changed/missing bytes. It never
falls back to the newer current snapshot. `run-inputs.json` in results records the full pack manifest, stand source
manifest digest, arguments and input-file SHA256. Chain/retry retains the original source bundle as well.

For an addon, use `addon_stand`: build, freeze and upload are automatic; no git/SSH steps on test1a.
For **TFC adapter changes** use `stand_submit kind=client|server runtime=worktree`: frontend source files from the
caller's worktree (including uncommitted changes) are frozen, uploaded and verified by SHA256. Workspace imports
resolve inside that bundle; the external SDK resolves to the installed, pinned release. The dependency lock must match
the installed host dependencies; dependency changes must be shipped first. With `TFC_STAND_PROFILE`, normal
`runtime=main` submits to the standalone worker without freezing or pulling a Git checkout. Chains/retries retain the
pinned profile and any explicit frontend bundle. CLI: `npm run stand-queue -- submit client --runtime worktree --note "…"`.
Normal `stand_wait` observation timeout only returns a cursor; it never resubmits.

Remote file transfers pass IPv4/hostname/IPv6 as SSH `HostName`, separately from rsync's path grammar, preserving host-key
checks and quoted paths. Terminal `stand_wait` returns full logs/summary/PNG/world through the same transport.

Client menu acceptance requires two fresh rendered TitleScreen frames without an overlay, plus a confirmed capture.
The FancyMenu lifecycle marker is retained as an earlier diagnostic timestamp. Error/dialog screens, stale render
markers and a Mojang overlay cannot pass; scenes still require `SCENE END PASS`.

With `TFC_STAND_PROFILE`, `stand_jobs` / `runtime` report the installed worker's health and release identity, without
Git access. Updating the TFC frontend remains an explicit maintenance operation; updating the SDK requires installing
and selecting another pinned release. The following checkout diagnostics apply to the frontend maintenance/old mode.

`stand_jobs` / `runtime` diagnose `index.lock` (age, uid, size, git processes). A stale checkout (behind origin/main,
or a diverged HEAD) is updated by one command — `stand_runtime update=true` (CLI
`npm run stand-queue -- update-runtime`, on the host `node scripts/stand-runtime.mjs --update`): it refuses an active
job/print check, stops the idle worker, holds the queue flock so cron cannot restart mid-update, fetches origin/main,
fast-forwards, or preserves a diverged HEAD in `archive/stand-before-update-*` and moves `main` to origin/main, runs
`npm ci` when `package-lock.json` changed, verifies the checkout and waits for the new `worker.head`. After stopping an
**idle** worker, `node scripts/stand-runtime.mjs --recover` on test1a handles only an old empty `index.lock`: it obtains
the queue flock itself, refuses busy/dirty/diverged/unknown states, active git or a recent/nonempty lock, archives the
old lock and fast-forwards only. Neither command resets commits or discards local changes.

### Standalone worker (dev #426, #430)

`stand_submit declaration=<spec.json> requestKey=<key>` freezes local input directories/scenario files, transfers only
content-addressed blobs and submits the graph to an installed standalone worker. Configure the application adapter
once with `TFC_STAND_TARGET=/absolute/path/target.json`; the target declares local socket/store paths or SSH host,
options and absolute installed Node/CLI/socket/store paths. Without the environment variable, the adapter reads
`~/.config/tfc/minecraft-stand-target.json`. See [the standalone README](https://github.com/Jason1258t/minecraft-stand).
Submission never updates the tool or reads/pulls the worker checkout. The existing `kind=server|client` interface uses
`TFC_STAND_PROFILE` on test1a: parameters and TFC IDs remain compatible, execution uses the same pinned standalone
worker. Declaration mode rejects the old run parameters.

A repeated `requestKey` with identical inputs returns the same queue ID; changed inputs/metadata with that key are
refused. The default key is the frozen job SHA256. For an intentional new attempt use
`stand_submit retry=<stand-id> requestKey=<new-key>` after a terminal failed/cancelled job: its input SHA remains
unchanged. Both kinds and whole chains are a single declaration. Independent declarations use separate environments.

`stand_wait id=stand-…` selects the standalone transport automatically, waits in one event-based call and downloads
per-step results/PNG/logs at completion. An observation timeout does not restart or cancel a job. Use
`stand_log id=stand-… step=<step-id> source=wrapper|client|latest` for bounded per-step console/game logs; without a
step, wrapper reads the lifecycle event log. `stand_jobs standalone=true` lists that worker;
`stand_jobs cancel=stand-…` cancels its queued or running job. Legacy IDs keep their existing routing.

Release [0.6.1](https://github.com/Jason1258t/minecraft-stand/releases/tag/v0.6.1) includes prepared-distribution JVM,
Minecraft server and visible client backends. Dev #430 verified the published TFC pack: two rendered menu frames,
creative/survival schematic printing and restart, server save and a client entering that saved TFC world. Passports,
logs and PNGs are attached to the task. Distribution registration is explicit; automatic NeoForge download/install is
not claimed. Native Windows execution (#451) and full-pack network isolation with loopback (#450) remain separate work.
See [the installed profile and evidence](state/infra.md#standalone-tfc-acceptance-and-extraction-dev-430).
