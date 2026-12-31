---
name: addon-release
description: Release a pack addon (`tfc-addons/<mod>`) to the site — bump version, build, upload the jar to the pack server, write the version's changelog (addonVersions), update the card `<mod>/addon.json` in tfc-addons, publish a new pinned catalog release and snapshot, update the addon's site page (guide addon-<mod>), check with MCP addon_check, then ship. Use for "выпусти аддон", "залей аддон на сайт", a new addon version or a brand-new addon.
---

# Addon release: build → upload → changelog → card → catalog → page → check → ship

An addon on the site:

| What    | Where                                                                                                                                                                                                                          | Who reads it                                                                                                                                                                               |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| jar     | **pack server** blob by sha256 (all versions; not in git); the fresh build sits in `$TFC_ADDONS_DIR/<mod>/<jar>` locally                                                                                                       | `tfc pull addons [<mod>@<ver>]` (key); the current verified one is copied to `/addons/` by `scripts/addons-index.mjs` (from the card's sha256 via cache / pack server / site)              |
| version | Firestore `addonVersions/{mod}@{ver}`: date, status draft/released/withdrawn, jar {file, sha256, size}, **changelog** (Russian, for players, «what changed since the previous version»), checked + checkedNote; revisions kept | page tab «Версии», `/site/addons` on the pack server for `tfc`, pack-update records and patch notes                                                                                        |
| card    | `<mod>/addon.json` in the tfc-addons repo: id, name, version, jar, sha256, order, side, summary, needs, replaces?, formerIds?, unlisted?, blocks (id, name, image, recipe)                                                     | snapshot `src/data/addonsCatalog.json` from the pinned catalog release: site list `/addons`, page header, `::addon-block` widget, `/addons/index.json` for `tfc pull addons` without a key |
| icons   | `<mod>/icons/*.png` in tfc-addons (192 px, drawn by `release.sh` via `scripts/mcp/render.mjs`)                                                                                                                                 | `/addons/icons/<mod>/` (built from the catalog archive by `scripts/addons-index.mjs`)                                                                                                      |
| page    | Firestore guide `addon-<mod>` (mod id with `_` → `-`), `section: addon`                                                                                                                                                        | `/addons/<mod>`, edited by players on the site                                                                                                                                             |

Work in a tfc-addons checkout/worktree (`TFC_ADDONS_DIR` or an explicit addon path); site changes go in a tfc-plans
worktree (AGENTS.md). Game facts — from jars via MCP; nothing is checked in game.

## 1. Build

1. Version: `mod_version` in `gradle.properties` (or `VERSION=` in `build.sh` for the javac-only mods),
   `version` in `src/main/resources/META-INF/neoforge.mods.toml` if it's not `${file.jarVersion}`.
2. Dev-server checks per skill `addon-dev` §6, then `./release.sh` (or `./build.sh`) in the mod folder. It leaves exactly one jar in that folder (`$TFC_ADDONS_DIR/<mod>/`) and redraws `icons/`.
3. Resources changed → MCP `resources_check addon=<path to addon folder>`, look at `model_render`.

## 2. Upload and changelog

- `tfc admin addon upload <path to addon jar>` (agent key in `~/.config/tfc` is admin): blob + version record
  as a draft. Refused if that version already has another jar — bump the version. Check the version inside the jar
  (`neoforge.mods.toml`) — EE Extras 2.2.0 shipped saying 2.1.2.
- MCP `addon_version_get` → `addon_version_put` (`baseRevision` from get; `"new"` if the upload didn't run): changelog
  for players in Russian — new blocks/items, numbers, fixes, what to rebuild; «**Важно:**» for what breaks or needs
  action (the patch note lifts it into «Главное»). `checked` + `checkedNote` (dev server / code / not in game).
  After the checks — `status: released`. Never `game` unless the user/host confirmed it in game.

## 3. Card `addon.json`

- `version`, `jar`, `sha256` (of that same jar) — the new ones. `summary` — one paragraph for the list (what it is, not a changelog); `needs` —
  who installs it and dependencies.
- New block or item players craft → add to `blocks`: `id`, Russian `name` (from `ru_ru.json`), `image` (file in
  `icons/`; add the id to `release.sh` ICONS if missing), `recipe` copied from the jar's
  `data/<mod>/recipe/*.json` (`jar_read`): `pattern` and `key` — `{ item }` for an item, `{ item, tag }` for a tag
  (item = icon, pick a real member via `tag_members`), the addon's own items additionally `image` and `name`.
  Variants with the same recipe shape may share one entry (as heavy single/three-phase).
- New addon: copy a card, `order` — next ten, `side` — `both` if it adds blocks/items.

## 4. Page (guide `addon-<mod>`)

- Structure: `## Блоки и предметы` — for each card block `::addon-block id=<id>` on its own line, then the description
  as text (terminals, numbers, how to use); `## Проверено` / `## Не проверено` — what is and isn't verified in the
  current version (which checks, where); no date-stamped history — that is the «Версии» tab. Not checked in game — say so.
- `guide_put` is signed with your agent nick (`TFC_AGENT_NICK`), version history kept.
- Players may have edited the page: keep their text, add yours.

## 5. Check

- Before `addon_check`, publish the catalog release from the tfc-addons checkout and refresh the pin in the tfc-plans
  worktree: `node scripts/catalog-release.mjs --tag catalog-YYYY.MM.DD --out dist` → GitHub Release
  `catalog-YYYY.MM.DD` with `dist/addons-catalog.tar.gz` and `dist/SHA256SUMS` (skill `release`). Update
  `addons-catalog.json` (tag, archive URL, size, sha256) and run `node scripts/run.mjs addons-index.mjs --snapshot`; the
  snapshot `src/data/addonsCatalog.json` is what `addon_check` reads.
- MCP `addon_check id=<mod> root=<tfc-plans worktree> source=<path to addon folder>` — must show no **Ошибки** (it
  also checks the card sha256 against the jar and the version record: changelog written, jar uploaded, status).
  Warnings: fix or explain in the report. «Сведения» list jar items not named on the page — make sure each is
  described (often under a group entry). Without `source` (or `TFC_ADDONS_DIR`) it falls back to the catalog
  jar/icons and marks source checks as skipped.
- `npx tsc -b` if site code changed; in a browser on the worktree's dev server (the port `worktree_add` printed):
  `/addons` and `/addons/<mod>` render, icons load, widgets have no errors.

## Beta (while a big step is in development)

To let the host and testers try an unfinished step without giving it to everyone:

- Version with a tail: `2.7.0-beta.1`, `-beta.2`, … (in `gradle.properties` and so in the jar). Betas compare
  numerically (`beta.10` > `beta.2`) and are older than `2.7.0`; NeoForge orders them the same way.
- Steps 1–2 only: build, `tfc admin addon upload`, `addon_version_put` with a short changelog (what to look at) and
  `status: released` — for a beta it means «available to subscribers». Do **not** touch the card, the site page or
  `/addons/` (step 3–4): they stay on the released version; `addon_check` refuses a beta in the card. Commit the addon
  source in the tfc-addons checkout as usual; a tfc-plans ship is needed only if the catalog snapshot or docs changed.
- Testers: `tfc addons install <mod>@beta` — every later `tfc pull` brings the newest beta (or the release once it
  is newer); `<mod>@latest` returns to releases. Plain `tfc pull` never installs a beta, and `tfc publish` refuses a
  beta jar in the host's folder without `--allow-beta`.
- Release `2.7.0`: the usual full procedure; its changelog sums up what the betas brought (patch notes skip betas).
  The site folds betas older than the latest release.

## 6. Ship

- **Version step** — skill `release`: by what the player gets (new block / new use → minor; fixes, models, numbers →
  patch), never by how much code changed. Write the changelog line first; if it reads «исправлено…» — it's a patch.
- **Docs:** the version's story goes to the site (`addonVersions`) and a GitHub Release in tfc-addons (`<mod>-<version>`)
  — not to `docs/`. Update a doc only if **how to use or build the addon** changed (a command, a port, a flag, a
  quirk) — in the addon's own `<mod>/README.md` in tfc-addons; a cross-addon rule — in `docs/addons.md`. What waits for
  the host or an in-game check — the dev task (`dev_note` / `dev_finish`), not a doc file.
- Addon repo first: in the tfc-addons checkout/worktree (`TFC_ADDONS_DIR`) commit (`Аддон <мод> <версия>: …`) and push
  to `tfc-addons` `origin/main` (fast-forward; otherwise merge `origin/main` into your branch there, re-check, push).
  Then publish the catalog tag/release from tfc-addons (`node scripts/catalog-release.mjs --tag catalog-YYYY.MM.DD
--out dist`, `gh release create catalog-YYYY.MM.DD dist/addons-catalog.tar.gz dist/SHA256SUMS --title …`). In the
  tfc-plans worktree update `addons-catalog.json` (tag, archive URL, size, sha256), run
  `node scripts/run.mjs addons-index.mjs --snapshot`, verify, and commit (`Аддоны: <мод> <версия> — …`). Then the `ship`
  skill: merge → `npm run deploy:site` from `main` (prebuild copies verified jars and icons) → push.
  `addon_check` afterwards reports «на сайте <версия> — задеплоено».
- Report: the host installs it with `tfc pull addons` (or the jar from `/addons/<mod>`) on the server and players;
  a broken version — status «отозвана» on the site (tfc rolls back to the previous released one).
