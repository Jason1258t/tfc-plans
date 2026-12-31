---
name: addon-dev
description: Develop a pack addon (NeoForge mod in the separate tfc-addons repo, `TFC_ADDONS_DIR`) — decide addon vs KubeJS/datapack/mixin, research the target mod's API by bytecode via MCP, scaffold from the closest existing addon, write code and resources (ru_ru, models, loot, recipe), verify on the dev server with a devtest mod, then hand off to addon-release. Use for «сделай аддон», «новый блок в аддон», «добавь в аддон», «миксин для мода X», a new addon, a new block/mechanic in an existing one, or item textures for a pack addon.
---

# Addon development: task → route → API by bytecode → scaffold → resources → dev server → release

Details: [docs/addons.md](../../../docs/addons.md) (environment, versions, EE device / AC / cable / wire API, Sable ships,
`addon.json`); `AGENTS.md` in [tfc-addons](https://github.com/Jason1258t/tfc-addons) (`TFC_ADDONS_DIR`). This skill is
the order of work. Release — skill `addon-release`; ship — `ship`. Players see Russian.

## 1. Task and worktree

- Dev task (`tfc-plans-dev` `dev_list query=…`, else `dev_create`, area `addon`), status `doing`, assignee — your
  agent name. Bigger features — a plan doc on the task (`dev_doc_put`), or skill `integration-plan` first
  when the idea is "borrow X from mod Y".
- Own linked Git worktree in the existing Frontier/Industry project: `dev-session` for creation/cleanup (Mac:
  `.worktrees/tfc-addons/<short>`); `TFC_ADDONS_DIR` = actual tree. Check `git worktree list` and overlapping files.
  Never edit the shared checkout, make a task clone/project, or move a live handoff. New branch from `origin/main` or
  the agreed integration base.
- Sources and commits (`Аддон <mod>: что сделано`) belong to [tfc-addons](https://github.com/Jason1258t/tfc-addons);
  tfc-plans pins its catalog in its own worktree. Keep evidence and refs before cleanup.

## 2. Is it an addon at all?

Pick the lightest route (this table is the one home of the routing rule):

| Need                                              | Route                                                                                   |
| ------------------------------------------------- | --------------------------------------------------------------------------------------- |
| recipe, tag, removal, TFC data (heat, food, fuel) | site datapack or KubeJS — no addon                                                      |
| pack config value                                 | `config_get` → `config_propose`                                                         |
| change a number/condition in someone's code       | mixin addon (`ee-overheat`, `stress-fix`, `rw-host-fix`) — breaks on target-mod updates |
| new block/item with logic                         | full addon (`ee-extras`, `small-diesel`, `miner-tools`) — server **and** every player   |

Before a mixin, look for a public hook of the target mod — an event, registry, capability or static helper (e.g. TFC
`HeatCapability.provideHeatTo(Level, BlockPos, Direction, float)` heats a block below without touching TFC code). A
hook survives updates; a mixin needs `mixins target=<class>` for conflicts and the dedicated-server warning.

## 3. Target-mod API — from bytecode, never memory

MCP `tfc-pack` over the pack's actual jars:

- `class_find` (`*Heater*`, `kind=mixin`, `platform=true` for Minecraft/NeoForge) → `class_info` (ancestors, fields with
  constants, method signatures) → `decompile class=… method=…`.
- `code_refs` — who calls/writes it (`Owner#method`, `access=write`); `event_listeners`; `mixins` — what else patches
  the class; `config_get` — the live config values your formulas depend on.
- Copy how the target mod builds its own similar block (base class, block entity, capability registration, network)
  and repeat it. Write the facts you relied on (class, method, version) into the addon README and the report.

## 4. Scaffold (new addon)

Copy the closest addon (`small-diesel-mod` — Create/EE block with optional dependency; `miner-tools-mod` — items,
Curios, IE; `stress-fix-mod` — mixin-only with Gradle) without `build/ run/ libs/ .gradle/` and jars:
`build.gradle settings.gradle gradle.properties gradlew gradle/ libs.sh rcon.py test-server.sh release.sh addon.json
art/gen_assets.py art/png.py src/main src/devtest README.md`. Rename `modId`, package, `archivesName`, devtest mod id
and command, jar names in `release.sh`.

- **Versions from the pack's jars, not "latest".** NeoForge = the max of what the dependency mods require
  (`jar_grep query='modId = "neoforge"' path=META-INF/neoforge.mods.toml jar=<mod> context=3`; e.g. TFC 4.2.9 needs
  21.1.234, Create 6.0.10 — 21.1.219) → `neo_version` in `gradle.properties` and `[x,)` in `neoforge.mods.toml`;
  dependency ranges from the jars' versions. Optional dependencies — separate package + `ModList.isLoaded` +
  `neoforge:mod_loaded` conditions (docs/addons.md).
- `libs.sh` lists the dependency jars (`compileOnly`, plus their `META-INF/jarjar/*.jar`). Jars come from the snapshot
  cache `~/.cache/tfc-plans/pack/mods` (`npm run pack:fetch`), the same from any worktree; `MODS=<dir>` overrides.
- JDK 21: `scripts/mc-server.mjs` `javaHome()` (also used by `addon_stand`) checks
  `~/.gradle/local-tools/jdk21/Contents/Home` (macOS), `~/.gradle/local-tools/jdk21` (Linux), then `JAVA_HOME`.
  Check `bin/java -version` and `bin/javac -version`; on Linux also try `~/.local/opt/tfc-stand/java` and
  `update-alternatives --list java`. Missing Java in PATH alone does not prove a missing JDK; reuse an existing JDK 21.
  Set its `JAVA_HOME` and prepend its `bin` to PATH for every Gradle call. After `./libs.sh`, run
  `./gradlew compileJava compileDevtestJava` (devtest if present), then `./gradlew build` (first run downloads
  NeoForge ~400 MB; maven handshake errors — retry). On failure record the JDK, command and first error with file:line.
- `test-server.sh`: read defaults from the scripts, never from memory:
  `rg -n '^(RCON_PORT|SERVER_PORT|PORT)=' "$TFC_ADDONS_DIR"/*/test-server.sh`. Each script checks both ports through
  `$TFC_ADDONS_DIR/check-test-ports.py` (Python 3 + `lsof`) before building or changing its run directory. Occupied —
  set `RCON_PORT` / `SERVER_PORT`
  or wait; the check does not reserve ports. `builder-tools` / `miner-tools` also accept `PORT`
  (game default = `PORT + 100`). Only `destroy-bridge` / `destroy-extras` intentionally share defaults: each starts both
  addons together.

## 5. Code and resources

- Lang: every key in `en_us` **and** `ru_ru` (players see Russian); keys from code need `./gradlew compileJava` before
  checking.
- Models/textures in the target mod's style: look at its similar blocks (`model_render`, `texture_get`), reuse its
  textures by reference (`"texture": "<mod>:block/…"`) where they fit. For new item textures, follow
  [Item textures](references/item-textures.md): use available image generation with pack references (Codex — its
  `imagegen` skill and image generation tool; Kimi — its image-generation or 3D-modeling skill, the 3D workflow when
  the asset calls for a model or a texture bake), then prepare and inspect the game asset. Default pack style: simple
  pixel-art shapes matching the parent mod/host block, few flat shades and functional details; avoid rounded
  illustrative forms, decorative highlights and noise.
  `art/gen_assets.py` is for deterministic assembly, technical patterns and conversion,
  not the default way to invent item artwork. Blockstates cover every property combination/orientation.
- `data/<mod>/loot_table/blocks/*.json`, `minecraft:mineable/<tool>` tag (+ TFC/needs-tool tags if relevant),
  recipe from pack items only — check ids and that the inputs are obtainable (`items_search`, `recipes_for`,
  `tag_members`; KubeJS removals are applied in their answers).
- Check: `resources_check addon=<path to addon folder>` (for example `$TFC_ADDONS_DIR/<mod>` or a tfc-addons
  worktree folder) — no errors; `model_render addon=<path> id=<block>` for each `state=` variant/facing, not just the
  default.

## 6. Verify without the game

- `./gradlew build`, then `./test-server.sh '<mod>test …' 'sleep N' '<mod>test report'` — dev server with the real
  dependency jars, flat world, RCON. It catches load failures (versions!), registration crashes, placement.
- Devtest mod (`src/devtest`, not in the jar): commands that build the setup (place blocks, connect wires, creative
  source/load) and print measured numbers — energy/heat/stress/rpm per tick, against what the formula says. Test the
  edge cases: no dependency (`NO_<MOD>=1`), restart with `KEEP=1`, old world migration (`OLD_JAR=…`), every orientation.
  Make the check fail once on purpose to prove it catches something.
- Client side in the full pack (models, GUI, JEI/EMI, renders): a devtest scene in the addon's
  `src/devtest/java/tfc/stand/scene/` (docs/state/stand-scenes.md «Scenes (addon client checks)»; addon needs a
  `devtestJar` task), then
  `addon_stand addon=<path to the mod in your tfc-addons worktree> scene=<name>` → `addon_stand job=<id> task=<dev id>`. It
  builds both jars with Gradle, checks them, freezes them with SHA256 and accepts only a clean `SCENE END PASS` with
  real frames; never zip devtest classes by hand. Prefer compact remote reads. Negative controls and must-have frames go into
  `<mod>/stand.json` (`expectFail`, `shots`). Look at the frames yourself too: a PASS proves the checks, not
  that the picture shows the right thing.
- **Visual report for new assets (required):** capture every added block in a full-pack client scene. Show orientations,
  active states, or connections when they change what players see. For added items, include a labeled gallery of every
  item using client inventory screenshots or renders of the final item models. Inspect the frames and attach the report
  to the dev task via `addon_stand job=<id> task=<id>` or `dev_file_put … report=true` (the site opens `*.report.zip`
  in its report viewer). If the client stand cannot produce block
  screenshots, attach labeled `model_render` output as interim evidence and record the missing client verification in
  the task. Resource checks and server logs cannot substitute for the visual report.
- Saved data across a restart, or the client in a world the server built: declare a chain in
  `$TFC_ADDONS_DIR/<mod>/stand.json` (`chains` — server step with `save: true` → server step with `world: <that step>` →
  client step with `world`; example `ee-extras-mod` `rectifier-restart`, docs/state/stand-scenes.md «Chains: server save
  → restart → client»), run
  `addon_stand addon=<path> chain=<name>` → `addon_stand job=<id> task=<dev id>`. Same frozen jars on every step (the
  stand's own SHA256 is checked each time), full RCON replies in `evidence/<step>/rcon.txt`, worlds in
  `evidence/<step>/world`. Don't export worlds by a devtest command or rsync them by hand.
- Mixins: confirm they apply (`-Dmixin.debug.export=true`, log line); client-only mixins can't be checked on the
  server — say so.
- `log_analyze path=run/logs/latest.log` for errors.
- Report and site page always separate: **checked by code** (bytecode/MCP), **on the dev server** (which command, what
  numbers). In-game behaviour (models seen by a client, feel, multiplayer) is noted only if it is load-bearing.

## 7. Hand-off

- README of the addon: what it does, how it works, what's verified.
- Release — skill `addon-release` (version, `./release.sh`, `addon.json`, guide `addon-<mod>`, `addon_check`).
- Docs — only what changed in _how to use or build_ it: the addon's README; a cross-addon rule or a newly found
  fact about a target mod's internals (EE, Create, Aeronautics…) — the relevant section of `docs/addons.md`. The
  version's story is not a doc: it is the site («Версии») and the dev task (AGENTS.md → «Documentation»).
- Commit `Аддоны: <мод> <версия> — …`, skill `ship`; site task → `done` with a short Russian note; what waits for the
  host or an in-game check — the dev task (`dev_note` / `dev_finish`).
