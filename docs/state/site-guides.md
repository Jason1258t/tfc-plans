# State: Guides and article content

Part of [STATE.md](../STATE.md); [site topic index](site.md). UI labels are quoted in Russian as they appear in the code.

## Electrolyzer and gas logistics

- The live chemistry guides `chem-electrolysis`, `chem-gas-logistics` and `chem-etchant` and the Destroy Extras addon
  page link the 0.11.1 route: machine and brine, separate hydrogen, chlorine and catholyte lines, valves, three tank
  sizes and materials, stationary filling and cylinder transport.
- The «Химия» quest chapter contains the five quests and four refreshed descriptions of FTB Quests overlay
  `u20261116-122746-dfd6`; the chapter's other 27 quests (ids, tasks, rewards, dependencies) are untouched by it.

## Polymer names

- Live guides `chem-polymers`, `chem-start` and `addon-destroy-extras` use full Russian names for polyethylene,
  polypropylene, polyvinyl chloride and styrene-butadiene rubber. The polymer article includes an abbreviation
  glossary and familiar everyday examples; its title is «Нефть, пластики и синтетическая резина».
- Pack overlay `pack-patches/polymer-names` supplies four Russian item translations, including the polypropylene
  typo fix.

## Guides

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
