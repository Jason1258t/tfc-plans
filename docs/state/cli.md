# State: the `tfc` app (`tfc-cli`)

Part of [STATE.md](../STATE.md). For people — install, player and host guides — [docs/tfc-app.md](../tfc-app.md).
The code and releases live in the standalone [tfc-cli](https://github.com/Jason1258t/tfc-cli) repository; consumers
install the exact pinned `@tfc/cli` archive from its GitHub Release (manifest in the separate tfc-scripts repository).

## `tfc` app

- Exercised platform: macOS arm64. Windows/Linux, a real launcher folder, the `launcherRunning` java-process check on
  Windows and the PowerShell installer have never been run — tracked as #435.
- `init`/`login`/profiles, `status`, `publish` (host; only missing files, protection from overwriting an edit from
  another device; without a game version in the folder — from past snapshots or by asking), `build`, `admin` (keys,
  history, rollback; `rebuild`/`publish`/`jobs` — server-side build and site publish, dry-run by default, with log and
  summary), `whoami` (server-recognized key name/role and local config path; login and self-approval errors identify
  the key without printing its token).
- **Versions:** `tfc --version` → `tfc 1.0.0 (сборка <N>, <release>-<commit>)` — version from the standalone
  `package.json` (`npm run bump -- patch|minor|major`, rule in docs/tfc-app.md «Версии tfc»), build number =
  `git rev-list --count` of the program sources, commit label. `version.json` carries `release`/`build`; updates still
  compare commit time. The standalone build (`scripts/tfc-dist.mjs`) warns when the published version is ahead; `--upgrade` refuses a
  downloaded file whose `--version` doesn't name the expected label.
- **Single file:** `npm run build` in tfc-cli → `dist-tfc/` (zip for Windows x64, macOS arm64/x64, Linux x64,
  ~33–41 MB; Node SEA, Node 24.13), GitHub Release assets; the site serves published `/tfc/` files, download block
  on «Обновления»; daily update check via `/tfc/version.json`.
- **One `tfc pull`** — pack from the server + addons + flagged site datapacks/scripts + schematics; parts `mods` (with
  addons) `config kubejs resourcepacks datapacks world schematics addons`; with names — one named site item;
  `tfc undo` — undo the whole pull (one backup for pack and site); `tfc sync` / `sync --undo` — hidden aliases with a
  hint. Pack and site don't fight over paths: for addons the site wins (another addon version from the snapshot by jar
  name, `replaces` and jars with the same mod id are not installed; remembered in `addonOverrides` in state.json); a
  server folder gets addons of its side, pack mods only via `tfc pull mods`; a client with a world also gets world
  datapacks. Sync deletes only its own files, player edits go to `*.tfc-new`, backups and `--undo`, old mod version by
  mod id.
- **Fast pull:** downloads go to a shared cache (`cacheDir()` in `@tfc/cli/config`: `~/Library/Caches/tfc`,
  `%LOCALAPPDATA%\tfc\cache`, `~/.cache/tfc`; `TFC_CACHE_DIR`), 6 parallel requests; files ≤ 256 KB via
  `POST /blobs/pack` (gzip stream, ≤ 8 MB / 1000 files per request from the client); hash computed while streaming;
  copy to the instance with `COPYFILE_FICLONE`; cache pruned after apply (not in current snapshot and untouched
  14 days). An old server falls back to small files one by one in parallel.
- **Addons:** installed from site static (`/addons/index.json` — built by `scripts/addons-index.mjs` before dev/build
  from the pinned catalog snapshot `src/data/addonsCatalog.json` + verified jar sha256; no key needed) → `mods/`; old jar of the same mod (by id in jar) and files
  in the addon's `replaces` (rw-host-fix — `eratosthenes_portal_clamp.js`) are backed up, with a prompt or `--yes`.
  Missing/empty snapshot guard: the server answers 503 without cards; `tfc pull` treats 503/empty
  as a failure (latest from site static, pins neither applied nor dropped) and refuses if the site is empty too.
- **`tfc addons`** (`@tfc/cli/addons`): `list` — one line per addon as `<id>@<latest released>` (+ what is
  installed/pinned here), `--host-only` — cards with `hostOnly: true` (host_tools, rw_host_fix; passed through
  `/site/addons` and `/addons/index.json`, `tfc pull` still installs by `side`); `tfc addons <id…>` — all versions as
  `<id>@<version>`; `install <id>@<version>…` = `tfc pull addons …`; `install --host-only` — all host addons;
  `tfc publish --no-host-addons` drops their jars (`isAddonJar`: id or jar name of any version) from the snapshot.
- **`tfc report`** (`@tfc/cli/reports`): logs and crash reports to the site. Types: game-log (`logs/latest.log` +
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
- **`tfc init --launcher`** (`@tfc/cli/vanilla`): official Minecraft Launcher — NeoForge from the snapshot `loader`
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
  `@tfc/cli/pull`), backed up, not recorded in `pulled`. A cannon already printing caches the template until the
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
- **Auto-update** (`autoUpgrade` in `@tfc/cli/upgrade`): before any command, once per terminal session (parent pid;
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
