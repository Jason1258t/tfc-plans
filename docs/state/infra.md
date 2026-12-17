# State: data builders, storage, pack server, `tfc` app

Part of [STATE.md](../STATE.md). Human docs: [pack-server.md](../pack-server.md), [tfc-app.md](../tfc-app.md).

## Repo split

- The site composes packages with npm workspaces. Source ownership and pinned submodule paths —
  [Packages](../architecture.md#packages-npm-workspaces).
- `packages/core` (`@tfc/core`) — 12 modules both the site and Node run (nbt, schematicFile + BlockFixes, datapackFiles,
  addonVersions, projection, recipeFilter, recipeRefs, liquidFuel, hash, freshness, files.config); `scripts/`, MCP and
  `cli/` never import `src/`. The pack server picks core modules from its builders copy at `packages/core/src` and falls
  back to `src/lib` for an old copy; `tfc admin rebuild --pull` runs `git pull` + `npm ci` there when
  `package-lock.json` changed.
- Worktrees: `worktree_add`/`worktree_preview` write the entry `wt-<name>` to the main `.claude/launch.json` (the app
  reads only that file); `ship`/`worktree_remove` prune entries of removed worktrees. `worktree_add` also links the
  workspace packages `@tfc/core`, `@tfc/scripts`, `@tfc/cli`, `@tfc/pack-server` to the worktree's own folders —
  otherwise the scripts of a worktree take `@tfc/core` from the main checkout and quietly check the wrong code.
  `fetchData` also takes the KubeJS
  outputs, so `npm run dev` has `kubejs.json` with `datapacks` and `snapshot`; a local `npm run kubejs` parse survives
  only with `TFC_KEEP_MODS=1`. `vite.config.ts` aliases `@tfc/pack-server` to the worktree's `server/pack-server/lib`
  (`tsconfig.app.json` — to its `.d.mts`), so edits there show in the preview; `server.fs.allow` adds the `node_modules`
  Node resolves (the main checkout's, only that folder), so Inter loads instead of a 403.
- Addons are the repo [tfc-addons](https://github.com/Jason1258t/tfc-addons) (history of `tools/` kept via
  `git subtree split`), checked out as the `tools/` submodule — every `tools/<mod>` path is unchanged. `tfc-plans-dev`:
  `worktree_add` initializes configured submodules using the main checkout's object stores; `ship` checks their
  published pointers and clean state, then updates them after merging. Cleanup releases them before removing a worktree. `addons-index` (prebuild)
  inits an empty `tools/` and stops if there are no cards (an empty list would drop addons from the site). Pack server
  builders copy: all configured submodules are synchronized and initialized recursively before `npm ci`; old plain
  folders at their paths are removed from this managed copy first.
- Workspaces `@tfc/scripts` (`scripts/`, incl. both MCP servers), `@tfc/cli`, `@tfc/pack-server` —
  own `package.json` and dependencies (adm-zip, esbuild, postject, smol-toml → scripts); site = root package
  (`react-router` declared there). Cross-package imports only as `@tfc/<package>/<module>`;
  `scripts/repo-boundaries.mjs` (`npm run boundaries`, CI, `ship` gate) checks it. Exceptions `граница-ок`: pack-server
  `worker.mjs` → scripts (the server is installed on the VPS by folder copy). `npm run lint` covers
  `cli/` and `server/` too.
- Addon release scripts use `tfc render` through `tools/render-icons.sh`. The renderer is loaded from the installed
  scripts checkout (`TFC_SCRIPTS_DIR`); `TFC_CLI` selects the CLI source entry when no current executable is installed.

## Data builders

- `npm run mods`, `serverconfig`, `kubejs`, `world`, `pack-release` on deploy, and `npm run pack -- <version
folder|zip>` — all at once with folder discovery, whitelist and `instance/sources.json`.
- Parsers are a library: input, output and cache dirs are parameters; Firestore token from a service key
  (`GOOGLE_APPLICATION_CREDENTIALS`) or `firebase login`. `npm run pack` has not been run on the host's real instance
  folder — tracked as #435.
- **No `<repo>/mods/`.** Pack jars live in the snapshot cache outside the repo (`scripts/pack-cache.mjs`:
  `~/.cache/tfc-plans/pack`, `TFC_PACK_CACHE`; jar dir `TFC_MODS_DIR`), one copy per machine for all worktrees.
  `npm run pack:fetch` mirrors the current snapshot there (deletes files not in it; jars already in an old `mods/` of
  the repo are hard-linked instead of downloaded, so that folder is safe to delete). Readers: MCP (`MODS` = cache, its
  `.cache/mcp`/`tools/`/`instance/` stay in the main checkout — `WORK` in `mcp/data.mjs`; with `TFC_MODS_DIR` set, as
  on the pack server, they sit next to the jars as before), `npm run mods`, freshness fingerprints,
  `tools/*/libs.sh|test-server.sh|build.sh`, `ee-extras` art.
- `npm run dev` never reads jars: `ensure-mods.mjs` copies missing `public/` from the main checkout, then syncs mod
  data from the pack server (`/data`), soft-failing to the old data; the whole download is capped at 60 s
  (`TFC_PACK_TIMEOUT_MS` — a slow or dead server must not hang a worktree) and staged in `public/.tfc-data-new`, so a
  timeout or a network error leaves the files as they were; a full pull without the timeout is
  `npm run pack:fetch -- --data`. `TFC_KEEP_MODS=1` = offline. Pack server address/key: env, `.env.local`, else the
  `tfc` app login (`%APPDATA%\tfc\config.json` on Windows, `~/.config/tfc/config.json` on macOS/Linux — `configDir()`
  in `cli/lib/config.mjs`).
- Guards: the library build stops if the jar dir is empty but the previous build had mods (`TFC_ALLOW_NO_MODS=1`
  bypass); `pack-release` writes nothing at 0 mods or a loss of more than half (`ALLOW_MODS_DROP=1`);
  `predeploy-check` blocks a site built without Firebase settings.
- **Pack data is published only by the pack server:** `npm run deploy:site` = `scripts/deploy-site.mjs` — site built
  with `TFC_SITE_ONLY=1`, new Hosting version from the `firebase.json` config, data roots (`scripts/data-roots.mjs`)
  carried over from the live release by hash; `firebase deploy --only hosting` is blocked
  (`ALLOW_FULL_HOSTING_DEPLOY=1`). Freshness report in site-only mode uses the live manifest.
- **Firebase CLI runs under a suitable Node** (`scripts/firebase-runtime.mjs`, wrapper `scripts/firebase.mjs`): under
  Node 26 the package buffer-equal-constant-time from the firebase-tools tree reads the removed `buffer.SlowBuffer` and
  the CLI falls. The wrapper returns the alias (`scripts/firebase-node26.cjs`), and if that is not enough it finds a
  compatible Node (20–25: `TFC_FIREBASE_NODE`, `PATH`, fnm, nvm, Homebrew) itself and runs the CLI under it.
  `npm run deploy` and `npm run deploy:rules` go through the wrapper; the firebase-tools auth module in the scripts
  (`scripts/firestore-rest.mjs`) is loaded under the same rule. `firebase login` state does not depend on the Node —
  it lives in `~/.config/configstore/firebase-tools.json`.
- Deploys serialize build → Hosting upload through a lock in the shared git directory with a private temporary dist.
  A second run refuses at the lock; `--dry-run` takes no lock; a stale lock (dead process or older than 30 min) clears
  itself. Before the build it requires `HEAD` to contain the commit in the last `commit=<sha>` release message
  (`--allow-older` to roll back); a foreign site deploy whose commit isn't in this build stops the run.
- **Only the lease holder writes a Hosting release** (`scripts/release-lease.mjs`, Firestore doc `locks/hosting-release`):
  the pack server's publish and a site deploy from any machine wait for it (up to 10 min), the holder refreshes it while
  it works and checks it right before the release; a lease of a dead process on the same machine or without renewal for
  3 min is taken over. The lock above covers worktrees of one copy on one machine, the lease — all writers anywhere.
  `--dry-run` takes neither.
- Release conflicts stay as the safety net (a lost lease, an older copy): Hosting has no conditional release, so
  `release()` in `scripts/hosting-rest.mjs` takes `base`, marks the version FINALIZED and checks the live release as the
  last request before its own, then verifies that the live release is its own. A foreign release raises
  `ReleaseConflict`, and `deploy()` / `deploy-site.mjs` rebuild on top of the **live** release (up to 5 times; their own
  earlier attempts don't count). Rebuilding on the release that merely sat before the writer's own lost the third
  writer's files.
- Mods inside jars (`META-INF/jarjar/*.jar` with `neoforge.mods.toml` and assets/data) are read like top-level jars
  (the Create Aeronautics bundle yields the `aeronautics`, `simulated`, `offroad` mods); the pack manifest still lists
  only top-level jars. Dyed symmetric sails are blocks without items (only `white_symmetric_sail` has an item model) —
  absent on purpose.

## Imported from the server

- Server config (`config/`, layer `config`; the host PC is the server): all server TOMLs, client ones not stored —
  `tfc-server.toml`, `tfc-common.toml`, `firmalife-server.toml` (greenhouse), `electroenergetics-server.toml` (24 W per
  FE/t instead of 34, heater 15 Ω instead of 45), `immersiveengineering-server.toml` (dynamo × 2 instead of 3),
  `create-server.toml`, `tfc_real_world/server.toml` (profile `DEFAULT:FULL_EQUAL_EARTH`, radius 100000×50000, spawn
  GEOGRAPHIC 45.47° / 10.94° — near Milan), `tfc_eratosthenes-server.toml`. Other configs are not stored until used
  (list — [config-listing.md](../plans/config-listing.md)); import — `npm run serverconfig -- config.zip --only <имя
файла>`. `.json5` configs are imported too (`config_get`).
- World save (`npm run world`): `tfc_calendar.dat` — month length 30 days (set by command).
- KubeJS: layer `pack` (84 scripts: 373 removals, 72 replacements, 1280 added recipes, 369 recipes in `kubejs/data`)
  and layer `world` (one script `ee_heater_crucible.js`). KubeJS removes 1325 pack recipes.

## File storage

- Package **firestore-files** (its own repo) — attachments and schematic sources in Firestore as chunks; config —
  `packages/core/src/files.config.ts` (the `files` block of `firestore.rules` is generated from it:
  `npm run rules:files`). Package **cm-live-markdown** (its own repo) — the live Markdown editor ([site.md](site.md)).
- **Attachments, dev-task files and reports are stored on the pack server** as content-addressed files
  (`<DATA_DIR>/media/files`, `server/pack-server/lib/media-storage.mjs`); lists stay with their domain (site SSE, the dev
  task response, the report list). HTTP reads use common size/SHA256 checks and a byte-limited cache; a failed read is
  retryable. Same player authorization and optional App Check as `/dev`; no separate service or port. Limits:
  `MEDIA_FILE_MAX_BYTES` (25 MiB), `MEDIA_MAX_BYTES` (5 GiB), `MIN_FREE_BYTES`. **Back up `media/` with the whole data
  directory.** The site switches storages through `src/entities/file/fileStorage` (`VITE_FILES_STORAGE=firestore` selects
  the Firestore compatibility adapter; old Firestore schematic sources stay readable; nothing migrates or is deleted
  automatically). The standalone file server and `files-migrate.mjs` are gone.
- The client-side access contract (cache, size/SHA256 checks, object URL, download) is shared code —
  `packages/core/src/fileAccess.ts`; the site wraps it (`src/entities/file/fileStorage`), Node scripts use it directly.
  Saving a file stays in the site (`fileStorage/save.ts`) — the core has no DOM.
- **Repeatable local check:** `npm run media:smoke` — raises an isolated pack server on a free port with temporary keys
  and data (`DATA_DIR` in a temp folder, tiny limits), checks access/roles, CORS, CRUD, SSE, SHA256, limits and quota,
  dev attachments, schematic sources, reports, error cases and the shared client contract (cache, retry after an error,
  slow read vs. eviction), writes a Markdown protocol (`--protocol <file>`, by default under
  `~/.cache/tfc-plans/media-smoke/`) and removes the temporary data. No Firestore, no records on the live server.
- Periodic maintenance on the VPS — systemd timers + oneshot services, the pattern and the installer —
  [server/maintenance/README.md](../../server/maintenance/README.md). `tfc-visits-cleanup.timer`: daily 02:00 UTC
  (+ jitter, persistent catch-up), removes expired `visits` (200 per batch, ≤ 2000 per run), keeps `visitDays`; no
  pack-server restart.

## Pack server

- Stores the pack as snapshots — files by sha256 (identical jar once), snapshot = path list, current snapshot and
  rollback; keys `player`/`admin` (stored hashed, first admin key created by `install.sh`), path whitelist, bans on
  `server.properties`, player lists/data, logs. Node without deps, systemd + Caddy (Caddy
  blocks in `conf.d/`).
- Installed at `https://tfc-pack.duckdns.org:28788` (VPS Ubuntu 24.04, 1 core, 2 GB RAM, 30 GB; SSH from Mac —
  `ssh tfc`, root). Code — `/opt/tfc-server` (tfc-server clone), service `tfc-pack` (127.0.0.1:8788), data
  `/var/lib/tfc-pack`, settings `/etc/tfc-pack.env`. HTTPS — Caddy on **28788** with a DuckDNS DNS cert (token
  `/etc/tfc-pack/duckdns.token`, root only). Firebase service key — `/etc/tfc-pack/firebase-sa.json` (root:tfcpack
  640): Firestore reads and the Hosting release list. The host holds an admin key; the agent key `claude-agent`
  (admin) lives in `~/.config/tfc/config.json` on the Mac, never printed (the older `claude` key is revoked; host and
  Jason hold distinct admin keys on the VPS).
- **Foreign services on the machine — don't touch:** Telegram proxy (Docker, 443), Xray (6080, 6443, 6444, 8080; 8443
  reserved for Xray), a bot, raven-subscribe (47291), ufw rule on 6000. New ports only after `ss -tulnp`,
  `ufw status`, root command history.
- **Build and publish on the server:** after the current snapshot changes and on `POST /admin/rebuild` the server
  builds site data with its own repo copy (`/var/lib/tfc-pack/repo`, `git pull` on request), peak memory ~0.8 GB at
  `BUILD_HEAP_MB=640` (no swap). Publish — Hosting only changed files, `config`, `packUpdates`; **dry-run by default**
  (`AUTO_PUBLISH=dry-run`), the VPS runs `AUTO_PUBLISH=live` (user's decision), and `live` builds pull fresh code
  first; a real publish is `POST /admin/publish {"dryRun": false}` / `tfc admin publish`.
- **Publish guard:** a build without renders keeps `icons/*/render/` on the site; > 300 removals need `allowRemovals`
  (`tfc admin publish --live --allow-removals`). Firestore cannot store nested arrays (seen with `createentitycontrol-common.toml`, `blocks_limit`) — `toValue`
  writes inner arrays as `{ __array }`.
- 3D icons: the renderer is pure Node; the worker sets `TFC_MODS_DIR` to the snapshot's `mods/` before importing
  builders; without a NeoForge platform jar the build downloads `client.jar` + Mojang mappings and the NeoForge
  universal jar (`scripts/mods/platform-assets.mjs`, `<DATA>/cache/platform/`; dye colours read from the obfuscated
  class via mappings — identical to the platform jar). `.build.json` has `render` stats. AdmZip read whole jars into
  memory in visibility/multiblocks/manifest (OOM at 640 MB) → `scripts/mods/zipfile.mjs` (offset reads). VPS renders:
  cold ~3 min, then ~45 s from cache.
- Firestore requests refresh both token caches after a 401 and retry once, preserving the URL, body and revision
  preconditions; concurrent requests share token acquisition, and a late 401 cannot invalidate a newer token.
- Shutdown drains accepted jobs and rejects new ones; systemd uses `KillMode=mixed` / `TimeoutStopSec=infinity`.
- Mod data on the site comes from the server (see «No `<repo>/mods/`» above); `npm run pack:fetch` — pack jars from
  the server into the snapshot cache.

## `tfc` app

State of the program — [cli.md](cli.md).

## Agent config edits

MCP `config_propose` (key, type, range and layer check via `config_get`) → Firestore `configChanges` → pack server
`/admin/changes` → `tfc admin changes [pull|reject]`: edits only the key's value in all TOML copies (`config/`,
`defaultconfigs/` of the game folder and `--server-dir`; `serverconfig/` and `<world>/serverconfig/`), backup for
`tfc undo`, per-key result reported back (`config_changes`); JSON5 configs are not edited. Checked only on temp folders so far — the first run on the host's
real folder is the host's check, #435.

## Manual addons and staging over pull

- Card flag `manual: true`: visible on the site and in `tfc addons`, installed only by name, plain pull keeps and
  updates an installed one, `tfc addons remove`, not uploaded by `tfc publish` unless already in the snapshot. Old
  clients: server gates it behind `/site/addons?v=2`, `index.json` omits it (old no-key clients read it). Used by
  `debug-tools-mod`; `destroy_extras`/`destroy_bridge` dropped it — regular addons since Destroy Extras 0.8.1.
- Staging: `tfc admin updates subscribe|unsubscribe|subscribed`, client-only state in `.tfc/state.json` (`staging`,
  `stagingPaths`, `stagingDrop`), logic in `cli/lib/staging.mjs`. `tfc pull` plans against a virtual snapshot (current
  - updates), so regular files keep updating and unsubscribing is just the next plain plan. Update wins over the pack
    and addons; old jars dropped by name, by mod id once on disk. `tfc publish` keeps server versions for staged paths.
- `tfc admin propose`: `--jar`, `--datapack`, auto `remove` of old jars (`--keep-old`). Server: update field
  `datapacks`, `confirmDatapackItems` shared with `changeDatapacks`, approve confirms in the same snapshot
  (`options.datapacks`), activates before writing the status (`activate`, base = parent), stores `parent`. Old records
  work unchanged.
- `--replace-datapack`: swaps a pinned pack for its card version in one approval; update field
  `datapacks[].replaces` = pinned sha256/contentHash/revision, rechecked at propose and approve, `--force` doesn't
  bypass it, `tfc datapacks confirm` refuses it. Overlaps ignore the replaced version. Staging keeps the pack pinned
  with the new ZIP.

## Proposed pack updates

- Server `lib/updates.mjs` + `/admin/updates` (create, list, approve → snapshot = current + files − remove, made
  current with the site build job; reject); author can't approve (403); paths changed in the pack since the proposal
  → 409 `conflicts` (`--force`); another version of an update's mod jar added since the proposal → 409 `jarConflicts`,
  not forceable (approve would leave two versions of a mod). `GET` returns both for pending updates.
- `tfc admin updates` lists pending only (`--rejected`, `--approved`); `approve all` checks the whole batch first and
  refuses `--force`. Rejected updates stay listed without the five-record history limit and can be pulled explicitly
  by ID; bulk pull accepts pending updates only. Reject/approve without an interactive terminal require `--yes` and
  fail visibly instead of silently keeping pending status; reject verifies the server response; named pull retains
  rejected status.
- CLI: `tfc admin propose <dir>`, `tfc admin updates [pull|approve|reject]`; pull writes into the game folder (backup
  for `tfc undo`) and `mods|config|defaultconfigs|kubejs` of the server dir; approve marks the host's state in sync
  (next `publish` — nothing to upload). Direct snapshot edits by the agent — intentionally not provided (user's call).

## Pack patches

- `pack-patches/l10n/`: translation of Chinese strings in pack KubeJS scripts. `apply.py <game folder>` re-applies
  onto a newer pack (every replacement must match exactly once); ready files next to it. A scan of all jars + configs
  for CJK: outside the patched scripts, Chinese remains in zh_cn lang/manuals, logs, config comments and two mods
  with hardcoded chat text — tracked as #443.

### How to test the server and the CLI without production

- **Pack server + CLI end to end** — a local pack server on a temp data dir plus a Firestore stub: `SITE_DOCS_URL`
  points the server at the stub, a fake service key with a local `token_uri` gives tokens. Covers propose / pull / undo /
  approve / conflicts / staging; no production write, no Firestore reads.
- **Hosting publish logic** — a fake Hosting API behind `TFC_HOSTING_API` (`hosting-rest.mjs`): release conflicts,
  rebuild retries, files carried over by hash; several writers at once show what the lease prevents (the lease document
  itself is created in Firestore and deleted after — `TFC_RELEASE_LEASE_DOC` points it at a test id).
- **Pack patches** — `node --check` on every patched script, then `apply.py` on a fresh snapshot copy: each
  replacement must match exactly once.

## Dev tracker

Dev tasks live in SQLite in the pack server (`lib/dev.mjs`, `/dev/…`, `node:sqlite`, daily backup). Site page
«Разработка» (`/dev`, `src/pages/dev`) with edits (Firebase ID token checked on the server, helper in
`pack-server/lib/firebase-auth.mjs`); MCP `tfc-plans-dev` `dev_*`. AGENTS.md and skills log work there.

**Players' reports on the pack server:** `tfc report` uploads (`POST /site/reports`, unchanged for the CLI) go to
`<DATA_DIR>/reports.db` + `<DATA_DIR>/reports/<sha256>` (`lib/reports.mjs`) instead of Firestore; reads —
`GET /reports[?kind=]`, `GET|DELETE /reports/:id`, `GET /reports/:id/content`, same auth and CORS as `/dev`;
25 MB/report, 5 GB total (`REPORTS_MAX_BYTES`). An admin key may pass `id`/`createdAt`/`author`/`sha256` in
`X-Report` — ids survive (`tfc-report:<id>`, `/dev?report=<id>`). Site report tabs and MCP `reports_list`/`report_get`
read the pack server (0 Firestore reads).

**Dev attachments on the pack server:** table `files` in `dev.db` + `<DATA_DIR>/dev-files/<sha256>`
(`lib/dev-files.mjs`), routes `/dev/tasks/:id/files`, `/dev/files/:id[/content]`, same auth as `/dev`; SHA256 checked
while streaming, 50 MB/file, 5 GB total, extension allowlist, download-only serving, upload/delete log notes, cascade
on task delete. Site `/dev` uploads and shows them through the pack server (no Firestore); MCP `dev_file_get` /
`dev_file_put`.

## Multi-agent setup

`AGENTS.md` (root + `src/`, `packages/core/`, `scripts/`, `scripts/mcp/`, `cli/`, `server/`, `tools/`) is the source
of truth; every `CLAUDE.md` is `@AGENTS.md` + Claude-only notes (root). Skills stay in `.claude/skills/`;
`.agents/skills` is a symlink to the same folder for Codex and others. MCP signs writes with `TFC_AGENT_NICK`, else
the detected harness (`Claude`, `Kimi`…), else `Агент?`. Per-agent setup — [docs/agents.md](../agents.md).

- Claude Code: loads nested `@AGENTS.md` imports.
- DeepSeek Harness (DSH): both MCP servers (`tfc-pack-read`, `tfc-pack-write`) connect through the DSH profile patch;
  tools appear as `mcp__tfc-pack-read__*` / `mcp__tfc-pack-write__*`.
- OpenCode: `opencode.json` in the repo root (`mcp.servers`, relative `node scripts/mcp/server-read.mjs` and
  `server-write.mjs`, nick `OpenCode`); only `opencode.json(c)` / `.opencode/opencode.json(c)` count, found from the
  session directory up to `/` (a gitignored `.opencode.local.json` is never read). Known limit: a relative command
  resolves from the session directory, so a session started in a subfolder (`tools/…`) needs the global config with
  absolute paths.
- Codex, Gemini CLI, Cursor: not set up — accepted: each is configured when someone starts using it; the shapes
  are in [agents.md](../agents.md).

## Autonomous OpenCode Worker

The autonomous worker is a separate project — its own repository
[opencode-worker](https://github.com/Jason1258t/opencode-worker) (Node 24, built-in SQLite, no runtime dependencies):
its own queue and project clone on `home-server`, separate from Minecraft Stand. Installation clones that repository —
`OCW_WORKER_REPO` (default `https://github.com/Jason1258t/opencode-worker.git`). Worker source code and its CI live
only in that repository; this repository keeps the pack server, site and MCP sides of the API contracts.

Installation and update, the `ocw` CLI and HTTP API, attempts, journals and diagnostics, retries and network waits,
resource limits, the OpenCode proxy, the NVIDIA model tiers, advisor-led delegation and the colocated-stand task setup
— [worker operations](https://github.com/Jason1258t/opencode-worker/blob/main/README.md) (the README of the worker repository).

Provider contract (#670): provider calls go only through the provider contract (`providers.mjs`) — a registry of
providers (`register`, `listProviders`, `getProvider`) and the NVIDIA adapter over `model.mjs`. All calls to
`integrate.api.nvidia.com` are concentrated in the adapter. Model key is the triple `provider::subprovider::model`
(NVIDIA: `nvidia::<модель>`); old `provider:model` records are still read. A telemetry hook (`onTelemetry`,
`emitTelemetry`) reports every physical call to a model (start, end, tokens, error, Retry-After) per spec `doc:118`;
with no subscribers it only declares and emits the event, storing nothing (storage — task #672). FreeLLMAPI (#671)
is registered in the provider registry as the second provider: the gateway (провайдер за спиной FreeLLMAPI) is a
subprovider. Each catalogue model carries `subprovider` (id шлюза, через который она идёт) and `key` in the form
`freellmapi::<шлюз>::<модель>`; неизвестный маршрут не получает выдуманного subprovider. Снимок воркера содержит
`freellmapi.gateways[]` (id, название, доступность, причина, модели, `quotaPoolId`, лимиты) и `subprovider` у моделей.
Проверка доступности и квота ведётся по паре «шлюз + модель»; причина недоступности отличает исчерпание лимита от сбоя.
Подборщик моделей учитывает подпровайдера: недоступный/исчерпавший квоту шлюз откладывает модель за доступные аналоги
того же тира; текущий выбор и тир слота не меняются. Управление шлюзами — не через API воркера (хозяин настраивает на
стороне FreeLLMAPI), единый ключ с `GET /v1/usage` не читается. Ollama (#662) не в этой стадии. Worker behaviour
(model selection, tiers, fallback, snapshot) для NVIDIA unchanged.

The tracker carries `workerMayTake` (default true) through site, MCP and worker adapters. Before selecting a
blocked queued task, the worker calls `prepareDependencies`, reloads the full queue and imports the inserted cards.
The TFC server performs the insertion atomically through `POST /dev/tasks/:id/prepare`; busy/forbidden/dropped/missing
predecessors, incompatible assignment/project or cycles leave the entire queue unchanged. Preparation never claims
work. Ordinary start still checks prerequisites, permission, ownership and queue generation. The shared native
SQLite/Supabase/TFC contract is [TaskService v1](../plans/ocw-784-task-service-contract.md).

## Реестр инстансов и адресация задач (#680)

В конфиге OCW сервера (`server/ocw-server/lib/config.mjs`) заведен реестр инстансов `OCW_INSTANCES` — массив объектов:
`id`, `name`, `role` (`primary`/`test`), `provider`, `modelPolicy`, `maxConcurrentTasks`. Валидация при старте:
уникальные `id`, ровно один основной (`primary`), `maxConcurrentTasks` целое >= 1. Без реестра читается как один
основной инстанс NVIDIA. Невалидный реестр не позволяет серверу стартовать (`INVALID_INSTANCES`).

Живой снимок воркера (`PUT /dev/worker`) публикует `instances[]` — для каждого инстанса: `id`, `имя`, `роль`,
`провайдер`, `статус` (`idle`/`busy`/`paused`/`offline`), `current` (текущая задача), `queueLen` (длина очереди).
Старые снимки без `instances` читаются без изменений (совместимость клиентов); сайт показывает список инстансов
только если он есть в снимке.

Задачу можно адресовать инстансу через поле `executor` (TaskService v1 / TFC dev tracker). При `claim` адресованная
задача достаётся только Named инстансу (`instanceId` или имя ключа совпадает с `executor` задачи), и запись в журнале
называет инстанс. Неадресованные задачи берёт основной инстанс; тестовый инстанс такие не берёт — решение самого
воркера, сервер лишь обеспечивает адресацию. `prepareDependencies` проверяет `project`/`executor` permissions для
всей цепочки: несовместимая адресация (чужой инстанс/проект, занятый предшественник, `workerMayTake=false`) блокирует
всю операцию без перестановки очереди.

Примечания из уточнения Jason (doc:118): worker-specific реестр/снимок/управление принадлежат независимому OCW
server (#760), отдельно от pack server. `executorId` и модель политики раздельны; явная адресация сохраняется, выбор из
разрешённых конфигураций делает #763. Gate #759 обязателен при выдаче/claim. Не переносить игровые функции в OCW.

## Тестовые исполнители (#681)

Тестовые инстансы (роль `test` в реестре `OCW_INSTANCES`) стартуют параллельно с основным и не мешают ему:
берут только адресованные им задачи, имеют свой worktree и ветку, лимиты через тот же systemd-контейнер
(`executor.mjs`, общий бюджет памяти с `resources.mjs`; основной имеет приоритет). Конфигурация инстанса
— провайдер, политика моделей и тиров, агент — задаётся в реестре (#680).

- Выдача по оценочному тиру модели инстанса: тир A и выше — обычнаяリリースная стадия (проверки, слияние
  в main, деплой сайта); ниже A (B, C) — публикация ветки, отчёт в журнале задачи, задача в «Проверке»;
  автоматический выпуск не выполняется. Модель без измеренного тира — unverified, выпуск не повышается по
  тиру слота.
- Данные о работе собираются как у основного — токены, время, шаги, сессии — с признаком инстанса
  (роль, провайдер, модель) для сравнения. В снимке воркера (`PUT /dev/worker`) — `instances[]` с `id`,
  `роль`, `провайдер`, `статус` (`idle`/`busy`/`paused`/`offline`), `current`.
- Управление: `ocw instance <enable|disable|pause|resume> <id>` и `POST /instances/:id/<enable|disable|pause|resume>`
  API воркера. Состояние (пауза/выключение) сохраняется и восстанавливается после перезапуска службы.

Ограниченный эксперимент для измерения конфигурации, не арена. Метрики маркируются config/harness/version и
считаются по одинаковым task buckets (doc:118).

The dev tracker sits behind an interface: the worker has `tracker-client.mjs` (the contract) and
`tracker-tfc-plans.mjs` (the adapter over the HTTP API of this project's server) — another tracker means another
adapter, not a change of the worker core.

Each dev task carries a `project` field naming the repository it belongs to; the worker picks the project from the
task card (not only from the shared `pullProject`). A task whose project is `opencode-worker` is executed in that
repository: its own clone, worktree and branch, its own checks (contracts, smoke, distribution check) and release
stage without `tsc` and without site deploy. Tasks for `tfc-plans` keep the previous flow (lint, prettier, `tsc`,
`deploy:site`). Until this is proven end-to-end and a release is installed, worker code tasks are run by the
interactive agent, not the queue, and dependent worker-code tasks are not enqueued.

Starting a queued task as `OCWorker` can transfer the legacy `OpenCode` assignment only with `queueClaim: {id,
generation}` in `POST /dev/tasks/:id/start`: the current queue generation must match, and that queue-id/dev-id
pair must appear in a worker snapshot published within two minutes by the same admin/worker key. Site login,
player keys, stale queue generations and another agent's `doing` task do not authorize this transition. The worker
keeps its `OCWorker` signature in the resulting task and journal.

Integration points: the queue is the dev tracker's (status `queued` «В очереди воркера»; UI, live snapshot and
session transcripts — [site tasks](site-tasks.md#dev-section-improvements)); agents read attempts and logs through
the MCP tools `worker_diagnose`, `worker_logs`, `worker_control` ([mcp-dev](../mcp-dev.md)); live stand access goes
through the sender bridge ([stand operations](../stand-operations.md#sdk-profile-and-installed-paths)).

### GitHub access

The worker uses a separate writable deploy key for each repository. The complete alias configuration, the rule to
append blocks without replacing `agent/.ssh/config`, and the SSH/dry-run write checks live in
[worker operations — GitHub access](https://github.com/Jason1258t/opencode-worker/blob/main/README.md#доступ-к-github).
The worker repository's public deploy key can be inspected with `gh api repos/Jason1258t/opencode-worker/keys`;
private keys never enter Git.
