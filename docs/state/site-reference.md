# State: Reference catalogue

Part of [STATE.md](../STATE.md); [site topic index](site.md). UI labels are quoted in Russian as they appear in the code.

## Reference

- `ReferencePage` selects sections and handles URL parameters. Ore, solid fuel, metal and food views live
  in `pages/reference/tabs`. They share `ui/ReferenceSearch` and the word matcher in `model/referenceSearch`.
  Sortable tables share `ui/useTableSort`. Meal calculators use `ui/MealNutrition` for per-serving results.
- Card topics: «Мир и ресурсы», «Предметы и рецепты», «Еда и сельское хозяйство», «Электричество», «Мультиблоки»,
  «Квесты», «Все гайды». Topic contents use the sidebar/mobile section list described in [Wiki navigation](site-ui.md#wiki-navigation).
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
  URL: `ch=<filename>`, `quest=<id>`. Formatting codes are stripped.
- Custom PNG icons of quests and chapters (`ftbquests:custom_icon`) and `{image:…}` insertions in descriptions are
  shown: the pack server copies the resource files from the pack (mod jars incl. jar-in-jar, KubeJS assets, resource
  packs, Minecraft) into `public/quest-assets/`, and `quests.json` points to them (`iconUrl`, `image.url`).
  A resource is looked up as FTB Library does it: `.png`/`.jpg` — the file `assets/<ns>/<path>`, anything else — the
  block atlas sprite `assets/<ns>/textures/<path>.png`. Description pictures keep their width/height and alignment
  (`align:1` and other unknown values mean centre, as in FTB Library).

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

- `PowerTab` owns its frame and paragraph spacing in `PowerTab.module.css`; IE network and calculator load tables
  use `PowerIeLoads.module.css`. Shared patterns follow [Styles (CSS Modules)](site-ui.md#styles-css-modules).
- How Create (SU), Electro Energetics (V/A/W) and IE (FE/t) relate: conversion rates and calculators for
  generator, motor, W ↔ FE; EE loads under voltage and device limits; IE wires and generators. Formulas and
  defaults from bytecode (`scripts/mods/power.mjs` → `public/power.json`), settings from server config («сервер»
  badge on changed ones).
- EE generator: stator = 3 «magnets» for the rotor, 144 W per rpm, shaft pays ≈ 1 SU per 1 W (+6 SU/rpm per
  rotor); the generator → motor loop loses ~21 % (the «8 W per SU, loop in profit» figure was a parsing error).
- Rectifiers (and any EE diode bridge) on a generator are unstable at `simulation.microTicks = 1` (server): the
  diode is linearised from the previous solve. Solved by the addon (diode-free rectifiers, now EE Extras).
- EE diode above ~9 mA — 0.8 V + ~5.6 Ω (code + simulation).
