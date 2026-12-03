# State: Datapacks, scripts and recipe editing

Part of [STATE.md](../STATE.md); [site topic index](site.md). UI labels are quoted in Russian as they appear in the code.

## Concrete washing templates

- The recipe catalogue includes Create's 16 runtime-generated vanilla concrete washing recipes. The builder reads
  the powder → hardened block relations from the current Minecraft client bytecode using official class mappings,
  checks Create's runtime generator and preserves its recipe ids; no colour list is hardcoded. They are searchable
  by concrete name/id and `create:splashing`, usable as datapack templates and labelled «создаётся при запуске».
- Limitation: only vanilla concrete washing is reconstructed; other runtime recipes (including Create wood cutting
  and modded concrete powder registrations) are not — tracked as #441. Ordinary JSON recipes retain priority
  over the generated layer; the KubeJS merge/filter logic applies to it.
- The file editor validates paths before saving: recipes require `.json` and the 1.21.1 `recipe/` directory; invalid
  paths get a specific warning in the pack's file list.

## Datapacks, KubeJS scripts, recipes, tags

- **Datapacks**: template / replace / remove recipes, arbitrary files, zip, «К задаче», «Сохранить как файл» (zip
  in Documents without a task, replaces a file with the same name), checks (stale source, missing items, **«KubeJS
  удалит»**), export as a KubeJS script. «Ставить в мир» flag (`install`, «в мир» badge) — for the `tfc` app; test
  packs are not flagged. Files are built by `packages/core/src/datapackFiles.ts`, shared with Node.
- **KubeJS scripts** (`kubejsScripts`, list under datapacks): file name, text, «Ставить на сервер»; edit, download,
  delete; the «KubeJS удалит» builder saves a script via «На сайт». Installed by `tfc pull kubejs` (datapacks —
  `tfc pull datapacks`, schematics — `tfc pull schematics`). Schematic replacements and shape — shared module
  `packages/core/src/schematicFile.ts`.
- **Recipes**: full catalogue without limit, statuses including KubeJS, **builder** to work around removals.
- **Tags**: members by mod and KubeJS, search by id and content, datapack edit editor (add / remove / replace).
  Tag kind is a coloured label (items / blocks / fluids / entities); same id in another kind links to it. Datapack
  check warns when a recipe references a tag absent from items and fluids (block tag or non-existent) — the slot
  would be empty in game.
- Install selector: datapack cards on `/datapacks` have a three-way `Segmented` selector («Не ставить / В мир /
  В сборку», `installTarget: 'world' | 'pack'` with `install: boolean` kept for backward compatibility). When set
  to «В сборку», `tfc pull` installs the ZIP directly from the site card into `kubejs/data/tfc-plans-<id>.zip`
  without requiring a selected world or separate `confirm`, and cleans up matching world duplicates.
- The «Куда ставить датапак» switch follows the published snapshot: a card in `kubejs.json` → `datapacks` shows
  «В сборку», locked, with a `tfc datapacks unconfirm <id>` hint; published `kubejs.json.datapacks` supplies
  path/hash/confirmer without Firestore reads; a later card edit leaves the pinned version active and the UI
  explains retesting through `tfc datapacks unconfirm`. The value is derived on render; the card's
  `install`/`installTarget` are not written. Labels follow the published snapshot and can lag the server's build
  queue — the site learns of a confirm only after pack data is published.
- Shared datapack validation rejects empty/dot/parent path segments before export/write, matching CLI delivery; an
  own block-tag does not hide a missing item/fluid-tag warning in the recipe editor. MCP uses the same path
  validation and tag-kind rule.
