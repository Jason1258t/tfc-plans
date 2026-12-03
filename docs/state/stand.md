# State: test stands — whole-pack server, client, queue, addon acceptance

How the Minecraft stands work now, for an agent that has to run a check without running the game. Wider infra index —
[docs/state/infra.md](infra.md); the standalone stand core is documented in its own repository
([README](https://github.com/Jason1258t/minecraft-stand),
[INSTALL](https://github.com/Jason1258t/minecraft-stand/blob/main/INSTALL.md),
[MIGRATION](https://github.com/Jason1258t/minecraft-stand/blob/main/MIGRATION.md)). Part of [STATE.md](../STATE.md).

## Which tool for which check

- **Whole-pack server with RCON commands** — MCP `pack_devserver` (runs on the Mac that started the MCP server) or
  `stand_submit kind=server` (queued on `test1a`). With `failFast`/`failOn`/scenario lines the stand judges itself
  (below).
- **Whole-pack client with frames** — `pack_client` (goes through the queue: submit + wait; returns the summary and
  the last PNGs as images; shell: `node scripts/mcp-call.mjs tfc-pack pack_client '{"world":"new"}' --timeout 1500`)
  or `stand_submit kind=client`.
- **Addon in the full pack** — `addon_stand` (`npm run addon-stand`): builds, checks, freezes, submits and judges a
  scene or a chain.
- **Queue operations** — `stand_submit` / `stand_wait` (one long-poll call until the result; never poll the log or
  `sleep`-loop over SSH; a timeout observes the existing job, it never submits another one) / `stand_log` /
  `stand_jobs` / `stand_runtime`. Shell: `npm run stand-queue -- submit|wait|list|log|cancel|update-runtime`.
- **Local scripts** — `npm run stand` (`scripts/pack-stand.mjs`), `npm run client-stand -- prepare|run|clean`
  (`scripts/client-stand-remote.mjs` → `scripts/client-stand.mjs` on the host), `npm run addon-stand --
run|result|scenes`. `npm run stand:smoke` checks MCP/queue contracts, scene+world rules, frozen retry, checkout
  divergence etc. on fixtures (no Minecraft/SSH/credentials) — run it after changing stand code.

## Host `test1a` and access

The stands run on Ubuntu `test1a` (`100.109.147.20`, user `master`, owner's Tailscale network); join the same tailnet.
The Mac keeps the host key under the host's LAN address, so SSH reuses that entry with `HostKeyAlias` and host key
checking stays enabled:

```bash
tfc_ssh() {
  ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o HostKeyAlias=192.168.0.101 "$@"
}
tfc_host=master@100.109.147.20
```

- Node.js 24 and Java 21 live in `~/.local/opt/tfc-stand/{node,java}`.
- If IPv4 SSH is flaky, the advertised Tailscale IPv6 route works with the same verified host key: transfers use a
  fixed rsync destination alias that carries the real `HostName`, with the user passed separately; host key checking
  stays on. Full saved results (long logs, summary, PNG, worlds) come back over the same path.
- `maven.neoforged.net` times out on `test1a` — accepted: the loader comes from the pack server's fat installer
  (client stand `prepare`, `tfc admin neoforge build`) or `libraries/` is synced from a working NeoForge stand cache of
  the same loader version (`~/.cache/tfc-plans/stand/neoforge-<version>/libraries/` on both hosts; the source must
  contain that version's `unix_args.txt`).
- `loginctl enable-linger master` is required: with the default `RemoveIPC=yes` the user manager recursively removes
  `/dev/shm` files (staged runs and their logs) when the last SSH session closes. Verify
  `loginctl show-user master -p Linger` → `Linger=yes`. Cron still starts the queue worker; the worker removes its own
  staged files after runs.
- One stand run at a time on the default ports 25616/25617; concurrent checks need separate `TFC_STAND_DIR` values and
  separate port pairs.
- AutoLab, its Docker containers and Ollama on `test1a` are outside the stand — accepted: other projects on that host.

For legacy direct runs without `TFC_STAND_PROFILE`, use `npm run stand` / `npm run client-stand` on a prepared host.
The configured queue uses the standalone package below; it owns staging, ports and cleanup.

## Whole-pack server stand (`scripts/pack-stand.mjs`)

Production NeoForge dedicated server (installer into `~/.cache/tfc-plans/stand/neoforge-<ver>`, version from
`.tfc-fetch.json` `loader`, else 21.1.251) with the snapshot cache — mods minus client-only, `config/`, `kubejs/`,
`world/`; vanilla flat world, RCON, then a summary (KubeJS script counts and errors, grouped `latest.log` ERROR/FATAL
lines, crash report). Production launch avoids both dev-run blockers (TFC Registry API on source folders, KubeJS TFC
`!isProduction()` assertion). `overlay=<dir>` copies a folder over the run dir (test a `tfc admin propose` overlay
first), `mods=` replaces pack jars by modId.

Client-only mods are excluded via `scripts/pack-stand-client.json` + Fabric `environment=client` + anything with a
required dependency (any side) on an excluded mod. A missed one surfaces as `BootstrapMethodError → LocalPlayer` on
Create/FTB commands (its common mixin makes `CommandSourceStack` implement `FabricClientCommandSource`). Mods whose
main class is client-only are found from the crash report, dropped, the server restarted; the stand reports
«добавьте в pack-stand-client.json».

### Scenario acceptance

Opt-in: on only with `failFast` (`--fail-fast`), `failOn` (`--fail-on <regex>`) or scenario lines in `commands`;
without them runs, summary and exit code are unchanged.

- A reply is a failure on `ASSERTFAIL`, a command exception («An unexpected error occurred…»), unknown/incomplete
  command, wrong argument, or a `failOn` regex.
- `!cmd` — negative check: sent as `cmd`, its reply must be a failure; a failure there is a pass, no failure is a fail.
- `expect A=4.95±0.002 A+B-C=0±1e-7 D=5±1% E<=1e-11 F>0` — evaluated on the Mac/host side, not sent: numbers come from
  the reply of the last sent command (`Name:1.5d` SNBT and `Name=1.5`, last occurrence wins; `%` — of the expected
  value); the left side is fields joined by `+`/`-` (an energy balance in one check). Missing field — fail.
- `failFast` — after the first failure no more commands go out and `untilLog` is skipped («ожидание until
  пропущено»).
- Result: a line near the top of the summary «Сценарий: ПРОЙДЕН|ПРОВАЛ — команд отправлено N из M, остановлен на шаге
  K …» (survives a cut summary), failures and every check at the end, and `scenario.json` in the run dir
  (`{ ok, failFast, total, sent, stopped, failures, negatives, checks: [...] }`); the queue copies it next to the logs,
  `stand_wait` names its Mac path. A failed scenario makes the stand exit non-zero; `stand_wait` then says
  «итог: не пройдено» — «готово» alone only means the run ended.

### RCON transcript

- Every command with its whole reply goes to `run/rcon.txt` (`> command` + reply) and `run/rcon.json`
  (`[{ command, reply, ms, packets }]`); the queue copies both into `logs/`, `stand_wait` names them. In the summary a
  reply over 1500 chars is cut with «… ещё N симв. (rcon.txt)».
- After the first packet of a reply `runRcon` (`mc-server.mjs`) sends an end marker (unknown packet type → the server
  answers «Unknown request c8»); everything before the marker's answer is the reply. The marker must not be sent right
  behind the command: vanilla `RconClient.run` reads the socket once per packet and drops the connection when two
  packets arrive in one read.
- The server cuts replies at 4096 bytes, so a Cyrillic character on the cut becomes U+FFFD — accepted: server-side,
  can't be repaired.
- The host CLI exits only after stdout drains (an early `process.exit` cut answers at 64 KB). A summary over 14 000
  chars (fits the MCP 20 000 cap with the header) comes back as head + tail with `summaryCut`; the full `summary.txt`
  is rsynced next to the results.

## Client stand (`scripts/client-stand.mjs`)

`npm run client-stand -- <prepare|run|clean>` on the Mac drives the host over the same SSH entry as the server stand
(`TFC_CLIENT_HOST`, `TFC_CLIENT_HOST_ALIAS` override). Every call pushes the stand code from the working tree to
`~/tfc-stand/client-stand-code` (built-in Node modules only, no `npm ci`) and, unless `--no-pack`, rsyncs the Mac pack
cache with `--delete`. Host files: `~/.cache/tfc-plans/client-stand` (`TFC_CLIENT_STAND`).

- `prepare` (once per loader): Xvfb via `apt-get download xvfb` + `dpkg-deb -x` (no sudo; needs the system `xauth`,
  `xkbcomp`, `xkb-data`, already there), vanilla version + client jar from Mojang, NeoForge from the **fat installer**
  the Mac takes from the pack server (`/neoforge/<ver>`, `tfc admin neoforge build`), missing libraries (Linux LWJGL
  natives) from `libraries.minecraft.net` with sha1 checks. Assets: `--assets base` (default, ~110 MB: language list,
  translations, title panorama, built-in packs — no sounds), `all`, `none`.
- `run`: own profile per run (`runs/<id>/game`, mods symlinked, `--ram` copies them to `/dev/shm`), first-run screens
  off (`options.txt`, FancyMenu welcome), own Xvfb display (first free from `:90`, own Xauthority, no TCP), production
  launch built from the version JSONs with official-launcher rules (the vanilla client jar is copied to
  `versions/neoforge-<v>/neoforge-<v>.jar` at the end of the classpath). Waits for FancyMenu's `title_screen` layer
  (`--ready <regex>`), waits `--settle` s, takes `--shots` PNGs (`client-stand/Capture.java`), SIGTERM for a clean exit
  (kill after a minute), stops Xvfb with SIGTERM, deletes the run folder (`--keep` keeps it) and leaves
  `results/<id>/` (`summary.txt`, `client.log`, `latest.log`, `debug.log`, `kubejs/`, `crash-reports/`, PNG) — the Mac
  copies it to `~/.cache/tfc-plans/client-stand/results/<id>`. `--mod <jar>` / `--overlay <dir>` upload first;
  `--exclude <name part>` drops snapshot jars. A dropped SSH session closes stdin and the host side stops the game and
  Xvfb. A second run while one is live is refused unless `--parallel`.
- `clean`: abandoned run folders, stray stand Xvfb processes, results beyond `--results 10`.
- **In-game screenshots**: `run --game-shots <prefix>` (repeatable; `pack_client gameShots=[…]`) copies PNGs the run
  itself left in `game/screenshots` (F2 from an overlay script, a mod) whose names start with the prefix into
  `results/<id>/screenshots/`, so they reach the Mac with the logs — no `--keep`, no manual SSH. A prefix is a plain
  name start (`[\w.-]+`, no paths or globs), checked on the Mac before anything is uploaded; only regular `.png` files
  with a valid PNG header are taken, at most 100. The summary lists each frame with size and dimensions;
  `pack_client` returns in-game shots after the stand's own shots, so `images` shows them first.

### Worlds

- `run --world new` writes a minimal `saves/stand/level.dat` and launches with `--quickPlaySingleplayer stand`. The
  file: creative, cheats on, peaceful, no daylight/weather/mob cycle, random seed, `initialized=0` (the game picks the
  spawn — TFC by climate), data version from the client jar's `version.json` (else DataFixer treats it as ancient),
  storage `version` 19133 (Anvil; without it the world list rejects the save with «Unknown data version: 0»), and
  `WorldGenSettings.dimensions` from the pack's world preset — TFC's `defaultWorldPreset` (`tfc:overworld`), looked up
  in `kubejs/data`, mod jars, then Minecraft, JSON converted to NBT; `new:<preset id>` picks another. Dimensions
  missing from the file (nether, end, mod ones) are added from the dimension registry at load.
- `--world <save folder>` copies a save (uploaded from the Mac like `--overlay`; a server world works).
- `--world flat` (vanilla flat overworld) is not usable for this pack — accepted: see «Why not `minecraft:flat`» under
  Scenes.
- Ready means the integrated server's `StandTest[…] logged in with entity id` line (not the chat line — it is
  translated); a failure screen (`RecoverWorldDataScreen`, `DisconnectedScreen`, … — FancyMenu logs each new screen
  class) stops the run at once with `world-error.png`. Login comes long before the world is drawn — on llvmpipe
  «Загрузка территории…» stays for a minute or more and that frame is static — so after login the stand takes a probe
  shot every 10 s until the picture changes (`--load`, 300 s max; the summary says «мир на экране через N с» or notes
  the timeout), then `--settle` and the shots. PNGs are `world-NN.png`. The stand player has the offline UUID of
  `StandTest` (an all-zero UUID made FTB Chunks throw on login).

### Software GL, Voxy, compatibility profile

- llvmpipe reports OpenGL 4.5 while Voxy compiles GLSL 4.60 shaders and force-crashes the client on join, so runs set
  `MESA_GL_VERSION_OVERRIDE=4.6` / `MESA_GLSL_VERSION_OVERRIDE=460`.
- The software client profile uses `renderDistance=4`, `simulationDistance=4`, `maxFps=30`. Voxy's `enabled`,
  `enable_rendering` and `ingest_enabled` are false in the software-rendered stand copy (the summary reports effective
  settings) — accepted: Voxy rendering cannot run on llvmpipe; the overlay overrides the config for Voxy-specific
  checks.
- The compatibility profile removes only the exact incompatible OptiCore jar when paired with that sodium beta
  (`Opticores-1.0.9 - Neoforge-1.21.1.jar` + `sodium-neoforge-0.8.13-beta.1+mc1.21.1.jar`; mismatched `renderModel`
  signatures, there is no OptiCore mixin switch), with an explicit summary warning. Live pack files are untouched.

### Scenes (addon client checks)

`tools/stand-scene/src/tfc/stand/scene/Scene.java` is shared source compiled into an addon's `devtest` source set
(`java.srcDir '../stand-scene/src'` in its `build.gradle`; `ee-extras-mod`, `destroy-extras-mod`). A check is written
as steps: `server(name, c -> …)` (runs on the integrated server, `c.at(x, y, z)` is relative to the platform),
`client`, `ticks`, `until(name, timeout, cond)`, `synced(name, from, to)` (waits until the client sees the server's
block states in a box), `camera(x, y, z, distance, yaw, pitch)` (target relative to the platform; the player hangs
there, waits for client chunks and Sodium/vanilla terrain compile), `gui(false)`, `shot(name)`, then `start()`.

The prologue does what every scene would otherwise repeat by hand: on the title screen it creates a creative world
**`tfc:overworld` with fixed seed `Scene.SEED`** (vanilla flat if TFC is absent — a dev run without the pack), waits
for no loading screen and the player's chunk, waits until the integrated server's smoothed tick time stays under
50 ms for 40 ticks, then on the server: noon, no daylight/weather/mob cycle, a smooth-stone floor at the spawn surface
`±12` with `10` layers of air above (`area(r, h)`; flags without neighbour updates, so TFC collapses stay quiet), the
player flying at its south edge; and waits until the client sees the platform. Every tick it checks that the server
player still exists. Log lines `SCENE START|STEP|OK|FAIL|NOTE|SHOT`, the end `SCENE END PASS|FAIL <n> <name>`, then
the game closes itself. Frames go to `screenshots/scene-<name>-<shot>.png`.

- **Why not `minecraft:flat`** (root cause of «client sees no server blocks»): TFC Eratosthenes reads its map
  projection on a player tick every 23 ticks; outside `tfc:overworld` there is none and it throws «No MapProjection
  set». The pack's `neoforge-server.toml` has `removeErroringEntities = true`, so NeoForge does not crash — it
  **discards the server player** (crash report «Ticking entity», `StandTest`, ~20 s after login). The connection lives
  on (commands, `tp`, menus work), but a removed player is no longer tracked by `ChunkMap`: no block changes, no new
  chunks. The scene's player check catches that at once. This is also why `--world flat` is unusable.
- **Enable**: the scene is picked by name — a `scene` file in the game dir, or `-Dstand.scene=<name>`
  (`Scene.requested("<name>")`). The stand writes the file: `client-stand.mjs run --scene <name>` (`stand_submit
kind=client scene=<name>`, `pack_client scene=<name>`). With `--scene` the run needs no `--world` (refused), waits
  for the title screen, then for `SCENE END` (or game exit, or `--timeout` from launch) instead of `--settle`/shots,
  takes `scene-<name>*` in-game shots by itself, and the summary gets «Сцена <name>: проверок OK n, FAIL m» plus every
  non-OK `SCENE` line; `ok` = `SCENE END PASS` and no crash report.
- **Scene on a saved world**: `addon_stand scene=… worldJob=<successful saved job>` starts in a copy of an accepted
  TFC world — regenerating the RealWorld world from scratch exceeds the run budget, while a saved-world client logs in
  in minutes. Saved-world scene startup allows 900 s after server-side login (still bounded by the overall run
  timeout), with progress every minute; login is not the first client tick (EMI item-group synchronization alone takes
  minutes, and more client data processing follows). Acceptance requires the copied-world marker: candidate/verdict
  record the source world job and acceptance checks it; missing `SCENE END` or frames remains a failed acceptance. The
  scene prepares its test area in the copy only.
- **One devtest jar per run**: each carries its own copy of `tfc.stand.scene` (two would split the package).
- By hand: `./libs.sh` once, then `./gradlew devtestJar` in the addon (JDK 21–23; Gradle 8 fails on JDK 26 with
  «Unsupported class file major version 70» — set `JAVA_HOME`). The usual path is `addon_stand` (below), which builds,
  checks, freezes and judges. Declared scenes: `flywheel-wires` (ee-extras `FlywheelWireTest`), `destroy-extras`
  (destroy-extras `ClientTest`; its `test-client.sh` dev run runs it when no scene is requested).
- **Builder Tools check stays separate.** `tools/builder-tools-mod/test-client.sh` is an addon dev test, not a pack
  check: ModDevGradle `runClient` from sources with the `devtest` source set (not in the release jar), a few mods
  (addon `libs/`, optionally TFC + Patchouli), assertions in code (`BTCLIENT OK/FAIL`). The client stand answers a
  different question — does the released jar work in the full pack (250 jars, KubeJS, production launch).

### Menu evidence and the Registrate guard

- Menu success requires **two fresh TitleScreen frames without overlay** and confirmation at screenshot capture;
  FancyMenu's early title marker is only diagnostic (the frame can still show the loading overlay behind it). Scene
  acceptance remains `SCENE END PASS`. Sources and hashes of the Java helpers are archived with the result.
- The client JVM runs the Registrate guard: a Java agent built per run from `scripts/client-stand/RegistrateGuard.java`
  wraps the freshly created Registrate table in Guava `Tables.synchronizedTable`. It matches the exact target
  field/constructor/factory shape and one assignment; incompatible bytecode halts with code 86. Acceptance requires
  the `APPLIED` console marker and no guard failure. Player JARs and the pack cache are unchanged; the guard's source,
  JAR and SHA256 metadata are archived with the result.
- Why: Create's Registrate captures land in an unsynchronized `HashBasedTable`, and registrations run concurrently
  (Create Deco initializes `AllItems` on one thread while Aeronautics initializes `AllBlocks` on another), so entries
  can be lost — the same table structure demonstrably loses entries under concurrent writes in a standalone Guava
  stress. The guard synchronizes the table while preserving FML parallelism.
- The separate audit devtest JAR (`debug-tools-mod` devtest source set, excluded from the normal Debug Tools JAR, not
  a player addon release) reports captures, writer thread IDs, overlap and bound entries — use it only when auditing
  registration itself.
- `config/fml.toml` `maxThreads=1` serializes registration (the loader logs «Using 1 threads for parallel mod-loading»)
  but is pool parallelism, not a promise of one physical thread — accepted: it is not shipped as a substitute for the
  guard.

## Stand queue on `test1a`

Agents queue stand runs instead of holding the stand from their session and polling its log: `stand_wait` answers
«done» in one call.

- **TFC frontend** — `scripts/stand-queue.mjs serve`, kept alive by cron through `flock`
  (`scripts/stand-queue.sh`) in `~/tfc-stand/print-worker/repo`. With `TFC_STAND_PROFILE` it does not pull Git or
  exit on upstream changes; execution goes to the installed `minecraft-stand.service` below. Agent jobs come before
  background print batches (`print-worker.mjs --once`, at most every 10 min); those also use the same SDK queue.
  A running print batch is not interrupted. The SDK serializes game processes and allocates separate ports/displays.
- **Before each job**, the frontend verifies its pinned manifest/cache and fetches missing snapshot bytes. It freezes
  a declarative job, submits it to the SDK and waits. The SDK owns the process lifecycle, cancellation and archives;
  the frontend converts the results to the existing TFC layout. Without a configured profile, the legacy direct
  staging/client implementation remains available.
- **Mac side** — `scripts/stand-queue-remote.mjs` (`npm run stand-queue -- submit|wait|list|log|cancel`), MCP
  `stand_submit` / `stand_wait` / `stand_log` / `stand_jobs`; `pack_client` goes through the queue (submit + wait).
  `stand_wait` is a long-poll on the host (`stand-queue.mjs wait`, checks the job file every second) over an async
  ssh, so the MCP server keeps answering other calls. Harness call timeout shorter than the job — wait from the shell
  in the background: `node scripts/mcp-call.mjs tfc-pack stand_wait '{"id":"…"}' --timeout 1800`. Results →
  `~/.cache/tfc-plans/stand-queue/<id>`.
  `TFC_QUEUE_REPO` (host code dir) and `TFC_QUEUE_DIR` (queue dir relative to `~`) allow a test copy of the worker:
  rsync `scripts/` to another dir, symlink `node_modules` to the print-worker clone, `serve --no-print --no-pull` with
  `TFC_STAND_QUEUE` and the print-worker env; move the copy's default stand ports off 25616/25617 or the live print
  check takes them («bind failed: Address already in use»).
- **Install / stop** (on the host): cron line
  `* * * * * $HOME/tfc-stand/print-worker/repo/scripts/stand-queue.sh >> $HOME/tfc-stand/queue/serve.log 2>&1`;
  stop = remove the line and `pkill -f 'stand-queue[.]mjs serve'` (the brackets keep `pkill` from matching its own ssh
  command).

### Queue folder `~/tfc-stand/queue` (`TFC_STAND_QUEUE`)

Layout (`jobs/<id>/…`, `events.jsonl`, `output.log`, `summary.txt`, `cancel`, `inputs/`, `current.json`, `logs/`) —
the primary doc is the header of `scripts/stand-queue.mjs`. Chains: a job with `after` runs only after that job
passed, else it is cancelled with the reason; `--world-job <id>` in a job's args is replaced on the host by
`--world <that job's saved world>` — a world never travels through the Mac between steps.

### Pinned inputs

- Every new queue job pins the server's immutable pack manifest at submission (the current snapshot, not the Mac's
  cache); `snapshot=<id>` selects an explicit one. Chain steps, copied worlds and retries inherit it; conflicting or
  unknown legacy snapshots are refused. A cache keyed by manifest SHA256 is populated in a temporary directory,
  verified file by file, then renamed — the shared cache used by direct runs and print checks cannot change a job's
  mods; files copied from seeds are separate copies. A complete verified cache plus the saved manifest works without
  contacting the pack server; missing blobs still require it. Transient GET connection errors get bounded retries with
  an endpoint/cause in the error. Exact-path cache seeding verifies SHA256 and copies independent files.
- With `TFC_STAND_PROFILE`, every job pins the installed SDK identity and profile. Ordinary `runtime=main` does
  not snapshot or pull Git. `runtime=worktree` additionally freezes the TFC frontend (workspace imports inside the
  bundle, external SDK from installed dependencies); the lock must match the host. Chains/retries inherit that
  profile and explicit bundle. SSH submission loads the frontend environment for snapshot pinning.
- `run-inputs.json` in the results records the pack manifest, the runtime SHA256 and custom input hashes.

### Logs

`stand_log` accepts `source=wrapper|client|latest` (wrapper by default): the queue wrapper log, the client-stand log,
or Minecraft `latest.log`. Active client runs carry the queue job id in `stand.json` (RAM runs included), so reads
never select an unrelated run; terminal jobs use saved results, server jobs their active run or archived logs. Reads
check real paths, reject escapes, read at most the last 2 MiB and return at most 400 lines with bounded grep input;
missing/deleted logs are reported explicitly. With the standalone profile, `source=client` reads the live process
console; `source=latest` becomes available after the step archives its game log. An unavailable log is reported as
such, never as an empty successful read.

### Worker checkout: update and recovery

The queue checkout tracks `origin/main`; an old clean main found diverged is preserved as an `archive/stand-before-…`
branch while `main` moves to `origin/main`. Update without manual git surgery — host
`node scripts/stand-runtime.mjs --update`, Mac `npm run stand-queue -- update-runtime [--no-wait]`, MCP
`stand_runtime update=true`. The update checks `stand_jobs`/`current` itself: refuses an active job or print check and
a dirty checkout or `index.lock`; stops the idle worker and holds the queue flock so cron cannot restart it
mid-update; fetches `origin/main` and fast-forwards; runs `npm ci` when `package-lock.json` changed; verifies the
checkout and waits for the new `worker.head`. Never `reset --hard` on unreviewed changes. `--recover` handles an old
empty `.git/index.lock`: it refuses a busy queue/live worker, a recent/nonempty/active lock and local
changes/commits/divergence, and saves the stale lock to `queue/stale-index-lock-<time>` before fast-forwarding.
With `TFC_STAND_PROFILE`, submission/status calls check installed SDK health and identity without Git; the checkout
checks above are explicit frontend maintenance. Without a profile, submission also checks checkout/upstream SHAs,
divergence, branch, tracked changes and loaded worker SHA. Local commits are never discarded automatically.

### Retry semantics

- `addon_stand job=… retry=<step>` retries one terminal failed/cancelled chain step with its recorded arguments, the
  original saved world and unchanged SHA256 JARs/overlay. Live/unknown jobs are refused — reconcile an unclear outcome
  against `stand_jobs` first. History is kept in the combined verdict and `evidence/attempts/`; old candidates without
  recorded parameters need a fresh run.
- Standalone declarations: `stand_submit retry=<stand-id>` repeats the frozen inputs (same job SHA256, new run id);
  duplicate delivery returns the existing queue id.

## Background print check (schematicannon)

Every library schematic is printed with the Create schematicannon on the whole-pack stand in the background; the site
shows the result (badge in «Библиотека схем», block «Проверка печати пушкой» in the schematic panel).

- **Queue and results — pack server** (`server/pack-server/lib/print-checks.mjs`, `<DATA_DIR>/print-checks.json`). A
  schematic waits when it has no result for its key (source `fileId`+`sha256`, `replace`, `shape` — description edits
  don't count) and the environment (current snapshot + latest `released` version of every non-manual addon, as
  `tfc pull` installs). New/changed schematics first, then rechecks after a new snapshot/addon; small before big. One
  batch at a time: ≤ 8 schematics and ≤ 40k blocks (bigger ones alone); deadline `900 + 0.12 × blocks` s of the
  biggest (sites print in parallel). Worker silent > 20 min or past deadline + 30 min → every schematic of the batch
  gets «неясное» (`not_finished`) with the last stage/log line; a stale result stays visible as «прошлая проверка».
- API: `GET /print-checks` (site login with the player mark or any key; CORS) — `{ env, running, queued, items: { id:
{ state: queued|running|done, position, current, previous } } }`; `worker` or admin key: `POST /print-checks/claim
{ worker, max }`, `/progress { batch, stage, note }`, `/result { batch, result }` or `{ batch, error, log }`,
  `/recheck { ids } | { all: true }`. Reads Firestore only through the 5-minute schematic list cache.
- **Worker — `test1a`**: `scripts/print-worker.mjs --once`, run by the stand queue worker when it is idle. Claims a
  batch, `fetchPack` if the cached snapshot differs, downloads addon jars by sha256 to
  `~/.cache/tfc-plans/print-addons`, copies pack + NeoForge to `/dev/shm`, runs `printCheck` (survival, restart,
  addons as `mods`) in a child process, heartbeats every minute, posts the result. Child crash or kill → `error` + log
  tail → «неясное». Clone `~/tfc-stand/print-worker/repo`, key in `~/tfc-stand/print-worker/env` (600;
  `TFC_PACK_URL`, `TFC_PACK_TOKEN`) — key `print-worker`, id `e1c60c9b88ad`, role `worker` (reads the pack, writes
  only claim/progress/result; no admin, no site login). Revoke: `tfc admin revoke e1c60c9b88ad` (or on the VPS
  `node cli.mjs key revoke …`). A new key: on the VPS `cd /opt/tfc-pack && sudo -u tfcpack env
DATA_DIR=/var/lib/tfc-pack node cli.mjs key add print-worker --role worker`, write it into the env file.

## Addon acceptance (`addon_stand`)

`scripts/addon-stand.mjs` (`npm run addon-stand -- run|result|scenes`, MCP `tfc-pack` `addon_stand`) — one call for
building, checking, freezing, submitting and judging an addon check in the full pack.

- **run** `addon=<path|name> scene=<name>`: `libs.sh` when `libs/` is empty, `libs=true` or `env` is given
  (`DESTROY=1` — merged with the scene's `env` from `stand.json`); then **one** Gradle call `./gradlew jar devtestJar`
  with `javaHome()` (JDK 21) — Gradle compiles everything before packing. An up-to-date build keeps the old jars
  (fine); a jar older than its own `build/classes/java/<set>` is refused. Addons without a `devtestJar` task are
  refused with the example to copy (`ee-extras-mod/build.gradle`).
- **Jar check** before the stand is touched: every `.class` in `build/classes/java/main|devtest` is in its jar and the
  jar has nothing else; no package in both jars (split package); both have a manifest and `neoforge.mods.toml`; the
  main modId equals `addon.json` `id`, the devtest one differs; `tfc/stand/scene/Scene.class` only in devtest;
  classes listed in `stand.json` are there; the scene is found in devtest sources (`new Scene("…")`,
  `Scene.requested("…")`) or declared. Failure → nothing is queued.
- **Freeze**: both jars copied to `~/.cache/tfc-plans/addon-stand/<scene>-<time>/` with the first 8 SHA256 chars in
  the name (so the stand summary line «свои: …» proves which bytes ran) + `candidate.json` (paths, SHA256, addon git
  commit and dirty count, `released=false`, `runtimeChecked`, job id, task).
- **Job**: client queue job with both frozen jars, `--exclude` of the snapshot copy (prefix from the card's `jar`),
  `--scene`, `timeout` (1500 s or the scene's). Returns the job id; `wait=N` judges in the same call.
- **result** `job=<id>`: waits (long-poll) and judges: job ended without error, `SCENE END PASS <scene>`, no crash
  report, both frozen file names in «свои:», no unexpected fail line (`SCENE FAIL`, `<X>CLIENT … FAIL` — old
  `EECLIENT FAIL` style, `ASSERTFAIL`, scene `failOn`), every scene `expectFail` regex matched (negative controls must
  fail), at least one `SCENE SHOT` and each came back as a PNG whose luminance spread is not flat (an empty/black
  frame fails; byte-identical frames are noted), scene `shots` present. Writes `verdict.json` and `evidence/`
  (summary, `latest.log`, `client.log`, frames) next to the frozen jars; `task=<dev id>` attaches `evidence/` +
  `verdict.json` as one zip to the work-log task (chains too; their `evidence/<step>/world` folders make it a few MB,
  the limit is 50 MB).

`tools/<mod>/stand.json` (optional, per addon; without it a scene still runs with defaults): `"scenes": { "<name>":
{ note, timeout, env, classes, shots, expectFail, failOn } }` and `"chains": { "<name>": { note, env, classes, steps }
}`.

### Chains: server save → restart → client

`addon_stand addon=<path> chain=<name>` (or `npm run addon-stand -- run <addon> --chain <name>`), then
`addon_stand job=<any step id> task=<dev id>`.

- Step fields: `name`, `kind` (`server`|`client`), `world` (name of an earlier step whose saved world it starts on),
  `save` (keep this step's world as a job artifact), `timeout`. Server: `cmd` (RCON, scenario syntax `!…`/`expect …`),
  `failFast`, `failOn`, `levelType` (first step only), `expect` (regexes that must match the full RCON transcript).
  Client: `shots` (frames after entering the world, default 2) or `scene` (own world; `scene` + `world` is refused).
  `expectFail`/`failOn` work on every step.
- Which jars: server steps and scene steps get main + devtest; a plain client entry gets **only the main jar**, like a
  player (main + world) — the addon's auto devtest `ClientTest` would otherwise take over any world, print
  `<X>CLIENT FAIL` and quit after one frame; `devtest: true` puts it back.
- Same bytes everywhere: one build, one freeze (`~/.cache/tfc-plans/addon-stand/<chain>-<time>/`), every step gets the
  same frozen jars. Each stand computes SHA256 of its own jars itself («свои: x.jar sha256 …» in the server summary,
  «свои sha256: …» in the client one); the judge requires them to equal the frozen ones on **every** step (the devtest
  jar where the step loads it, and its absence where it doesn't).
- Queue: every step is its own job, submitted at once with `after=<previous job>` and `chain=<addon>/<name>`. The
  worker runs a job only after its `after` job finished with `done` and code 0; otherwise it cancels it with the
  reason, so the rest of a failed chain does not burn stand time.
- World artifacts: server `--save-world` (`pack-stand.mjs`) sends `save-all flush`, stops the server normally (waits
  up to 120 s; a killed server is a failed save), the worker copies `run/world` (without `session.lock`) to
  `jobs/<id>/logs/world` and records `job.world`. Server `--world <dir>` starts on a copy of it. Client `--save-world`
  (`client-stand.mjs`) copies the last played world from `saves/` to `results/<id>/world`. Both come to the Mac with
  the job results (`~/.cache/tfc-plans/stand-queue/<id>/world`).
- Judge per step: cancelled → failed with the reason; server — exit 0, «сервер загрузился», no crash, scenario passed
  (if any), `rcon.txt` came back, each `expect` matched, «мир: копия …» when `world` is set, «мир сохранён» +
  `world/level.dat` when `save` (a failed server's `run/world` is only its input world; the worker doesn't keep it);
  client entry — «итог: в мире», all `shots` frames, each not flat and with no tone over 90 % of pixels (a black
  screen with the FancyMenu bar has a luminance spread of 16 but 94 % one tone; real frames 7–25 %); every step — no
  unexpected fail line (`SCENE FAIL`, `…CLIENT … FAIL`, `ASSERTFAIL`, `failOn`) in `latest.log`, every `expectFail`
  seen; client scene — the scene judge above. Output: one `verdict.json` (`steps[]` with checks, jobs, SHA) and
  `evidence/<step>/` (summary, `latest.log`, `client.log`, `rcon.txt`, `rcon.json`, `scenario.json`, PNGs,
  `screenshots/`, `world/`).
- Example: `tools/ee-extras-mod/stand.json` `rectifier-restart` — build + measure + save → a new server process on
  that world checks the blocks (`execute if block …` with `failOn: Test failed`) and the measurement → the client logs
  in.

## Standalone package `@tfc/minecraft-stand`

The source, releases and CI live in [minecraft-stand](https://github.com/Jason1258t/minecraft-stand);
`@tfc/scripts` pins the public 0.9.0 archive by npm integrity. Register distributions explicitly; contracts and
installation are in its own docs.

On test1a:

- Installed read-only at `~/.local/lib/minecraft-stand/0.6.2-63a9d267`; code identity
  `63a9d2671817466e84335d010e98ac8165926d6c6eac1c5daff27cba661f36f6`. The pinned 0.9.0 release is not installed
  there: switching the production queue of `master` needs a live sender path (#468), so the helper below is proven
  on a separate copy.
- User service `minecraft-stand.service` owns `~/tfc-stand/standalone-430/v061/queue`; this is data, not a checkout.
  Node 24, Java 21 and Xvfb are registered explicitly. Do not copy/move a queue blindly: saved jobs carry absolute
  paths; only immutable CAS blobs may be shared.
- `TFC_STAND_PROFILE=~/tfc-stand/standalone-profile.json` is exported by the TFC frontend's environment file (use the
  expanded absolute path). JSON pins `runnerRoot`, `identity`, `storeRoot`, `outputRoot`, `target` socket/store and
  `environment` references for Java/Minecraft/NeoForge. Register distributions once with the SDK's capture/transfer
  commands, then submit every run through its queue. Health checks verify the running identity.
- Ordinary submissions do not require or pull a Git checkout. `scripts/stand-profile.mjs` translates TFC arguments;
  `scripts/stand-execute.mjs` freezes inputs and adapts results. The old server/client parameters, TFC IDs, chains,
  world-job, cancellation and result layout remain available. Explicit `runtime=worktree` freezes only the TFC
  frontend; its external SDK stays pinned.

On the sender: `TFC_STAND_TARGET` or `~/.config/tfc/minecraft-stand-target.json`, `TFC_STAND_CACHE` — sender setup and
the explicit SDK update steps are in the SDK's own INSTALL.md. `stand-…` IDs route wait/log/cancel to the standalone
transport; existing TFC IDs keep the legacy route. Frontend updates use `stand_runtime update=true` (refuses active
work, protects the queue with its lock).

### Installing the standalone worker (`npm run stand-install`)

`scripts/stand-install.mjs` is the repeatable install/diagnosis step for the worker on the host: it builds the SDK
manifest from the TFC profile, the sender target and the frontend queue, and the SDK performs the install — archive
SHA256, immutable release directory, distribution registration, worker config, systemd unit, profile, target.

```sh
npm run stand-install -- --release 0.9.0                    # unit written, service not switched
npm run stand-install -- --release 0.9.0 --activate restart  # switch the service (only when the queues are free)
npm run stand-install -- --check --release 0.9.0            # read-only diagnosis
```

- `--release <version>` fetches the public archive and checks it against the published `SHA256SUMS`; `--archive <file>
--sha256 <hex>` installs a local archive instead. The release lands in `~/.local/lib/minecraft-stand/<version>-<8
hex>` read-only; re-running the command changes nothing.
- The profile and the sender target are rewritten atomically: only `runnerRoot` and `identity` change, the rest of the
  profile (store, output, environment) is preserved. `--environment <file>` additionally fills the profile's
  environment with the SHA256 of the registered distributions (`{"java": {"version": "21", "distribution": "java21"}}`).
- The switch is refused while any declared queue is busy — the SDK queue (socket) and the frontend queue (files,
  `~/tfc-stand/queue`); the unit is left untouched. If the service does not become ready, the previous unit is
  restored.
- `--check` writes nothing and reports the identity, the queue state, the service and the paths of historical results
  that are no longer readable.
- The helper does not manage the TFC frontend, cron or anything outside the manifest: the frontend switch and its
  rollback stay with the owner of the installation.

For plain world entry, readiness requires `TFC WORLD FRAME` after a completed world render, no screen/overlay and
a loaded player/level. The adapter requires two fresh markers; login or a colourful loading screen cannot pass.
`--load` bounds the interval from login to that visible-world marker.

Acceptance evidence is in dev #430 (Registrate guard, menu/world checks, the OptiCore/Sodium workaround, Euphoria's
`shaderpacks`, Voxy settings; RCON multipart replies, deadlines, cancellation, early exits).

Support: Linux worker and macOS sender. Native Windows is #451.

### Game-chain network isolation (netns, `scripts/stand-netns.mjs`)

Accepted on `test1a` (dev #450, evidence on the task) via a second SDK worker; the production service is unchanged
until flipped deliberately. `bwrap --unshare-net` isolates the game chain: `lo` is the only interface (bwrap raises it
itself), no routes outside loopback, external TCP and DNS fail, loopback TCP (RCON, server, client) works; unix
sockets (queue, X11) are unaffected. Why bwrap: Ubuntu strips capabilities from children of unprivileged user
namespaces (`apparmor_restrict_unprivileged_userns=1`) — a bare `unshare -n` fails, and the user manager silently
ignores `PrivateNetwork=yes`; bwrap's shipped profile allows userns and lo. `worker --proof <file> -- <cmd>` re-runs
`<cmd>` under bwrap, appends the probe (interfaces, routes, external TCP, DNS, loopback; fail → exit 86) and stays the
parent. Setup: `systemd-run --user --unit=minecraft-stand-netns` on `~/tfc-stand/standalone-450/netns/` (own
queue/socket/output, same runner identity and CAS store) + a frontend copy (own `TFC_STAND_QUEUE`,
`TFC_STAND_PROFILE=<netns profile>`, `serve --no-print --no-pull`); the profile freezes into each job at `add` — fix
it before submitting. Evidence per run: the inside probe, an outside check of the live game process
(`/proc/<pid>/ns/net` differs from the host, `net/dev` = lo), SDK passports and logs.

## Profiles that need a flag

A profile whose classpath has **no vanilla client jar** (the old «full profile» run by hand, not the launcher and not
`client-stand`) needs `-Dcustomskinloader.ignorePatchFailure=true`: CustomSkinLoader 15.0.1 then reads no
`version.json`, takes protocol 0 and applies its pre-1.20.2 `SkinManager` / `PlayerTabOverlay` patches. The launcher and
`client-stand` add that jar — there the flag is not needed.

## Not covered

- Board-specific measurement profiles for addon scenes (per-board voltages and timings as scene parameters instead
  of numbers in the scene code) — tracked as #442. Native Windows is tracked as #451.
