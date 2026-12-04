# State: data builders, storage, pack server, `tfc` app

Part of [STATE.md](../STATE.md). Human docs: [pack-server.md](../pack-server.md), [tfc-app.md](../tfc-app.md).

## Repo split

- One repo with packages (npm workspaces); addons (`tools/`) are their own repo.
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
  `worktree_add` inits it (objects from `.git/modules/tools` of the main folder), `ship` refuses a pointer not on
  tfc-addons `origin/main` or dirty/unpushed `tools/`, updates `tools/` in the main folder after the merge;
  `ship`/`worktree_remove` deinit the submodule first (git can't remove a worktree with one). `addons-index` (prebuild)
  inits an empty `tools/` and stops if there are no cards (an empty list would drop addons from the site). Pack server
  builders copy: `git submodule update --init --depth 1 tools` after pull (an old plain `tools/` folder is removed
  first).
- Workspaces `@tfc/scripts` (`scripts/`, incl. both MCP servers), `@tfc/cli`, `@tfc/pack-server` —
  own `package.json` and dependencies (adm-zip, esbuild, postject, smol-toml → scripts); site = root package
  (`react-router` declared there). Cross-package imports only as `@tfc/<package>/<module>`;
  `scripts/repo-boundaries.mjs` (`npm run boundaries`, CI, `ship` gate) checks it. Exceptions `граница-ок`: pack-server
  `worker.mjs` → scripts (the server is installed on the VPS by folder copy). `npm run lint` covers
  `cli/` and `server/` too.
- Cross-repo left: addon `release.sh` calls tfc-plans `scripts/mcp/render.mjs` — accepted for now: the addon repo is
  not self-contained until render is a `tfc` command.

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
  `ssh tfc`, root). Code — `/opt/tfc-plans` (git clone), service `tfc-pack` (127.0.0.1:8788), data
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
- DeepSeek Harness (DSH): both MCP servers (`tfc-pack`, `tfc-plans-dev`) connect through the DSH profile patch; tools
  appear as `mcp__tfc-pack__*`.
- OpenCode: `opencode.json` in the repo root (`mcp.servers`, relative `node scripts/mcp/server.mjs`, nick `OpenCode`);
  only `opencode.json(c)` / `.opencode/opencode.json(c)` count, found from the session directory up to `/` (a
  gitignored `.opencode.local.json` is never read). Known limit: a relative command resolves from the session
  directory, so a session started in a subfolder (`tools/…`) needs the global config with absolute paths.
- Codex, Gemini CLI, Cursor: not set up — accepted: each is configured when someone starts using it; the shapes
  are in [agents.md](../agents.md).

## Autonomous OpenCode Worker

The independent worker lives in `server/opencode-worker/` (Node 24, built-in SQLite, no runtime dependencies).
It has its own queue and clone on `test1a`, separate from Minecraft Stand. User `ocworker`, code
`/opt/opencode-worker`, tools `/opt/ocw-tools`, state `/var/lib/ocworker/control`, home
`/var/lib/ocworker/agent`, clone `/var/lib/ocworker/projects/tfc-plans`. User service `ocw` owns HTTP and resource
monitoring; each attempt has a separate `ocw-*.service` in `ocw.slice`. User-manager delegation includes I/O.

CLI `ocw` and authenticated loopback HTTP on port 8790 expose add/list/current/logs/cancel/retry/history/status,
resource status and pause/resume. Task input is the existing copied `Dev-задача #… — dev_get id=… — URL` text;
localhost URLs are references, never network destinations. Until a provider credential exists, execution is blocked
while enqueue and cancellation remain available. Agent sessions use the project's standard skills including ship
and site deployment. Missing deployment tools/access produce a linked dev task naming the source commit/artifact,
destination, commands and verification; an error or blocker the agent cannot resolve within the task produces a
linked fix dev task the same way. Cancellation stops the entire process cgroup, archives changes and commits,
then removes its worktree. See [worker operations](../../server/opencode-worker/README.md) for installation,
configuration, exact API and resource thresholds.

Each attempt keeps its own immutable result (the first finalization wins) and the task result points at the
current attempt, so a cancelled attempt never shows an older result. Finalization reasons are unified:
`completed`, `failed`, `cancelled`, `timeout`, `idle`, `memory` (OOM or memory protection) and `start-failure`.
Each attempt has a stage journal, a tool history and the systemd journal (the `journal`/`tools`/`system` streams
of `ocw logs` and MCP `worker_logs`, read with a byte cursor); `ocw diagnose ID` shows all attempts, the last
useful step, the active command, artifacts, the dev task state and worktrees; `ocw diff`, `export` and
`restore` cover diffs, artifact export and restoring a cancelled worktree from its archive. Agents get the same
data through the MCP tools `worker_diagnose`, `worker_logs` and `worker_control` (the dev MCP falls back to the
published snapshot when the worker API is unreachable). Repeating one failed step without progress is detected:
the attempt is finalized, a `loop.json` snapshot is saved, the owner gets a tracker notice, automatic retries
stop and the next retry needs `--force`. A network failure never drops the task: before the agent starts it
retries as a fresh attempt (DNS included — the cause code is also read out of the message text); after the agent
started the next attempt continues the same session in the same worktree (like `retry --resume`), spending an
attempt within `maxAttempts` under the same loop guard.
The queue itself lives in the dev tracker: a dev task in status `queued` («В очереди воркера», assignee — the
worker nick) waits for the worker; the site's task dialog puts tasks in and out of the queue («Передать
воркеру»), and the «Очередь воркера» tab shows the queue in execution order with ↑/↓ re-sorting (`queued_at`,
`POST /dev/queue`). The worker pulls queued tasks itself (the tracker is the source of truth; sync every
`trackerPollMs`, project — `pullProject`, default the `workflowRepo` one, in queue order) and reports back:
launch marks `doing`, removal from the queue and a failure
before the agent started return the task to `todo` with a journal note, a failure or cancel after the agent
started leaves the status with a journal note only. `ocw add` marks through the tracker first (a refusal, e.g.
a task already being worked on, rejects the enqueue); `retry` re-queues through the tracker too (the worker's
own `doing` task is returned to `todo` first).
The worker also publishes a live snapshot to the build server (`PUT /dev/worker`, stored in the tracker SQLite):
the current task with attempt progress (`progress.json` — session, tokens from `step-finish`, tool calls),
waiting entries, recent attempts, resources and pause. The «Очередь воркера» tab and the task dialog read it
from the build server; the site never reaches the worker directly.
Session messages go on demand through the same server (`lib/dev-session.mjs`): the daemon holds one SSE to it
(`GET /dev/worker/stream` — who watches a task, «give me the log» requests; keepalive 20 s, reconnect with backoff,
unsubscribe debounce `sessionUnsubscribeMs`) and posts batches up (`POST /dev/worker/session`); `runner.mjs` adds no
network — it writes `session.jsonl` next to `progress.json` (assistant text, tool calls with a title, after
`redact()`). When an attempt ends — any outcome; the daemon does it, since on cancel or kill the runner cannot — it
uploads the final transcript once (tail ≤ 200 KiB); it is stored in the tracker (`worker_sessions` in `dev.db`) and
read without the worker. The site reads `GET /dev/session?task=…` as a fetch stream with the normal Authorization
header (`subscribeEvents` in `src/shared/api`). The current-task card in «Очередь воркера» holds the live
subscription while mounted; «Свежий лог» requests the last 256 KiB of `output.log` from the worker (request id +
60 s TTL). Saved transcripts are fetched on demand from attempt rows in the panel's history, without a live
subscription. Panel behaviour is described in [site tasks](site-tasks.md#dev-section-improvements).
The worker publish and channel addresses accept admin/worker keys only.
The worker prompt identifies the actual host and the colocated master-owned Minecraft Stand. The independent SDK
source clone is `/var/lib/ocworker/agent/projects/minecraft-stand`, selectable as project `minecraft-stand`.
Live stand access from the dedicated user goes through a **sender bridge** — a service of the queue owner with its own
socket and a token for `ocworker`; the worker gets no master/root/SSH rights and no access to the worker's socket, CAS
or results, and sees only the jobs it created. The bridge is implemented in the SDK release 0.11.0 and pinned by
`@tfc/scripts`; its deployment on `test1a` belongs to the owner of the installation (the worker there is still 0.9.0
and must be updated to 0.11.0 first). Code and fixture checks do not imply live acceptance.
OpenCode may use a per-process HTTP CONNECT proxy from the protected `worker.env` (`HTTP_PROXY`, `HTTPS_PROXY`,
`NO_PROXY`). Queue management and the host keep their normal routing. Proxy credentials are redacted from attempt
logs. The worker model comes from the current NVIDIA catalog: an available model is chosen and confirmed by a
control request, a model missing from the catalog is replaced (`auto`) or reported (`manual`), and an unreachable
catalog leaves the existing setting untouched. The choice is shown by `ocw model` and refreshed by `ocw model
--check`; the key comes from `NVIDIA_API_KEY` or the OpenCode credentials and never reaches the logs.
Explicit `ocw retry ID --resume` reuses the previous attempt's OpenCode session, worktree and branch after
validation; ordinary retry creates a fresh workspace. If the worktree is gone after a cancellation, it is
restored from the cancellation archive by the same code before the session continues. Logs and attempt history
stay separate.
Execution defaults are 12 hours and one hour without output, allowing slow cloud inference while preserving
resource limits.
