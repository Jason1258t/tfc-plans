# State: Building generator

Part of [STATE.md](../STATE.md); [site topic index](site.md). UI labels are quoted in Russian as they appear in the code.

## Building generator

- Round volumes (`shape: 'round'` — oval inscribed in w×d; `inPlan` is shape-aware, so walls/openings/floors work
  unchanged) with roof «конус» (ellipse distance field, stairs face the centre by the dominant axis); «шедовая»
  roof (`sawtooth`, `tooth` 3–12: shed teeth with a pane strip up to the previous tooth top); chimney height above
  the roof `chimneyH` and section `chimneySize` 1|2. Types: «Цех с шедовой крышей», «Склад» (ribbon windows high
  up), «Котельная» (2×2 chimney 14 above the roof), «Силос / башня» (round, cone). Forms: «С пристройкой» (lower
  wing on the south side, shared wall), «Двор» (ring, courtyard ≥ 3×3).
- Roof pitch 2 («крутая» 2:1 — full block every 2 in, steps on both rows) and `upturned` (gable/hip, overhang ≥ 1:
  corner outline cell raised by 2, its edge neighbours by 1). Stacked volumes: foundation only under cells with no
  building below; a shared tier row (upper volume's `y0` = lower one's top) becomes a slab row («ceiling» if any
  volume tops there, else «floor» by `(y - y0) % floorH` over any containing volume); a lower volume's roof is
  suppressed where an upper volume's plan covers it (`inPlan` of any other box with `y0 > b.y0`). Forms «С
  эркером» (3–5×4 south bay, `lower: 1` when multi-floor, own gable roof, grow = 1) and «Ярусы» (up to 3 volumes,
  each −4 per side and −1 floor, standing on the previous top). Styles «Скандинавский» (pitch 2 gable, birch planks
  - spruce log corners/bands, spruce plank roof) and «Японский» (hip pitch 1, overhang 2, upturned; white wattle +
    rosewood frame every 3, `tfc:rock/bricks/basalt` roof). Family axis regexes (`^basalt` etc.) apply only to
    single-segment ids, so tfc basalt bricks don't get a bogus `axis=y`.
- **Copycat + material pairs in replacements**: `packages/core/src/copycatPairs.ts`. A filled copycat is counted as
  one row `block+material` (per filled part), not as the copycat and its material apart; `+` never occurs in a
  block id, so pairs live in the same `{from,to}` lists (library, favorites, MCP `schematic_put`). `from` pair —
  only those copycats; `to` pair — place that copycat with that material, works from any block (stairs →
  `copycats:copycat_slope+<material>`, slab → `copycats:copycat_slab+<material>`). `resolvePairs` applies them per
  cell on the clone in `applyEdits`, before plain rules; a material chosen by a pair is not touched by plain rules.
  Plain rules on a copycat or a material still reach pairs without their own rule (row shows «Сейчас: …»,
  `inheritedTarget`); old saved rules stay valid via `hasBlock` and get their own row. BE data from Copycats+ 3.0.8
  `CCBlockEntityTypes`/`MaterialItemStorage`: single-state `copycats:copycat` / `create:copycat` with Item +
  Material, slab `copycats:multistate_copycat` with `material_data.<bottom|top>` by `type`. Other multi-part (byte,
  board, half layers) depend on properties plain blocks lack, cogwheel/shaft/pipe/sliding door have other BEs,
  `create_connected` copycats not studied — those stay plain targets (`canHoldMaterial`). 3D with pair rules draws
  the exported file. Layer editor: pairs are placed in selected cells, in the menu and via favorites (`editCells`
  writes the new BE data into the source); selection, groups, legend, hover and «такие же» work per cell by
  `cellKey`/`cellTarget`, 2D draws the material with a copycat icon in the corner. A cell with different materials
  in its parts is shown by the first one. Stairs → slope keeps `facing`/`half`, inner/outer corners become straight
  slopes.
- **Copycat trim** — `details.trim` {slopes, surround, cornice, lattice} (`spec.ts`, `trim.ts`). Slopes:
  roof/eave/verge stairs → `copycats:copycat_slope`, slabs → `copycat_slope_layer` (layers 2), block choice without
  the family (any full block of the role goes into the cell's `mats[i]`). Surround: `create:copycat_panel` in the
  empty outside neighbour of every lintel/sill/jamb cell, facing out, keeps the source role. Cornice:
  `copycats:copycat_beam` in the cell under the outermost eave cell (edge = neighbour against the rise direction
  `(f+2)%4` not roofed), axis across the slope. Lattice: glass → role «Переплёт» (`cpane`) only when
  `roles.lattice.on !== false` and it has blocks. `toNbt.ts`: a cell with a material writes BE nbt
  (`copycats:copycat` / `create:copycat` by prefix; Item = material, count Int 1, Material.Name) — NBT shapes from
  decompiled Copycats+ 3.0.8 / Create 6.0.10 (single-state BE; the game drops the material if Item does not place
  it). `materials()` counts both the copycat and its material. Render shapes in `entities/schematic/copycats.ts`:
  slope_layer (CCShapes: base = layers>4 ? 4(l−4) : 0, top = min(16, 4·layers)) and pane (post + side arms). UI: 4
  checkboxes in «Отделка», role «Переплёт» visible when trim.lattice is on.
- Palettes: `packages/core/src/building/palettes.ts` — materials apart from the style; host priority: concrete and
  bricks, industrial. Style «Индустриальный» (pitch 0.5, plinth 2, `piers` — solid wall columns between window
  columns take the frame role), type «Цех». 7 industrial palettes (Create Deco bricks with their corner variant,
  IE concrete/steel, clinker, Create andesite) + 10 TFC ones. Family rule for IE prefixes (`stairs_x`, `slab_x`).
  UI: palette select (fitting the style first), «Применить пресет» / «Только палитру». The colour builder skips
  interlaced/broken PNGs instead of failing the pack build.
- Brush: selection in 3D — click (Shift adds/removes), frame = visible solid blocks with an open face, «выделить»
  on a role row = all its cells. Selection panel: «Сделать ролью» (keeps stair/slab/glass shape), a block (same
  shape of the chosen material, else full), «Воздух» (also Delete), «ничего», reset. Overrides live in
  `spec.overrides` in spec coordinates; applied only where the building still has a cell (role ≠ empty) — others
  are `gen.lost`, shown as «не применены» with a remove button (no floating blocks after shrinking). Undo/redo
  (buttons, Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y) over the whole spec, edits within 0.7 s merge into one step; selection
  resets when the grid size/offset changes.
- Page `/builder` (`pages/builder`): presets, volumes, openings, details, texture degree + seed; 3D via the shared
  `SchematicView3D` from `@/entities/schematic` (`[data-schematic-view] ~ .hint` keeps the overlay hint on top);
  hover shows role and block, the eye button highlights a role's cells; roles panel lists roles with cells plus
  their parents (timber has no plain wall cells, infill takes the wall's blocks); per role — chosen blocks (order =
  share, manual weight), search, pattern, «Подобрать» (picker groups). Output: materials, download .nbt,
  save/update in the schematic library with `building` (BuildingSpec) in the record — library rows with it get a
  generator button, `/builder?from=<id>` reopens. Update re-uploads the file and removes the previous one. Library
  save/open lives in `entities/schematic/librarySave.ts` (shared by both pages).
- Colours: `block-colors.json` if published, else computed in the browser (~5–16 s, blocks with their own block
  texture and a 3D icon; machines with block textures can still appear until the published file adds full-cube
  info).
- Core `@tfc/core/building/*`: `spec.ts` (BuildingSpec v1), `presets.ts` (styles stone/timber/log, types
  house/barn/workshop, forms rect/L/T/U → `makeSpec`), `massing.ts` (walls on the 8-neighbour outline of the volume
  union — junctions open), `openings.ts` (facade runs over the whole grid, door on the longest run of its side),
  `roof.ts` (distance field: gable/hip/shed, pitch 1 and 0.5, overhang 0–2; overlaps keep the higher roof inside a
  volume's plan → valleys; gables and attic air), `roles.ts` (corner/quoins, plinth, belt, lintel/sill/jamb with
  side extension, frame/infill, eave/verge), `fill.ts` (texture degree 0–4: exact shares by noise rank, patches,
  gradient; stair shape = vanilla `getStairsShape`), `toNbt.ts` (DataVersion 3955), `generate.ts`.
- Picker: `color.ts` (Lab, CIEDE2000 — matches Sharma reference values), `similar.ts` (groups family / close /
  lighter / darker / textured; score 0.45 colour + 0.25 family + 0.15 tags + 0.15 spread), data
  `public/block-colors.json` from `scripts/mods/block-colors.mjs` (side texture of the first model; not on Hosting
  until the host rebuilds and publishes).
