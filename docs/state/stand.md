# State: test stands — whole-pack server, client, queue, addon acceptance

How the Minecraft stands work now, for an agent that has to run a check without running the game. Wider infra index —
[docs/state/infra.md](infra.md); the standalone stand core is documented in its own repository
([README](https://github.com/Jason1258t/minecraft-stand),
[INSTALL](https://github.com/Jason1258t/minecraft-stand/blob/main/INSTALL.md),
[MIGRATION](https://github.com/Jason1258t/minecraft-stand/blob/main/MIGRATION.md)). Operational procedures: [stand-operations.md](../stand-operations.md). Part of [STATE.md](../STATE.md).

**A stand problem** (queue paused, job stuck, bridge refuses, addon acceptance fails, cache/disk) — skill
`.claude/skills/stand-doctor/SKILL.md`: facts first, symptom→tool table, fix ladder and the verified failure classes.

## Which tool for which check

- **Whole-pack server with RCON commands** — MCP `pack_devserver` (runs on the Mac that started the MCP server) or
  `stand_submit kind=server` (queued on `home-server`). With `failFast`/`failOn`/scenario lines the stand judges itself
  (below).
- **Whole-pack client with frames** — `pack_client` (goes through the queue: submit + wait; returns the summary and
  the last PNGs as images; shell: `node scripts/mcp-call.mjs tfc-pack pack_client '{"world":"new"}' --timeout 1500`)
  or `stand_submit kind=client`.
- **Addon in the full pack** — `addon_stand` (`npm run addon-stand`): builds, checks, freezes, submits and judges a
  [scene or a chain](stand-scenes.md).
- **Queue operations** — `stand_submit` / `stand_wait` (one long-poll call until the result; never poll the log or
  `sleep`-loop over SSH; a timeout observes the existing job, it never submits another one) / `stand_log` /
  `stand_jobs` / `stand_runtime`. Shell: `npm run stand-queue -- submit|wait|list|log|cancel|update-runtime`.
- **Local scripts** — `npm run stand` (`scripts/pack-stand.mjs`), `npm run client-stand -- prepare|run|clean`
  (`scripts/client-stand-remote.mjs` → `scripts/client-stand.mjs` on the host), `npm run addon-stand --
run|result|scenes`. `npm run stand:smoke` checks MCP/queue contracts, scene+world rules, frozen retry, checkout
  divergence etc. on fixtures (no Minecraft/SSH/credentials) — run it after changing stand code.

## Host `home-server` and access

Ubuntu `home-server` (`100.109.147.20`, user `master`) is in the owner's Tailscale network; Node.js 24 and Java 21 live in
`~/.local/opt/tfc-stand/{node,java}`. [Host access and prerequisites](../stand-operations.md#host-access-and-prerequisites)
covers verified SSH, linger, NeoForge cache preparation and legacy direct runs. The configured SDK queue owns
staging, ports and cleanup; AutoLab, its Docker containers and Ollama are outside the stand (accepted: other projects).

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

For direct `prepare|run|clean` commands, host paths and lifecycle, see
[Direct client preparation and cleanup](../stand-operations.md#direct-client-preparation-and-cleanup).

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
  [Scenes](stand-scenes.md#scenes-addon-client-checks).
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
- Headless sound option: `ALSOFT_DRIVERS=null` применяется штатно ко всем клиентским прогонам `client-stand.mjs`.
  Null-device OpenAL Soft создаёт устройство и контекст без звуковой карты, звуковой движок остаётся живым (тикает
  экземпляры звука), но слышимого аудиовыхода на headless нет. Нет необходимости в ручном devtest bootstrap
  `JNA setenv(ALSOFT_DRIVERS=null)` в каждом аддоне.

### Scenes (addon client checks)

Scene API, world preparation, enablement and saved-world checks:
[Scenes (addon client checks)](stand-scenes.md#scenes-addon-client-checks).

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

## Stand queue on `home-server`

Agents queue stand runs instead of holding the stand from their session and polling its log: `stand_wait` answers
«done» in one call.

- **TFC frontend** — `stand-queue.mjs serve` from its configured release, kept alive by the host launcher through `flock`.
  Legacy checkout/cron path remains a separate runtime acceptance item (#904); see [stand operations](../stand-operations.md).
  With `TFC_STAND_PROFILE` it does not pull Git or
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

Frontend cron installation, stopping and a separate test copy:
[Frontend installation and test copies](../stand-operations.md#frontend-installation-and-test-copies).

### Queue folder `~/tfc-stand/queue` (`TFC_STAND_QUEUE`)

The [queue script header](https://github.com/Jason1258t/tfc-scripts/blob/main/stand-queue.mjs) is the source for folder layout and dependency/world
handoff rules (`after`, `--world-job`); chain acceptance is described under
[Chains](stand-scenes.md#chains-server-save--restart--client).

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

Use `stand_runtime update=true` for explicit frontend maintenance; SDK health checks on ordinary submissions do not
pull Git. Locking, checkout protections and stale-lock recovery:
[Frontend update and recovery](../stand-operations.md#frontend-update-and-recovery).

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
- **Worker — `home-server`**: `scripts/print-worker.mjs --once`, run by the stand queue worker when it is idle. Claims a
  batch, `fetchPack` if the cached snapshot differs, downloads addon jars by sha256 to
  `~/.cache/tfc-plans/print-addons`, copies pack + NeoForge to `/dev/shm`, runs `printCheck` (survival, restart,
  addons as `mods`) in a child process, heartbeats every minute, posts the result. Child crash or kill → `error` + log
  tail → «неясное». Credentials and key replacement:
  [Print worker credentials](../stand-operations.md#print-worker-credentials).

## Addon acceptance (`addon_stand`)

Build, jar checks, frozen candidates and verdicts:
[Addon acceptance](stand-scenes.md#addon-acceptance-addon_stand).

### Chains: server save → restart → client

Step declarations, jar selection, world artifacts and per-step acceptance:
[Chains](stand-scenes.md#chains-server-save--restart--client).

## Standalone package `@tfc/minecraft-stand`

The source, releases and CI live in [minecraft-stand](https://github.com/Jason1258t/minecraft-stand);
`@tfc/scripts` pins the public release archive by npm integrity — which release, see [tfc-scripts/package.json](https://github.com/Jason1258t/tfc-scripts/blob/main/package.json).
Register distributions explicitly; contracts and installation are in its own docs.

The installed SDK identity, service, queue and frontend profile paths are listed in
[SDK profile and installed paths](../stand-operations.md#sdk-profile-and-installed-paths).

Scene environment (`env` of a scene, the `--env` flag, profile parameters) goes into the step declaration
(`step.env`) and into `env.json` in the candidate; SDK 0.13.0 and newer applies it to the game process in the
standalone profile too. The worker's graphics profile (`display.env`) stays stronger, and the values never touch the
worker's own environment.

Ordinary submissions do not require or pull a Git checkout. `scripts/stand-profile.mjs` translates TFC arguments;
`scripts/stand-execute.mjs` freezes inputs and adapts results. The old server/client parameters, TFC IDs, chains,
world-job, cancellation and result layout remain available. Explicit `runtime=worktree` freezes only the TFC
frontend; its external SDK stays pinned.

Sender configuration and SDK updates: [Sender configuration](../stand-operations.md#sender-configuration).
`stand-…` IDs use the standalone transport; existing TFC IDs keep the legacy route.

### Sender bridge for a second account (SDK 0.10.0)

The standalone worker on `home-server` runs as `master`: its socket is 0600, the CAS store and the results are not readable
by other accounts, and wide ACLs would allow CAS substitution. A sender that works under its own account (the
autonomous OpenCode Worker `ocworker`) gets limited access through a **sender bridge** — a service of the queue owner:

- The bridge has its own Unix socket and a token per sender; it stores only its own data: job ownership (`owners/`) and
  the upload spool (`spool/`). The queue, the runner and the worker configuration are not touched.
- The sender gets submit / wait / log / pull / cancel / retry — only for the job ids it created: another sender's job is
  not listed, cannot be read, cancelled or repeated. Inputs go to the bridge as bytes; it checks SHA256 and puts them
  into the worker's CAS itself, so the sender never writes to the CAS. Results come as a list of files with SHA256 each
  and the sender verifies the downloaded bytes; the `world` tree is not returned by default (`includeWorld=true`).
- The sender gets no OS rights: no master/root, no SSH, no access to the worker's socket, CAS, queue or reports. A
  recreated worker socket does not stop the bridge — it reads the worker address on every request.
- Sender target: `{"kind":"bridge","socket":"…","tokenFile":"…"}`; `TFC_STAND_TARGET` points to a file with it.
  `stand_jobs standalone` shows the worker version, its SHA256 and whether the stand is busy with someone else's job.
- With a bridge target the TFC tools work unchanged (`stand_submit kind=…`, `pack_client`, `addon_stand`, `stand_wait`,
  `stand_log`, `stand_jobs`, `stand_runtime`): the sender prepares the job itself, only the transport differs, and it
  requests the `world` tree for chains. Setup — the owner's profile copy next to the target: see
  [Sender configuration](../stand-operations.md#sender-configuration).

Deployment (catalog, tokens, systemd unit, target file) is described in the SDK's
[INSTALL](https://github.com/Jason1258t/minecraft-stand/blob/main/INSTALL.md#мост-отправителя). The live deployment on
`home-server` belongs to the owner of the installation. Sender and worker identities must match; installed paths and
identity are listed in [SDK profile and installed paths](../stand-operations.md#sdk-profile-and-installed-paths).

Installing and diagnosing the worker on the host:
[Installing the standalone worker](../stand-operations.md#installing-the-standalone-worker).

For plain world entry, readiness requires `TFC WORLD FRAME` after a completed world render, no screen/overlay and
a loaded player/level. The adapter requires two fresh markers; login or a colourful loading screen cannot pass.
`--load` bounds the interval from login to that visible-world marker.

Acceptance evidence is in dev #430 (Registrate guard, menu/world checks, the OptiCore/Sodium workaround, Euphoria's
`shaderpacks`, Voxy settings; RCON multipart replies, deadlines, cancellation, early exits).

Support: Linux worker and macOS sender. Native Windows is #451.

### Game-chain network isolation (netns, `scripts/stand-netns.mjs`)

The production SDK worker on `home-server` isolates game execution by default; the TFC frontend and input preparation
keep host networking. The production profile requires per-run inside/outside evidence. `bwrap --unshare-net` isolates
the game chain: `lo` is the only interface (bwrap raises it itself), no routes outside loopback, external TCP and DNS
fail, loopback TCP (RCON, server, client) works; unix
sockets (queue, X11) are unaffected. Why bwrap: Ubuntu strips capabilities from children of unprivileged user
namespaces (`apparmor_restrict_unprivileged_userns=1`) — a bare `unshare -n` fails, and the user manager silently
ignores `PrivateNetwork=yes`; bwrap's shipped profile allows userns and lo. Worker setup and evidence collection:
[Isolated network worker](../stand-operations.md#isolated-network-worker). The isolation wrapper lives in the systemd
drop-in, and the worker installation updates that drop-in together with the release — the wrapper survives a release
update without manual edits.

## Reports

SDK workers from 0.8.0 form one report per terminal job in `<queue>/reports/<stand-id>/`, indexed in
`<queue>/reports.db`: timestamp, name, author, decision summary and acceptance verdict. Files include the declaration,
passport, results, logs, frames and scenario scripts; worlds are excluded. Declarations accept `report.name` and
`report.decision` (a short explanation supplied by the agent); TFC queue jobs use their `note`.
The frontend publishes missing reports once a minute to the pack server with its worker key; delivery errors remain
in the frontend log and retry on the next pass. `npm run stand:reports -- --job <stand-id>` publishes one report;
`--dry-run --out <dir>` saves its ZIP without publishing. Connection comes from `--target`, `TFC_STAND_PROFILE` or the
sender target. Publication preserves report time and author, checks file hashes and skips already published IDs.
The site exposes «Разработка» → «Отчёты стенда»; storage and access are in [pack-server.md](../pack-server.md).

## Profiles that need a flag

A profile whose classpath has **no vanilla client jar** (the old «full profile» run by hand, not the launcher and not
`client-stand`) needs `-Dcustomskinloader.ignorePatchFailure=true`: CustomSkinLoader 15.0.1 then reads no
`version.json`, takes protocol 0 and applies its pre-1.20.2 `SkinManager` / `PlayerTabOverlay` patches. The launcher and
`client-stand` add that jar — there the flag is not needed.

## Not covered

- Native Windows is tracked as #451.
