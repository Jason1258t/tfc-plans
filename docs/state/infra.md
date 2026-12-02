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
  reads only that file); `ship`/`worktree_remove` prune entries of removed worktrees. `fetchData` also takes the KubeJS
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
- Deploys serialize build → Hosting upload through a lock in the shared git directory with a private temporary dist.
  A second run refuses at the lock; `--dry-run` takes no lock; a stale lock (dead process or older than 30 min) clears
  itself. Before the build it requires `HEAD` to contain the commit in the last `commit=<sha>` release message
  (`--allow-older` to roll back); a foreign site deploy whose commit isn't in this build stops the run. The lock covers
  worktrees on one machine, not independent hosts.
- Release conflicts: Hosting has no conditional release — `release()` in `scripts/hosting-rest.mjs` (async retry) takes
  `base` and checks the release list before and after its own release; a foreign release raises `ReleaseConflict`, and
  `deploy()` / `deploy-site.mjs` rebuild on top of it (up to 5 times; releases of their own earlier attempts don't
  count). Three writers within seconds can still lose the middle one's non-shared files — tracked as #437.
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

- Exercised platform: macOS arm64. Windows/Linux, a real launcher folder, the `launcherRunning` java-process check on
  Windows and the PowerShell installer have never been run — tracked as #435.
- `init`/`login`/profiles, `status`, `publish` (host; only missing files, protection from overwriting an edit from
  another device; without a game version in the folder — from past snapshots or by asking), `build`, `admin` (keys,
  history, rollback; `rebuild`/`publish`/`jobs` — server-side build and site publish, dry-run by default, with log and
  summary), `whoami` (server-recognized key name/role and local config path; login and self-approval errors identify
  the key without printing its token).
- **Versions:** `tfc --version` → `tfc 1.0.0 (сборка <N>, <release>-<commit>)` — version from `cli/package.json`
  (`npm run tfc:bump -- patch|minor|major`, rule in docs/tfc-app.md «Версии tfc»), build number = `git rev-list --count`
  of the program sources, commit label. `version.json` carries `release`/`build`; updates still compare commit time.
  `tfc:dist` refuses a site build whose program changed but release didn't grow, or whose build number is not above
  the published one (`--no-public` only warns); `--upgrade` refuses a downloaded file whose `--version` doesn't name
  the expected label.
- **Single file:** `npm run tfc:dist` → `dist-tfc/` and `public/tfc/` (zip for Windows x64, macOS arm64/x64, Linux
  x64, ~33–41 MB; Node SEA, Node 24.13), download block on «Обновления»; daily update check via `/tfc/version.json`.
- **One `tfc pull`** — pack from the server + addons + flagged site datapacks/scripts + schematics; parts `mods` (with
  addons) `config kubejs resourcepacks datapacks world schematics addons`; with names — one named site item;
  `tfc undo` — undo the whole pull (one backup for pack and site); `tfc sync` / `sync --undo` — hidden aliases with a
  hint. Pack and site don't fight over paths: for addons the site wins (another addon version from the snapshot by jar
  name, `replaces` and jars with the same mod id are not installed; remembered in `addonOverrides` in state.json); a
  server folder gets addons of its side, pack mods only via `tfc pull mods`; a client with a world also gets world
  datapacks. Sync deletes only its own files, player edits go to `*.tfc-new`, backups and `--undo`, old mod version by
  mod id.
- **Fast pull:** downloads go to a shared cache (`cacheDir()` in `cli/lib/config.mjs`: `~/Library/Caches/tfc`,
  `%LOCALAPPDATA%\tfc\cache`, `~/.cache/tfc`; `TFC_CACHE_DIR`), 6 parallel requests; files ≤ 256 KB via
  `POST /blobs/pack` (gzip stream, ≤ 8 MB / 1000 files per request from the client); hash computed while streaming;
  copy to the instance with `COPYFILE_FICLONE`; cache pruned after apply (not in current snapshot and untouched
  14 days). An old server falls back to small files one by one in parallel.
- **Addons:** installed from site static (`/addons/index.json` — built by `scripts/addons-index.mjs` before dev/build
  from `tools/*/addon.json` + jar sha256; no key needed) → `mods/`; old jar of the same mod (by id in jar) and files
  in the addon's `replaces` (rw-host-fix — `eratosthenes_portal_clamp.js`) are backed up, with a prompt or `--yes`.
  Empty `tools/` guard: the server answers 503 without cards and fills `tools/` on start; `tfc pull` treats 503/empty
  as a failure (latest from site static, pins neither applied nor dropped) and refuses if the site is empty too.
- **`tfc addons`** (`cli/lib/addons.mjs`): `list` — one line per addon as `<id>@<latest released>` (+ what is
  installed/pinned here), `--host-only` — cards with `hostOnly: true` (host_tools, rw_host_fix; passed through
  `/site/addons` and `/addons/index.json`, `tfc pull` still installs by `side`); `tfc addons <id…>` — all versions as
  `<id>@<version>`; `install <id>@<version>…` = `tfc pull addons …`; `install --host-only` — all host addons;
  `tfc publish --no-host-addons` drops their jars (`isAddonJar`: id or jar name of any version) from the snapshot.
- **`tfc report`** (`cli/lib/reports.mjs`): logs and crash reports to the site. Types: game-log (`logs/latest.log` +
  `*.log.gz`), crash-report, debug-log, kubejs-log (`.log`/`.log.gz` in both `logs/kubejs/` and `kubejs/logs/`),
  jvm-crash (`hs_err_pid*`); with a profile server folder — server-log, server-crash, server-kubejs (profile host
  server directory). Interactive: type list with counts → Enter latest / N latest / names; note. Non-interactive:
  `tfc report crash`, `log 3`, `<type> <name,…>`, `--note`, `--task`, `--dry-run`, `--instance`; ambiguous names show
  relative paths. Player IPs `/a.b.c.d:port` masked (gz unpacked for that); several files or one > 1 MB → zip;
  ≤ 25 MB. Pack server `POST /site/reports` (player key, meta in `X-Report`) writes firestore-files format (meta
  complete:false → 700 KB chunks → complete:true, cleanup on failure).
- Profile maintenance: `tfc rename` changes the CLI profile key and optionally renames a managed launcher version in
  place. `tfc delete` uninstalls the program; `--versions` also removes separate managed version folders after
  confirmation, optionally limited by `--profile`.
- Launcher profile isolation: NeoForge updates use the selected tfc profile's existing game folder and version,
  including legacy profiles inferred from their paths. New copies get separate version folders, official launcher
  profile keys and numeric TLauncher IDs. A matching legacy official launcher key is reused.
- Installed NeoForge detection: the launcher version JSON beats `minecraftinstance.json`, and a profile with
  `launcher.version` reads that version even when its game folder is the `.minecraft` root; the highest `libraries`
  version is compared numerically.
- **TLauncher:** an open TLauncher strips the `modpack` block (`launcherRunning` also looks for java processes with
  `tlauncher` in the command line on Windows; `tfc status` and `init --launcher` warn if the block is gone). On launch
  TLauncher rewrites a short version JSON (`inheritsFrom`) into a full one with `arguments.game` as
  `{ values: [...] }` and drops the `modpack` block, so the first launch would have 2 mods; `detectVersions` reads
  those arguments. TLauncher uses the version folder as game dir only for a version with a `modpack` block in
  `versions/<name>/TLauncherAdditional.json`, otherwise `.minecraft` — `installToLauncher` writes that block with
  empty lists. `installToLauncher` also merges the version JSON (keeps launcher fields and `type`) and copies it and
  `TLauncherAdditional.json` to `*.tfc-<time>`; it leaves an unfolded JSON of the same NeoForge alone and, when a
  `.tlauncher` folder exists and `versions/<parent>` is there, writes NeoForge + parent merged without `inheritsFrom`
  (order and arguments match TLauncher's file); without them — the short form, as the official launcher expects.
- **`tfc init --launcher`** (`cli/lib/vanilla.mjs`): official Minecraft Launcher — NeoForge from the snapshot `loader`
  via its installer (`--install-client <mcDir>`, maven sha256, cached; needs launcher_profiles.json — created
  temporarily if only the Store file exists), Java 21+ from `<mc>/runtime`, Store runtime, JAVA_HOME, PATH, also
  `.tlauncher`; game dir `<mc>/versions/TFC-RealWorld`, launcher profile `tfc-realworld` (Xmx from RAM or `--memory`)
  in launcher_profiles.json and `_microsoft_store.json`; the installer's «NeoForge» profile is restored; backups
  `*.tfc-<time>`; then `tfc pull`. Also an item in interactive `tfc init`. Own version `versions/<name>/<name>.json`
  (copy of the NeoForge json with `id` = name, inherits 1.21.1) so TLauncher lists it; profile `lastVersionId` = name;
  works without launcher_profiles.json (TLauncher-only `.minecraft`: temp file for the installer, no profile written).
  `tfc init` lists `<.minecraft>/versions/*` with `mods/` (label «TLauncher / .minecraft» + loader); `detectVersions`
  reads `<dir>/<name>.json` (`--fml.neoForgeVersion`, `--fml.mcVersion`, `inheritsFrom`); `tfc init --instance` also
  expands `$env:X` / `%X%` left unexpanded by the shell. Progress: `spinner` / `withSpinner` in ui.mjs (prepare, file
  scan, NeoForge installer phases in Russian, placing files); progress bar shows speed and ETA, redraws every second.
- **`launchedElsewhere`** (`detect.mjs`) reads `<mc>/logs/latest.log`; `status`/`pull`/`report` warn when the profile
  was launched from another folder; `report` takes logs from the real folder. Symptom: a third-party launcher
  runs the version with `--gameDir .minecraft` despite our profile, so no pack mods load (`create_connected:
sync_config` refusal in the log).
- Snapshot `loader` must cover the mods' NeoForge minimum: `tfc publish` raises it from the jars and publishes a
  loader-only change; `init --launcher` upgrades after pull and keeps a pack already moved to the `.minecraft` root;
  `status`/`pull` warn.
- **NeoForge without maven:** `tfc init --launcher` first takes a fat installer from the pack server
  (`tfc admin neoforge build`, `/neoforge/<version>`, record in `neoforge.json`), otherwise maven; Mojang stays
  required. A new NeoForge version needs a new build.
- Site content: datapacks → `<world>/datapacks/tfc-plans-<id>.zip`, kubejs → `kubejs/server_scripts/<fileName>`,
  schematics → `schematics/` (with replacements and shape). An unflagged item removes only our unchanged file; a
  foreign file with the same name → `*.tfc-new`; tracked in `pulled` in `.tfc/state.json`. Content via the pack server
  (`GET /site/datapacks|kubejs|schematics`, `/site/files/:id`): reads Firestore with the service key, lists cached
  5 min, schematic sources on disk.
- **Players' uploaded schematics:** Create stores a schematic a player uploads in the Schematic Table at
  `<server gamedir>/schematics/uploaded/<nick>/<file>` and the cannon builds from that copy (client hologram — local
  `schematics/<file>`; Create `SchematicItem.loadSchematic`, `ServerSchematicLoader`). The host plays the world from
  his client, so the copies are in his folder. `tfc pull` (schematics part; default on server profiles too, where the
  `schematics/` root is skipped) replaces `uploaded/*/<library file name>` when the hash differs (`uploadedCopies` in
  `cli/lib/pull.mjs`), backed up, not recorded in `pulled`. A cannon already printing caches the template until the
  schematic is taken out.
- **`tfc schematics`** (`list/local/<query>/install/publish/update`): library ids, hashes, Firestore updateTime
  revisions, local and uploaded copies (also profile serverDir), explicit source preview, author separate from copy
  owner/uploader. Authenticated `POST /site/schematics`: bounded NBT validation, duplicate source detection, explicit
  transformed-source opt-in, owner/author/admin update rights, atomic file completion + card revision check;
  preserves edits/author/description and clears stale preview. Selective pull assigns collision filenames over the
  entire library; unknown uploaded namesakes are preserved unless `--force`, known copy hashes persist and undo
  restores them.
- **`tfc datapacks`** (`list/files/install/confirm/unconfirm`, `pull <id/name/filename>`): manages world testing and
  pinned pack-wide ZIPs in `kubejs/data/` through the installed KubeJS. Current snapshot `datapacks` metadata owns
  hashes, source revision, confirmer and known world copies; source cards/opt-in remain separate. Admin confirmation
  creates a snapshot and switches it with a base-snapshot check, validates ZIP/source content and blocks conflicting
  resource paths. Site cards and ZIPs already in the snapshot are supported, including filename selection without a
  card. Old CLI still receives archives as ordinary `kubejs`; old publish cannot lose or replace pinned files.
  Modified world/pack ZIPs stay, managed copies have backups; undo is local and refuses a different selected world.
  Builder parses ZIPs in KubeJS order (direct data last), publishes deployment metadata with `kubejs.json`; MCP keeps
  later live-card recipes out of the active pinned layer. Named `pull <id/name/filename>` (`install` alias) and raw
  `pull datapacks` resolve pinned ZIPs without cards, original filenames, and old pinned names after a card rename.
  Pack-level pulls work without a selected world; world drafts require one and missing-world skips are visible.
  `datapacks <name>` shows source, level and a copyable pull command. Explicit datapack pulls refresh the independent
  server card cache after MCP writes; ordinary full pulls retain the five-minute cache. Mechanics —
  [datapacks-pack.md](../plans/datapacks-pack.md).
- `tfc --upgrade` — self-update (version.json → zip for own OS → sha256 → trial run → replace; on Windows the old exe
  is renamed `.old`).
- **Auto-update** (`autoUpgrade` in `cli/lib/upgrade.mjs`): before any command, once per terminal session (parent pid;
  min 10 min between checks) or daily — if the site has a newer build, upgrade first, then re-run the same command
  with the new file (`TFC_UPGRADED=1`, `TFC_SESSION`); failure/offline → warning, old version runs;
  `TFC_NO_AUTO_UPDATE=1` opts out. CLI error/auto-upgrade completion uses natural process shutdown instead of forced
  exit (Windows libuv assertion mitigation — verification on Windows pending, tracked as #435).
- **Install:** `tfc install` / `uninstall` — own folder (`%LOCALAPPDATA%\Programs\tfc`, `~/.local/bin`) and PATH (HKCU
  registry on Windows, a marked line in the shell rc); running without a command outside the install folder (double
  click) offers to install itself; one-line installers `/tfc/install.ps1` (`irm … | iex`) and `/tfc/install.sh`
  (`curl … | sh`); npm package `tfc-plans` (`/tfc/tfc.tgz`, `npm install -g <url>`, `--upgrade` via npm; not on the
  npm registry). Site shows three ways in the «Программа tfc» block.
- **Config noise:** `tfc publish` doesn't upload mod state (`isStatePath`: EMI Accelerator caches, JEI history, spark
  journal with nick, Sodium fingerprint, Chunky tasks…); files differing only by `.properties` header date, blank
  lines or world time in the calendar, and client ones (`-client`, also `.snbt`/`.yaml`/`.ini`) keep the server's
  version. `tfc pull` stores semantic keys (`state.norms`): a game rewrite updates without `.tfc-new`; a player edit
  with an unchanged pack file stays silently. Junk already in the snapshot leaves only on the next `tfc publish`.
- **Site datapacks win:** `publish` doesn't upload them (`siteDatapackPaths`), `pull` takes them from the site even if
  the snapshot has a copy and removes the manual copy (obsolete).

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
  rebuild retries, files carried over by hash.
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
