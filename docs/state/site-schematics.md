# State: Create schematics

Part of [STATE.md](../STATE.md); [site topic index](site.md). UI labels are quoted in Russian as they appear in the code.

## Create schematics (.nbt)

- Block replacement manually / by rules / by agent, removing a block, id check against the library, importing
  materials into a task checklist, shared **schematic library** (source + replacements + shape).
- Layout: sticky toolbar above the block list (smart replace + «Применить», favourites + «Подставить», filter);
  smart-replace and favourites panels collapse (one open, remembered); shape is behind the «Форма» button.
- Block list order: blocks missing from the pack library (not air) and without a replacement go first, removed
  ones last.
- Shape on download: crop to outermost blocks, margins (sides/bottom/top), «очистить пространство» = explicit air in
  all free cells (not for multi-palette schematics, up to 2M cells). Platform: N layers of a chosen block under the
  schematic (below the bottom margin); «пустая» — solid top layer, below only the perimeter without a floor.
- **Blocks without an item**: `public/blocks.json` (`scripts/mods/blocks.mjs`: blockstate files of all jars +
  vanilla, item from `loot_table/blocks/…`, fallback without `wall_`) — create:belt, belt funnels, powered shaft,
  glass/encased pipes, piston head, wall torches/signs, potted plants are recognised (name + icon of the placing
  item, `blockEntry`/`placedBy` in `shared/pack-data/items.ts`) and counted as that item in task materials.
  Replacement targets must be blocks (`isBlock`: block-only or item with `b`): pickers in the editor and layers show
  only blocks, the agent gets only blocks, download refuses non-block targets, favourites mark them «не блок».
  Old data without `b` — no check.
- **Favourite replacements** (`replaceFavorites`, shared): ★ on a replacement, smart completion — stairs/slabs/fences
  by name `<base>_<kind>` (`pages/schematics/model/replaceFavorites.ts`), batch apply with a choice when a block has
  several variants.
- **Layer editor** («Слои», `pages/schematics/ui/SchematicLayers/SchematicLayers.tsx`,
  `entities/schematic/schematicEdit.ts`): top view of one layer with icons and facing arrows, wheel zoom, drag pan,
  ↑↓ layers, layer below shown pale; LMB — replace (this block / same on layer / global), RMB drag — remove; Ctrl+Z
  undo, Ctrl+Shift+Z / Ctrl+Y redo (physical key, works in Russian layout; global replacements from the dialog are
  undoable too). **Selection**: a set of block indices shared by the layer view and 3D, dropped on any schematic
  edit; entry points — «Выделить» / «Выделить группу» in the cell dialog (group = edge-connected blocks of the same
  effective id on the layer, `connectedGroup` in `entities/schematic/schematicEdit.ts`, can also search in 3D);
  panel «Выбрано N блоков» (top right): replace / «Убрать» as one undoable edit, «Сбросить», Esc clears. 3D shows
  selected blocks as translucent accent cubes (respects the slice). Layer view clicks: double-click — select the
  group (replaces the selection), Shift+click / Shift+double-click — add the block / group, Ctrl/Cmd+click — remove;
  click on an empty cell closes the dialog, else clears the selection; plain click still opens the dialog. Area:
  Shift+drag — dashed frame adds the layer's blocks inside it (explicit air skipped); the frame may go past the
  edge; plain drag still pans. Shift is a **toggle** (no Ctrl/Cmd variants): Shift+click on a selected block
  unselects it, Shift+double-click unselects the group if the block was selected before, a frame whose blocks are
  all selected turns red and unselects them. **3D picking**: raycast against the schematic mesh (hit point nudged
  0.01 along the ray, floored → block cell); click — select the block, double-click — volume group, Shift — toggle,
  click past the model — clear; hover shows a wire box and the same block tooltip as the layer view. Groups (layer
  and 3D) count face, edge and corner neighbours — curved shells step diagonally. Delete / Backspace removes the
  selection (one undoable edit; ignored while
  typing in a field). **3D object by frame**: Alt+drag in 3D draws a frame (captured before OrbitControls; Shift+Alt
  toggles); `frameObject` in `entities/schematic/schematicEdit.ts` takes every block whose centre projects into the
  frame at any depth (respects the slice) minus background: air, schematic edges and planes. A plane = the
  frame-crossing blocks (in frame with a neighbour outside) assigned to their most-populated axis plane, spread 2D,
  ≥70 % made of 1–2 materials, and continuing outside the frame in ≥2 in-plane directions (a chimney wall continues
  only down); background = those materials flood-filled in that plane. The object's own material doesn't matter;
  crossing non-planar things (shafts, belts, a clipped chimney) stay in the object, cut by the frame. A part flush
  with a background wall (right chimney of kinematic_factory) is eaten as wall — tracked as #439. Selection panel
  has «Умная замена» (page rules or agent, as configured) and «Из избранного» (first favourite per id); `editCells`
  accepts a per-id mapping. Gotcha: after HMR the 3D view keeps the old instance without listeners — reload the
  page when testing 3D changes. Cell edits change the source itself: «В библиотеку» uploads a new file and deletes
  the old one. Adding blocks into empty cells is not supported — tracked as #444.
- **3D** («Слой / 3D», three.js as a separate chunk): simplified block shapes
  (`@jason1258t/mc-schematic-renderer` — slabs, stairs, trapdoors, doors, fences, walls, panes, Create shafts and
  cogs, small stuff as cubes), hidden faces skipped, textures from an `/icons` atlas (block texture by id path, else
  item icon) or average colour; slice at the current layer. **Camera**: middle-drag (or Alt+LMB for trackpads)
  orbits around the point under the cursor (raycast hit; on a miss — the cursor ray at the old target depth,
  clamped to the mesh bbox; green dot while orbiting), own orbit code with pitch clamp, then OrbitControls target
  moved onto the view axis at the pivot depth; plain LMB — click picks, drag frames; RMB pan and wheel zoom stay in
  OrbitControls (`zoomToCursor`, `zoomSpeed` 2.5).
- CSS Modules with `camelCaseOnly` export the classes `.view3d`/`.view3dStats` as `view3D`/`view3DStats` —
  lowercase property access returns `undefined` and leaves the WebGL canvas only 17 px tall; the lazy 3D view and
  its loading fallback use the exported keys.
- **Block shapes and icons**: 3D — stairs with inner/outer corners (`shape`), ladders as a 1 px plate on the wall
  behind (`facing` — where it looks; IE scaffolding ladders stay cubes), Create funnels (wall/vertical — on the face
  they're attached to, belt funnel — at its belt edge), depot, belt, chutes, Simulated rope connector (knot at the
  attached face), TFC rope anchor (post), chests; invisible blocks (IE `fake_light`, barrier, light,
  structure_void) are not drawn. Sizes taken from models in jars (Create 6.0.10, Simulated 1.3.1, TFC 4.2.9).
  Layer view: flat texture only for a full cube with its own texture; other shapes or a borrowed `t` (Create gearbox
  → shaft texture, stairs → planks) — the rendered model `g`.
- **Real block models**: builder `scripts/mods/block-models.mjs` (run by `mods.mjs`, jar cache `.done-v23` unpacks
  `blockstates/`, vanilla `.done-v5`) writes `public/block-models/<ns>.json` — blockstate variants/multipart →
  models (geometry deduplicated separately from texture slots), elements with from/to, rotation, faces (uv,
  rotation, cullface, tintindex); OBJ models (Create blaze burner, valve handles, crushing wheel; IE `ie_obj`) as
  triangles; wrapper loaders (TFC leaves and plants, Firmalife shelves) → their base model; `composite` children.
  Face textures are copied into `icons/` (paletted TFC textures drawn by the engine). Size: 11.3k blocks, ~11 MB
  raw / ~1.06 MB gzip in all, TFC file 190 KB gz, Create 80 KB; +4.3k textures (~4 MB) in `icons/`; build ~36 s
  with a warm cache. The site 2D model reader (`entities/schematic/blockModels.ts`) and the published 3D package load only the namespaces of the schematic's blocks
  and bakes faces like `FaceBakery` (variant x/y, element rotation + rescale, face uv rotation, uvlock approximated
  as world-aligned default uv, cullface after rotation); the npm renderer uses them and falls back to `shapeOf`
  when a block has no model (BE-rendered: chests, Create belt; IE machine parts, Firmalife greenhouse panels) or
  the model is known to be incomplete (`CODE_DRAWN`: Create fluid pipe — the jar model is only walls, rims are
  code). Layer editor: top view baked from the model's up-facing faces (`blockTopView`, lower faces darker), else
  the old icon. Limits: tint colours are guessed by block name (code decides in game), no AO/emissive/animation,
  weighted random variants take the first — tracked as #444.
- **Create fluid pipe in 3D**: the jar core walls (multipart) plus the parts the game adds in code —
  `fluid_pipe/{connection,rim_connector,rim,drain}/north.json` in the npm renderer
  (`PIPE_PARTS`), turned to each connected side; which part by the neighbour as in
  `StandardPipeFluidTransportBehaviour.getRenderedRimAttachment` (Create 6.0.10, decompiled): straight pipe →
  pipe = connection, bend → rim_connector, empty/glass/encased/non-connecting pipe → rim, pump facing it → nothing,
  other pipes/valves/pumps → rim_connector, anything else → drain (fluid capability assumed). Layer view unchanged
  (icon).
- **Copycats in 3D**: copycat blockstates point at `block/air`, the game cuts the shape out of the material's
  model. `entities/schematic/copycats.ts` — registry of shapes by block id from mod code (Create 6.0.10 `AllShapes`
  STEP_BOTTOM/TOP, CASING_3PX; Copycats+ 3.0.8 `CCShapes`: slab, byte, byte panel, half panel, layer, slice,
  corner/vertical slice, vertical step, beam, board, slope as an 8-step staircase, stairs) and materials from the
  schematic block nbt (`Material`, or `material_data.<part>.material` for multi-part Copycats+); the schematic's
  replacements apply to materials too, none — `copycat_base`. Each box face gets the material model's largest face
  texture from that side, uv by position. Layer view still shows the icon; Create: Connected copycats and the
  vanilla-like Copycats+ doors/trapdoors/fences/walls are not covered — tracked as #444.
- **Block-entity data fixes on download**: `@tfc/core/schematicBlockFixes` — rules by mod, run by
  `applyEdits` on every block after replacements. Copycats+ 3.0.8 `MigrationManager.migrateStructure` runs inside
  `StructureTemplate.load` on the schematic table: a multi-state copycat (board, byte, byte panel, half layer, slab,
  stacked/vertical half layer) with single-copycat data (`Material`) → IllegalStateException; the table has
  already taken the blank and gives nothing. Such data is dropped (copycat without material). A single Copycats+
  copycat with `id: create:copycat` would NPE in the same method — id rewritten to `copycats:copycat`. The game's
  `SchematicItem.loadSchematic` fails on such a download with exception (41,1,3) — the 7 blocks are
  `MultiStateCopycatBlock` subclasses. No library source has such data — only site replacements create it, so
  direct uploads need no addon fix.
- **Copycat materials in the file**: `applyEdits` applies the replacement map to copycat materials too
  (`replaceCopycatMaterials` in `schematicBlockFixes.ts`, same target as the 3D preview — `copycatMaterialTarget`):
  `Material`+`Item` (Create `CopycatBlockEntity`) and `material_data.<part>.material`+`consumedItem` (Copycats+
  `MaterialItemStorage`) change together; removed/air → `create:copycat_base`, item air/0; an empty item next to a
  material (part filled by the Copycats+ migration) stays empty. Create resets a copycat whose item doesn't place
  the material block; Create Schematic Checker (`NbtFunc.NBTCheck`) flags item ≠ material or count ≠ 1.
  `countBlocks` counts copycat materials, so materials found only inside copycats show up in the block list.
- **Create parts drawn by code**: builder `block-models.mjs` adds `pm` (path → model) with every `models/block/**`
  of mods in `PARTIAL_NAMESPACES` (Create: 1887 incl. 444 never referenced by blockstates; create.json ~140 →
  ~230 KB gz). Site `partialQuads(ref, turns)` (blockModels.ts) bakes one with turns around the centre;
  `entities/schematic/createParts.ts` — registry by block id from Create 6.0.10 visuals/renderers: belt
  (BeltRenderer: start/middle/end + bottom, diagonal, pulley), gearbox halves, encased shafts/chain
  drive/adjustable gearshift/speed controller/pistons (shaft), clutch/gearshift/sequenced (split halves), creative
  motor, cuckoo clock, encased fan (half + propeller), drill head, pump cog, millstone inner, crushing wheel,
  powered shaft, crafter cog, press (shaft + head), mixer (cog, pole, head), deployer (shaft, pole, pointing hand),
  encased cogs (shaftless cog + halves by top/bottom_shaft). Machines at rest (press head up, deployer retracted).
  Missing `pm` (old data) → the old look. Not drawn by code (absent from the registry): mechanical arm, steam
  engine, flywheel, hand crank, saw, water wheels, bearings, gauges, funnels/tunnels flaps — tracked as #445.
- **Chests in schematics**: vanilla and TFC chests have no block model (ChestRenderer). The item-icon registry
  `scripts/mcp/models/` handlers take an optional `block(id)` → `{ rotate: 'facing', variants(ctx) }` (`chestBlock`
  in `minecraft.mjs`: single + double halves `createDoubleBodyLeft/RightLayer`, textures `*_left`/`*_right`);
  `codeBlockModel` (index.mjs) → `codeBlock` (render.mjs) → `icons3d.blockCode` → `writeBlockModels({ codeBlock })`
  turns the quads into OBJ triangles and writes variants `facing=…,type=…` (south = y 0, ChestRenderer
  −facing.toYRot). 75 blocks; entity chest textures copied into `icons/`.
- **Library preview** (`entities/schematic/render`, via the same npm package): on save the browser draws a 480×320 webp
  (~15–20 KB) with replacements into the `preview` field (rule: ≤300k chars); old records have a «нарисовать
  превью» button.
- Library is a plain list; clicking opens a right panel: preview (draw/redraw), title and description (Markdown,
  `description` ≤ 4000 chars), edited in place, saved on blur.
