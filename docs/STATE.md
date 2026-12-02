# Current state

Updated: 2026-11-25. "Where we are now": an index — read this file at session start, open a topic file only when the
task touches it. History — `git log`.

## Topic files (`docs/state/`)

| File                           | What's in it                                                                                                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [site.md](state/site.md)       | Site sections: structure, documents, tasks/plans, analytics (`/stats`), schematics, datapacks/KubeJS/recipes/tags, reference (botany, multiblocks, electricity), guides, onboarding, map, updates |
| [addons.md](state/addons.md)   | Pack addons in `tools/`: versions, what each does, how it was verified                                                                                                                            |
| [infra.md](state/infra.md)     | Data builders, configs, file storage, pack server (VPS), `tfc` app, agent config, test1a stands                                                                                                   |
| [mcp.md](state/mcp.md)         | MCP `tfc-pack` history: what was added when and how it was verified                                                                                                                               |
| [icons.md](state/icons.md)     | Item icons: 3D renderer, hidden items, known gaps                                                                                                                                                 |
| [pending.md](state/pending.md) | Full details of everything waiting for the host or an in-game check                                                                                                                               |

When finishing work: update the topic file, and this index only if a line below changes.

## In progress / waiting (details — [pending.md](state/pending.md))

- Host: install **Destroy Extras 0.12.2** on server and players, publish the snapshot (dev #415).
  Independent bath diagnostics and the repeated full chemistry route are recorded in `state/addons.md`.

- Host: Create Deco bricks (dev #222), draft `GHltHxk6T0WJ2gbyAOGi`: pull into a test world, check umber and
  cracked brick crafting, then confirm.

- Going Nuclear (dev #202): working plan accepted (plan doc 50); gameplay decisions are settled. Host: NeoForge
  ≥ 21.1.256 and the author's written redistribution permission before the integration build.
- Host: fluid tank recipe without a barrel, card `2csvwoHPHBhlpqiZTQ4c` (dev #233), is confirmed without an in-game check:
  craft it once in game.

- Host: transformer-oil duplicate disabled in draft `9FCAF769A0A2ODuhbgxU` (dev #215): unconfirm old ZIP,
  pull, check standard heated mixing and absence of the parse error, then confirm.

- Host: Destroy aromatics → gasoline in card `7IHNTyYMc046lNeC0anS` (dev #223): pull into a test world with
  Destroy + CDG, restart, check valid and unsuitable mixtures, then confirm.

- Building generator (dev #166): page `/builder` live (stages 0–5, with brush); next — stage 6 forms/styles. Host: rebuild + publish
  for `block-colors.json`.

- Host: brick blocks in the Create press + flux limewater, datapack `YHGvlo1ukbFQ5TQAUS3W` (dev #210): install, check
  a press cycle and a flux-only mix in game, then `confirm`.

- Host: pack-wide datapacks (dev #125/#154): shared ZIPs are already confirmed in the live snapshot.
  Check old/new worlds in game; retest changed drafts before confirming them again. Named pull needs no manual KubeJS paths.

- Host: install **Builder Tools 1.0.1** (dev #103) on the server and all players, publish snapshot; check builder belt in game.

- Host: Destroy slice update `u20261103-164054-6977` (dev #203, #199): subscribe a test profile on a world copy, run the
  acceptance, approve or reject.

- Host: COE vein loading fix `u20261029-091146-275f` (dev #136): pull, restart, check command suggestions,
  atlas, finder and drilling, approve.

- Host: CDG ↔ IE recipe fixes `u20261028-203009-ce84` (dev #118): pull, restart, check four recipes, approve.
- Host: KubeJS errors fix `u20261029-202841-ca8c` + ion-thruster draft `CTZcQBggNXDuugbtIReO` (dev #157):
  pull both fixes, restart, check cement and both ion thrusters in game before approving/confirming.
- Host: pack update `u20261022-150945-83a0` (Chinese KubeJS messages → ru/en): `tfc admin updates pull`, check in game,
  `tfc admin updates approve`.
- Host: test **Destroy Extras 0.11.1** and the «Химия» quest route from `u20261116-122746-dfd6` (dev #382) on a test
  profile before approval. It supersedes the overlapping quest text update `u20261115-163731-67bb` (dev #375).
- Host: approve M12 replacement `u20261105-175613-fa0b`, which removes its 32 overlay files (dev #261).
- Host: install **EE Extras 2.29.1** on the server and players, then publish the snapshot (dev #422, #413, #411, #412, #409, #405–407, #403, #399, #396).
- Host: test **EE Extras 2.14.0** with the proposed pack update (dev #248, #249, #259) before approval. Also check the cable inlet on an existing CC computer and both
  pocket computer tiers at the charger (dev #247) before publishing the snapshot.
- Host: install **EE Extras 2.10.2** (wire sag reduction, dev #221; PCB/electronics visual refresh, dev #216), **Small Diesel 1.0.0**, **IE Extras 1.1.0** (basin heating, dev #113) + `tfc publish`; warn players
  that rectifiers over 6 kW will burn.
- Host: test **Create Aeronautics Extra 1.1.2** (new diesel model, dev #390) and the manual filling script from `u20261117-094608-5cd4` (dev #282).
- Host: **`rw-host-fix`** + delete `eratosthenes_portal_clamp.js`; delete corrupted chunks Z ≈ −22 000…−18 400.
- Host: **World Border** nether limit (`worldborder.json5`) → disable or widen; remove `tp-trace`.
- Host: apply crop growth config change `MjQFPQkIf9SHOdEjopy4` (`tfc admin changes pull`).
- Host: apply Carry On change `LeWgtBNgBhm1xnsQiMx6` — ArborFirmaCraft food shelves, hangers, kegs, wine/jar shelves and other cellar storages stop being carryable (`tfc admin changes pull`).
- Host: `arc-furnace-matadora` resource pack in `server.properties`; `ee-overheat` into `mods/`.
- Host: install **TFC Pyrofuel 1.0.1** (server and players), then `tfc publish`; check pyrogel/briquette production and client textures.
- In game: two-core cable shell model, datapacks `electroenergetics_missing` and `pellet_arc_furnace`, map scale,
  pumpjack, steel on EE heater, all addons (Miner Tools, Stress Fix, EE Extras 2.x, Small Diesel, IE Extras, Create Aeronautics Extra).
- `tfc` app: Windows/Linux binaries, real launcher folder, real upload — not run.
- Pack freshness: done incl. the `update-plan` skill; first plan — the 5 red mods (`docs/plans/mod-freshness.md`).

## Postponed by the user

- Attribute filter logic (broken in the check itself, not fixable by config) — «пока опустим».
- «Coal near X» search with map points — «пока без такого функционала».
- Real world map zoomable to city level and an in-game explored-map layer (needs a mini-mod or export) — discussed
  only in the abstract.

## Known limitations

- KubeJS: tag members unknown to the item filter (recipes with the item via a tag aren't found); recipes from mod
  helpers (`event.recipes.create.mixing(...)`) have no full JSON. Pack KubeJS items (`kubejs:*`, `tfcr:*`, 25) are in
  the library but only 8 have Russian names (others missing from `kubejs/assets/*/lang/ru_ru.json`).
- Schematic blocks without an item (Create belt, belt funnels, powered shaft, wall torches…) — `blocks.json` with the
  item from the block's loot table; replacement targets must be blocks (`b` in items.json). Published 2026-10-23;
  blocks with code-only placement (no loot table, no `wall_` name) still have no item.
- A repaired fuse from the datapack gets the default trip current.
- Collaborative doc editing: last write wins.
- `kubejs/data` overrides metal melting (`tfc_ie_addon/tfc/fluid_heat`) — the metals reference doesn't account for it
  yet (`npm run kubejs` warns). Food and skillet already respect the pack datapack.

## Direction (discussed, not started)

- Agent token budget: review + schemes for context indexing, query optimization and new MCP tools —
  `docs/plans/token-optimization.md` (task «Новый шаг оптимизации по токенам»).

The user plans to release the project to the community so others can deploy it without changes:

- **Workspaces**: one workspace = own pack snapshot, world-gen config, map, tasks, schematics, datapacks
  (`workspaces/{id}/…`). Today everything is flat collections and singletons (`settings/world`, `config/server__…`).
- **Pack snapshot as an artifact**, not part of the build; builders are independent steps with a common "instance
  folder" input (the pack server, `docs/plans/pack-cli.md`, already does much of this).
- **Heavy storage** (icons, maps, tiles) is the main question: Firestore doesn't fit, needs static/external storage.
- **Per-mod modules**: a parser declares needed mods, the UI hides tabs without data.
- Rule already now: no new singletons; `config` has `scope` — groundwork for workspaces.
- No plan in `docs/plans/` yet — proposed `docs/plans/community.md`.

Ideas from README: nested groups, task dependencies, item page with breakdown to raw materials, task history and
comments.
