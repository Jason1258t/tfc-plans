# State: item icons

Part of [STATE.md](../STATE.md). Renderer details — [mcp.md](../mcp.md#client-resources-models-textures-checks).

Icons are built by the pack server from the snapshot jars (`npm run mods` locally) and reach the site only after a
pack-server rebuild and publish.

- **3D icons.** An item with an element model gets the model itself at inventory angle as its icon
  (`scripts/mods/icons3d.mjs` → shared generator `scripts/mcp/render.mjs`, content-hash cache), field `g` in
  `items.json`; the texture field `t` stays — multiblock and schematic cube faces use it. The view is rotated as in the
  game (mouth of a furnace on the right); if the pack server has no platform jar, Minecraft/NeoForge resources are
  downloaded (`scripts/mods/platform-assets.mjs`). A build that drew no renders keeps the existing `icons/*/render/` on
  the site.
- **What is drawn how.** Model parts and default colours from code: Sophisticated Backpacks, fluid buckets (colour and
  texture from the fluid's class — `scripts/mcp/fluids.mjs`), empty TFC vessels and moulds, TFC armour without trim, IE
  tools (visible OBJ parts per their callbacks). `builtin/entity` models — chests (incl. TFC), beds, shulkers, banners,
  heads, shield, conduit, pot, Functional Storage drawers (`scripts/mcp/entityModels.mjs`). `paletted_permutations`
  atlases give TFC bookshelves, lumber, twigs, boats, water wheels and signs their wood colour. Per-mod «drawn by code»
  rules live in `scripts/mcp/models/` (a registry, one module per mod; a failing handler leaves the item a texture).
- **Overrides.** Vanilla textures overridden by mods (`assets/minecraft/textures` in TFC, Firmalife, Cold Sweat —
  leather, dyes, mutton, compass, smithing templates, corals) win over `client.jar`, as in the game; vanilla **models**
  are not overridden. Addon item images in recipe cells are not stretched to 32×96.
- **Hidden items** (`scripts/mods/visibility/`, field `h` in `items.json`; 78 in the library): 48 Create Connected
  catalysts whose required mods are not in the pack (FeatureToggle conditions — Dragons Plus, Garnished, Dye Depot…;
  5 stay visible: empty, melting, washing, smoking, haunting) and 30 TFC technical items (ore pan, poured glass, stone
  anvils…). Per-mod rules, soft failure, conditions from bytecode — no `if` on mod names in the engine.
- **KubeJS items** (`icons-kubejs/`) are flat textures: models from `kubejs/assets` and resource packs are not used for
  site icons, although MCP `model_render` reads them (Firmalife buckets are wooden in the game, plain on the site) —
  tracked as #447.
- **Known to differ from the game** — tracked as #447: Functional Storage drawers drawn by code lie «on their side»
  (front vertical); the front of the IE coke oven and blast furnace is not visible in the icon (the OBJ front face
  points south). IE feedthrough is not ported.
