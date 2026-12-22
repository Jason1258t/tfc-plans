# Stand operations on home-server

Use this reference for host access, frontend maintenance and isolated worker setup. Stand architecture, check
selection is in [state/stand.md](state/stand.md); addon scene and acceptance criteria are in
[state/stand-scenes.md](state/stand-scenes.md). SDK installation, sender setup and SDK
updates belong to the standalone [INSTALL](https://github.com/Jason1258t/minecraft-stand/blob/main/INSTALL.md);
follow that source rather than copying its procedures here.

## Host access and prerequisites

Join the host owner's Tailscale network; host identity and toolchain paths are in
[Host `home-server` and access](state/stand.md#host-home-server-and-access).
The Mac keeps the host key under the host's LAN address, so SSH reuses that entry with `HostKeyAlias` and host key
checking stays enabled:

```bash
tfc_ssh() {
  ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o HostKeyAlias=192.168.0.101 "$@"
}
tfc_host=master@100.109.147.20
```

- If IPv4 SSH is flaky, the advertised Tailscale IPv6 route works with the same verified host key: transfers use a
  fixed rsync destination alias that carries the real `HostName`, with the user passed separately; host key checking
  stays on. Full saved results (long logs, summary, PNG, worlds) come back over the same path.
- `maven.neoforged.net` times out on `home-server` — accepted: the loader comes from the pack server's fat installer
  (client stand `prepare`, `tfc admin neoforge build`) or `libraries/` is synced from a working NeoForge stand cache of
  the same loader version (`~/.cache/tfc-plans/stand/neoforge-<version>/libraries/` on both hosts; the source must
  contain that version's `unix_args.txt`).
- `loginctl enable-linger master` is required: with the default `RemoveIPC=yes` the user manager recursively removes
  `/dev/shm` files (staged runs and their logs) when the last SSH session closes. Verify
  `loginctl show-user master -p Linger` → `Linger=yes`. Cron still starts the queue worker; the worker removes its own
  staged files after runs.
- One stand run at a time on the default ports 25616/25617; concurrent checks need separate `TFC_STAND_DIR` values and
  separate port pairs.

For legacy direct runs without `TFC_STAND_PROFILE`, use `npm run stand` / `npm run client-stand` on a prepared host.
The configured queue uses the [standalone SDK](#sdk-profile-and-installed-paths).

## Direct client preparation and cleanup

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

## Frontend installation and test copies

`TFC_QUEUE_REPO` (frontend code directory), `TFC_QUEUE_SCRIPT` (entrypoint), `TFC_QUEUE_ENV` (protected host env)
and `TFC_QUEUE_DIR` (queue directory) identify the actual installed frontend. For an isolated test install the pinned
`tfc-scripts` release in a separate directory, with its own dependencies, queue and data; use `serve --no-print --no-pull`
and distinct stand ports. Never symlink dependencies to the live frontend.

For the standard SSH sender, configure the optional `legacyQueue` object in the private SDK target JSON
(`TFC_STAND_TARGET` or `~/.config/tfc/minecraft-stand-target.json`). It adds no credentials and leaves the SDK target
fields intact:

```json
{
  "legacyQueue": {
    "repo": "/opt/example-release",
    "env": "/home/operator/stand/env",
    "script": "node_modules/@tfc/scripts/stand-queue.mjs"
  }
}
```

This is a route fragment, not a replacement for the existing SSH target. `repo` and `env` are absolute POSIX paths
with no traversal or shell characters; `script` is the canonical relative queue entry (`stand-queue.mjs` or the installed
package entry above). Explicit `TFC_QUEUE_REPO`, `TFC_QUEUE_ENV`, `TFC_QUEUE_SCRIPT` override the corresponding values.
For a different explicit `TFC_CLIENT_HOST`, supply all three paths explicitly. The site launcher refuses malformed
routes; if the optional field is absent, it leaves the existing environment unchanged. No overlay for unrelated commands,
workspace audit or SDK bridge targets without a legacy route.

The host cron/service must point at the pinned standalone frontend (`stand-queue.sh` / `stand-queue.mjs` in its release),
not `tfc-plans/scripts/`. The old `~/tfc-stand/print-worker/repo/scripts/…` path is a legacy route until the operator
verifies the effective installation and safely migrates it (#904). Do not stop a running game or print job; use the
maintainer procedure below and retain rollback of the exact old frontend configuration. Avoid broad process matching.

## Frontend update and recovery

For a legacy Git-based queue checkout that tracks `origin/main`, an old clean main found diverged is preserved as an `archive/stand-before-…`
branch while `main` moves to `origin/main`. Update without manual git surgery — host
`node scripts/run.mjs stand-runtime.mjs --update`, Mac `npm run stand-queue -- update-runtime [--no-wait]`, MCP
`stand_runtime update=true`. This legacy updater is not the independent release installer. The update checks `stand_jobs`/`current` itself: refuses an active job or print check and
a dirty checkout or `index.lock`; stops the idle worker and holds the queue flock so cron cannot restart it
mid-update; fetches `origin/main` and fast-forwards; runs `npm ci` when `package-lock.json` changed; verifies the
checkout and waits for the new `worker.head`. Never `reset --hard` on unreviewed changes. `--recover` handles an old
empty `.git/index.lock`: it refuses a busy queue/live worker, a recent/nonempty/active lock and local
changes/commits/divergence, and saves the stale lock to `queue/stale-index-lock-<time>` before fast-forwarding.
With `TFC_STAND_PROFILE`, submission/status calls check installed SDK health and identity without Git; the checkout
checks above are explicit frontend maintenance. Without a profile, submission also checks checkout/upstream SHAs,
divergence, branch, tracked changes and loaded worker SHA. Local commits are never discarded automatically.

## Print worker credentials

Clone `~/tfc-stand/print-worker/repo`, key in `~/tfc-stand/print-worker/env` (600;
`TFC_PACK_URL`, `TFC_PACK_TOKEN`) — key `print-worker`, id `e1c60c9b88ad`, role `worker` (reads the pack, writes
only claim/progress/result; no admin, no site login). Revoke: `tfc admin revoke e1c60c9b88ad` (or on the VPS
`node cli.mjs key revoke …`). A new key: on the VPS `cd /opt/tfc-pack && sudo -u tfcpack env
DATA_DIR=/var/lib/tfc-pack node cli.mjs key add print-worker --role worker`, write it into the env file.

## SDK profile and installed paths

On home-server:

- Installed read-only at `~/.local/lib/minecraft-stand/0.12.2-1b189421`; code identity
  `1b1894211d94b4f5a114e42d031aed99d701010f12b48a6b3377bb62888686ac`.
- User service `minecraft-stand.service` owns `~/tfc-stand/standalone-430/v061/queue`; this is data, not a checkout.
  Node 24, Java 21 and Xvfb are registered explicitly. Do not copy/move a queue blindly: saved jobs carry absolute
  paths; only immutable CAS blobs may be shared.
- `TFC_STAND_PROFILE=~/tfc-stand/standalone-profile.json` is exported by the TFC frontend's environment file (use the
  expanded absolute path). JSON pins `runnerRoot`, `identity`, `storeRoot`, `outputRoot`, `target` socket/store and
  `environment` references for Java/Minecraft/NeoForge. Register distributions once with the SDK's capture/transfer
  commands, then submit every run through its queue. Health checks verify the running identity.

## Installing the standalone worker

`scripts/stand-install.mjs` is the repeatable install/diagnosis step for the worker on the host: it builds the SDK
manifest from the TFC profile, the sender target and the frontend queue, and the SDK performs the install — archive
SHA256, immutable release directory, distribution registration, worker config, systemd unit, profile, target. The SDK's
own contract and boundaries are in its [INSTALL](https://github.com/Jason1258t/minecraft-stand/blob/main/INSTALL.md).

```sh
npm run stand-install -- --release 0.12.1                     # unit written, service not switched
npm run stand-install -- --release 0.12.1 --activate restart  # switch the service (only when the queues are free)
npm run stand-install -- --check --release 0.12.1             # read-only diagnosis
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
- The network-isolation drop-in `~/.config/systemd/user/minecraft-stand.service.d/network.conf` is installed together
  with the release: the SDK updates the release directory inside it and leaves the bwrap wrapper, the proof file and
  every other line untouched. The effective start command (unit plus all drop-ins, by systemd rules) is checked against
  the new release: a drop-in that still points at the old code stops the switch instead of silently running the old
  worker. On any failure (busy queue, foreign start command, identity mismatch, worker not ready) the previous unit,
  drop-in, profile and target are restored.
- Drop-in support lives in the pinned SDK (0.11.0 and newer): update the checkout's dependencies (`npm ci`) before the
  update — an older SDK ignores drop-ins and the installation refuses to run.
- `--netns-wrapper <file>` sets another isolation wrapper; when the drop-in is missing it is created from the wrapper
  (`--netns-proof <file>` for the evidence file). By default the wrapper installed on the host
  (`~/.local/lib/tfc-stand-netns/stand-netns.mjs`) is used; without a wrapper a missing drop-in is left alone.
- The helper does not manage the TFC frontend, cron or anything outside the manifest: the frontend switch and its
  rollback stay with the owner of the installation.

## Sender configuration

`TFC_STAND_TARGET` or `~/.config/tfc/minecraft-stand-target.json`, `TFC_STAND_CACHE` (declarations) and `TFC_STAND_RESULTS`
(queue results; under a bridge also the sender's own jobs) configure the sender.
Follow the SDK's [INSTALL](https://github.com/Jason1258t/minecraft-stand/blob/main/INSTALL.md) for sender setup and
explicit SDK updates. TFC frontend updates are separate: see [Frontend update and recovery](#frontend-update-and-recovery).

The target file holds one JSON object — the direct worker (`kind: local` with `socket` and `storeRoot`) or a sender
bridge (`kind: bridge` with `socket` and `token` or `tokenFile`). A bridge target is used by a sender that has no rights
to the worker's socket, CAS and results (the autonomous worker `ocworker`):

```json
{
  "kind": "bridge",
  "socket": "/run/minecraft-stand/bridge.sock",
  "tokenFile": "/var/lib/ocworker/agent/.config/tfc/stand-bridge.token"
}
```

- The bridge is a service of the queue owner (on `home-server` — `master`): its own socket, a token per sender, job
  ownership and upload spool in its own directory. It changes nothing in the queue, the runner or the worker
  configuration, and it does not give the sender any OS rights. Its setup (catalog, tokens, systemd unit, target file)
  is in the SDK's [INSTALL](https://github.com/Jason1258t/minecraft-stand/blob/main/INSTALL.md#мост-отправителя).
- Check the connection from the sender side: `node cli.mjs bridge check --target <file>` — version, readiness and the
  sender's own jobs. `stand_jobs standalone` (MCP) shows the same state in Russian.
- The worker must be the same release as the sender's SDK: a declaration carries the runner identity, and the bridge
  refuses a job whose runner differs from the installed worker. The installed version and identity on `home-server` are listed in
  [SDK profile and installed paths](#sdk-profile-and-installed-paths).

**Bridge mode.** With a bridge target the TFC tools change transport, not answers: `stand_submit kind=…`, `pack_client`,
`addon_stand`, `stand_wait`, `stand_log`, `stand_jobs` and `stand_runtime` go through the bridge and never use SSH. The
sender does what the queue executor does on the host (`scripts/stand-bridge.mjs`): pins the pack snapshot, translates the
stand arguments into a declaration, freezes the inputs into its own store and hands the missing blobs to the bridge; the
results come back in the usual layout. It needs `TFC_PACK_URL` / `TFC_PACK_TOKEN` (the snapshot comes from the pack
server) and one file next to the target — `stand-bridge-profile.json`, a copy of the owner's `standalone-profile.json`:
the sender takes `environment` and `networkIsolation` from it and substitutes its own paths and SDK identity.

- Copy the profile when the bridge token is issued: `<target dir>/stand-bridge-profile.json`, readable by the sender. It
  matters again only when the registered distributions change (Java, Minecraft, loader). `stand_runtime` names a missing or
  invalid profile and an SDK package that differs from the worker's release (`npm ci` in the sender's checkout).
- Jobs live in `~/.cache/tfc-plans/stand-queue` (`TFC_STAND_RESULTS`): `jobs/<id>/` records, `packs/`, `store/` and the
  results `<id>/` in the same layout as the legacy route; the last 40 finished jobs are kept. A step with `after` or
  `--world-job` is handed to the worker at its first wait, after the previous step has passed — the SDK has no dependencies
  between jobs, and the previous world must exist before the freeze. A step whose dependency failed is cancelled without
  submission.
- Not available to a bridge sender: the worker's reports (publishing stays with the queue owner) and
  `stand_runtime update=true` — the queue checkout belongs to the owner.

## Isolated network worker

The production `minecraft-stand.service` starts under `bwrap --unshare-net` through
`~/.local/lib/tfc-stand-netns/stand-netns.mjs`. The service drop-in
`~/.config/systemd/user/minecraft-stand.service.d/network.conf` replaces only `ExecStart`; the pinned SDK release,
queue, CAS store and Unix socket stay the same. The drop-in is part of the installation manifest: a release update
rewrites the release directory inside it and keeps the rest of the file, so the isolation wrapper survives the update
without manual edits. Update the wrapper and its sibling `stand-network-evidence.mjs` from clean shipped `main`, never
from an agent worktree. Restart only with both the TFC queue/current and SDK queue idle; a queued SDK job is also
busy. `ExecStartPre` recovery remains outside the namespace.

The default applies to the **game executor**: only loopback is available for RCON and local server/client traffic.
The TFC frontend, snapshot/CAS transfer and distribution registration keep host networking. Tests that actually
require an external service need a separately selected networked worker; a failed isolation probe must never cause
an automatic networked retry. Global firewall, Tailscale, Docker and other host services are unchanged.

`node scripts/run.mjs stand-netns.mjs worker --proof <file> -- <cmd>` checks interfaces, routes, external TCP, DNS and
loopback before starting `<cmd>` (failure → exit 86). The stable production proof is
`~/tfc-stand/standalone-430/v061/proof/netns-proof.txt` plus its `.json` sidecar. The outside parent samples its live
Java descendants every 500 ms, checks `/proc/<pid>/ns/net` differs from the host and matches the inside probe, and
checks interfaces and IPv4/IPv6 routes are loopback-only. A violation or observation error stops the worker.

Each SDK result directory receives `network-isolation.json` with the inside probe and outside Java observations.
Observations accumulate across steps of the same SDK run, including gaps without a live JVM; recovery attempts
keep separate evidence files.
It is copied into TFC results alongside the unmodified SDK passport and logs. The production TFC profile has
`networkIsolation: "required"`: absent/invalid evidence (including no observed Java) fails TFC acceptance, rather
than claiming an isolated run. Very short JVM processes may finish between samples; these are not accepted without
an observation. This is network isolation, not filesystem or Unix-socket isolation.

The temporary `minecraft-stand-netns.service` from the acceptance setup is stopped; its
`~/tfc-stand/standalone-450/netns/` queue and proof remain as archived evidence, not an active spare executor.
