# Frontier Visual Expansion Implementation Plan

> **For agentic workers:** execute inline in the current session; no subagents. Only visual resources and reports are in scope.

**Goal:** Add the missing visual foundation for the Frontier market MVP and the already specified hiring, warehouse and builder stages without changing gameplay registration or logic.

**Architecture:** Keep generated source art under `tools/frontier-mod/art/generated/`. Export native game textures through the existing deterministic preparation script, keep future blocks/items as unregistered model resources, and produce labeled technical renders rather than claiming client verification.

**Tech Stack:** Minecraft JSON block/item models, 16×16 RGBA block/item textures, 64×64 Easy NPC villager skins, Pillow for mechanical export/contact sheets, the project's model renderer and resource checker.

## Global Constraints

- Work only in `.claude/worktrees/frontier-market-assets`; addon edits stay on `tools/` branch `feat/frontier-market-assets`.
- Match the existing Frontier/TFC style: flat pixel-art planes, few shades, oak, wrought iron, linen and restrained role colours.
- Do not add Java registration, recipes, loot, NPC behaviour or economy logic in this batch.
- Reuse TFC/Firmalife production blocks where they already provide a workplace; do not invent duplicate machines.
- Every generated source and its prompt remain under `tools/frontier-mod/art/`.

---

### Task 0: Licensed building references

**Files:**

- Create: `tools/frontier-mod/art/references/minecolonies-schematics/{LICENSE,README.md,warehouse1.nbt,builder1.nbt,citizen1.nbt,cook1.nbt}`

- [x] Save four GPL-3.0 MineColonies level-one schematics with the pinned source commit and attribution.
- [x] Keep them outside runtime resources and record that TFC/Create adaptation is still required.
- [x] Do not copy models or textures from the main MineColonies mod because its asset license is `All Rights Reserved`.

### Task 1: MVP interface and market variants

**Files:**

- Create: `tools/frontier-mod/src/main/resources/assets/frontier/textures/gui/factoria_core.png`
- Create: `tools/frontier-mod/src/main/resources/assets/frontier/textures/block/market_stall_supplier_awning.png`
- Create: `tools/frontier-mod/src/main/resources/assets/frontier/textures/block/market_stall_broker_awning.png`
- Create: `tools/frontier-mod/src/main/resources/assets/frontier/models/block/market_stall_supplier.json`
- Create: `tools/frontier-mod/src/main/resources/assets/frontier/models/block/market_stall_broker.json`

- [x] Generate original supplier/broker awning source art and a technical GUI background.
- [x] Export 16×16 awning textures and a 176×190 GUI texture.
- [x] Clone the existing stall geometry, changing only the awning texture reference.
- [x] Render both variants and inspect the GUI at native size.

### Task 2: Warehouse and construction resources

**Files:**

- Create: `tools/frontier-mod/art/generated/warehouse_rack.png`
- Create: `tools/frontier-mod/art/generated/construction_table.png`
- Create: corresponding native textures and JSON models under `src/main/resources/assets/frontier/`
- Create: item textures/models for `schematic_order`, `building_blueprint` and `courier_route`

- [x] Generate original source art using the existing Frontier block/item references.
- [x] Build an open warehouse rack and a construction drafting table from explicit JSON cuboids.
- [x] Export three transparent 16×16 item sprites and their `item/generated` models.
- [x] Add Russian and English display names without registering the future objects.
- [x] Render every model and inspect the final sprites on light and dark backgrounds.

### Task 3: Additional NPC skins

**Files:**

- Create: five concept images under `tools/frontier-mod/art/generated/`
- Modify: `tools/frontier-mod/art/prepare_assets.py`
- Create: `trader_contractor.png`, `trader_schematic.png`, `guest_job_seeker.png`, `worker_farmer.png`, `worker_artisan.png` under `textures/entity/`

- [x] Generate original concepts for contractor, schematic trader, job seeker, farmer and artisan.
- [x] Extend the existing UV assembler with distinct palettes and restrained role-specific apron/belt/satchel markings.
- [x] Export five 64×64 skins and add them to the labeled skin gallery.
- [x] Validate dimensions, alpha coverage and the unchanged villager UV layout.

### Task 4: Visual reports and verification

**Files:**

- Modify: `tools/frontier-mod/art/prompts.md`
- Create: focused render/report scripts under `tools/frontier-mod/art/`
- Create: labeled PNG galleries under `tools/frontier-mod/art/`
- Modify: `docs/state/addons.md` with the verified asset-only milestone

- [x] Run `python art/prepare_assets.py` and verify all expected native files.
- [x] Run `resources_check` for the worktree addon and require zero errors; distinguish expected unregistered-future-item warnings.
- [x] Run `model_render` for every new block/item model and attach labeled outputs to dev #398.
- [x] Render an assembled market overview plus warehouse and construction scenes; label them as technical renders, not client screenshots.
- [x] Run `./gradlew build devtestJar`, `npm run lint` and Prettier on changed applicable files.
- [x] Commit and push the addon branch, merge the addon to its `main`, commit the submodule pointer and plan/state updates, then use the project `ship` workflow.
- [x] Attach reports to #398, add a summary note to parent #269, and leave #398 open because GUI behaviour, presets, scheduling and economy remain unimplemented.
