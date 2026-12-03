# Candidate jar checklist

Read at step 2 of [integration-plan](../SKILL.md), after registering the candidate and reading its summary.

- mod id, version, Minecraft/NeoForge ranges, required deps and their ranges vs the pack (Create, Flywheel, Ponder,
  Architectury…) — `candidate_get` summary (from `META-INF/neoforge.mods.toml` + jar-in-jar); NeoForge ranges vs the
  server — `mods_check neoforge=…` for pack mods
- license and redistribution (the pack server hands jars to players) — `license` in the toml, LICENSE file, the project
  page; closed license → «уточнить у автора»
- client/server side — `side` of deps, `displayTest`, client-only classes
- content: blocks, items, fluids, entities — summary counts; names — `section=content query=block` (or `item`,
  `fluid_type`, …) (en / ru)
- recipes and recipe types — data or hardcoded — `section=recipes` (by type), a file — `jar_read`; recipe type
  registries — `class_find jar=candidate:…`
- tags it provides and expects (`c:` vs own) — `section=tags` (marks tags the pack already has); expected tags —
  `jar_grep query='"tag": "c:'`
- worldgen (ores, structures, biomes) — can it be switched off — `section=worldgen` (biome modifiers with
  biomes/features), switches — `section=config`
- configs: what's tunable (explosions, fallout, rates) — `section=config` →
  `decompile class=<config class> jar=candidate:…`
- mixins and their targets — clashes with pack mods — `section=mixins` (targets mixed by pack mods first); then
  `mixins target=<class>` on the pack
- extension points for our addon (registries, events, data-driven fuels) — public API packages, events it posts
