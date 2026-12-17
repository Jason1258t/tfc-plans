# State: item icons

Part of [STATE.md](../STATE.md). Renderer details —
[mcp-tools.md](../mcp-tools.md#client-resources-models-textures-checks).

Icons are built by the pack server from the snapshot jars (`npm run mods` locally) and reach the site only after a
pack-server rebuild and publish.

- **3D icons.** An item with an element model gets the model itself at inventory angle as its icon
  (`scripts/mods/icons3d.mjs` → `@jason1258t/mc-item-icons` through `scripts/mcp/render.mjs`, content-hash cache), field `g` in
  `items.json`; the texture field `t` stays — multiblock and schematic cube faces use it. The view is rotated as in the
  game (mouth of a furnace on the right); if the pack server has no platform jar, Minecraft/NeoForge resources are
  downloaded (`scripts/mods/platform-assets.mjs`). A build that drew no renders keeps the existing `icons/*/render/` on
  the site. Face texture references resolve through the model's `textures` keys, with or without `#`; OBJ materials,
  palette layers and fluid textures also accept direct resource locations.
- **What is drawn how.** Model parts and default colours from code: Sophisticated Backpacks, fluid buckets (colour and
  texture from the fluid's class — `scripts/mcp/fluids.mjs`), empty TFC vessels and moulds, TFC armour without trim, IE
  tools (visible OBJ parts per their callbacks). `builtin/entity` models — chests (incl. TFC), beds, shulkers, banners,
  heads, shield, conduit, pot, Functional Storage drawers (`scripts/mcp/entityModels.mjs`). `paletted_permutations`
  atlases give TFC bookshelves, lumber, twigs, boats, water wheels and signs their wood colour. Per-mod «drawn by code»
  rules live in `mc-item-icons` (`models/`) (a registry, one module per mod; a failing handler leaves the item a texture).
- **Resource layers.** Icons read resources as the game does, first file wins: resource packs → KubeJS `assets` → mod
  jars → Minecraft/NeoForge. Both models and textures are overridden, including vanilla ones (pack KubeJS paints
  vanilla and mod buckets wooden and adds the fluid as an overlay layer). The layers come from the server snapshot
  (`resourcepacks/`, `kubejs/` — `scripts/pack.mjs`) and locally from `instance/` (`npm run mods`); a layer is a folder
  or a zip with `assets/`. Addon item images in recipe cells are not stretched to 32×96.
- **Hidden items** (`scripts/mods/visibility/`, field `h` in `items.json`; 78 in the library): 48 Create Connected
  catalysts whose required mods are not in the pack (FeatureToggle conditions — Dragons Plus, Garnished, Dye Depot…;
  5 stay visible: empty, melting, washing, smoking, haunting) and 30 TFC technical items (ore pan, poured glass, stone
  anvils…). Per-mod rules, soft failure, conditions from bytecode — no `if` on mod names in the engine.
- **Items registered by KubeJS** (`icons-kubejs/`) declare only `texture(...)` and have no model in `kubejs/assets`, so
  they stay flat, as in the game. Mod items re-skinned by `kubejs/assets` use those models (Firmalife and IE buckets
  are wooden; multi-layer buckets are drawn as the wooden base plus the fluid layer).
- **Checked by code, not in game.** Functional Storage drawers and the IE coke oven / blast furnace show the same faces
  as the game: the icon uses the item model's `display.gui`, and the drawer pose comes from FS's `ISTER` (default
  `facing=down`, `subfacing=north`, block variant plus the item rotation). In-game comparison stays #435 item 34.
- **Not ported:** IE feedthrough — a custom loader (`immersiveengineering:feedthrough`: middle block and two
  connectors); the item has no icon yet, tracked as #500.

The TFC adapter `scripts/mcp/renderer-runtime.mjs` binds resource layers, jar providers, manifest and platform assets
to one renderer context. Block-model JSON is built by `@jason1258t/mc-block-models` using that same context.
