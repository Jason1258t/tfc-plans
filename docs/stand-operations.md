# Stand operations on test1a

Use this reference for host access, frontend maintenance and isolated worker setup. Stand architecture, check
selection is in [state/stand.md](state/stand.md); addon scene and acceptance criteria are in
[state/stand-scenes.md](state/stand-scenes.md). SDK installation, sender setup and SDK
updates belong to the standalone [INSTALL](https://github.com/Jason1258t/minecraft-stand/blob/main/INSTALL.md);
follow that source rather than copying its procedures here.

## Host access and prerequisites

Join the host owner's Tailscale network; host identity and toolchain paths are in
[Host `test1a` and access](state/stand.md#host-test1a-and-access).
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

`TFC_QUEUE_REPO` (host code dir) and `TFC_QUEUE_DIR` (queue dir relative to `~`) allow a test copy of the worker:
rsync `scripts/` to another dir, symlink `node_modules` to the print-worker clone, `serve --no-print --no-pull` with
`TFC_STAND_QUEUE` and the print-worker env; move the copy's default stand ports off 25616/25617 or the live print
check takes them («bind failed: Address already in use»).

**Install / stop** (on the host): cron line
`* * * * * $HOME/tfc-stand/print-worker/repo/scripts/stand-queue.sh >> $HOME/tfc-stand/queue/serve.log 2>&1`;
stop = remove the line and `pkill -f 'stand-queue[.]mjs serve'` (the brackets keep `pkill` from matching its own ssh
command).

## Frontend update and recovery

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

## Print worker credentials

Clone `~/tfc-stand/print-worker/repo`, key in `~/tfc-stand/print-worker/env` (600;
`TFC_PACK_URL`, `TFC_PACK_TOKEN`) — key `print-worker`, id `e1c60c9b88ad`, role `worker` (reads the pack, writes
only claim/progress/result; no admin, no site login). Revoke: `tfc admin revoke e1c60c9b88ad` (or on the VPS
`node cli.mjs key revoke …`). A new key: on the VPS `cd /opt/tfc-pack && sudo -u tfcpack env
DATA_DIR=/var/lib/tfc-pack node cli.mjs key add print-worker --role worker`, write it into the env file.

## SDK profile and installed paths

On test1a:

- Installed read-only at `~/.local/lib/minecraft-stand/0.6.2-63a9d267`; code identity
  `63a9d2671817466e84335d010e98ac8165926d6c6eac1c5daff27cba661f36f6`.
- User service `minecraft-stand.service` owns `~/tfc-stand/standalone-430/v061/queue`; this is data, not a checkout.
  Node 24, Java 21 and Xvfb are registered explicitly. Do not copy/move a queue blindly: saved jobs carry absolute
  paths; only immutable CAS blobs may be shared.
- `TFC_STAND_PROFILE=~/tfc-stand/standalone-profile.json` is exported by the TFC frontend's environment file (use the
  expanded absolute path). JSON pins `runnerRoot`, `identity`, `storeRoot`, `outputRoot`, `target` socket/store and
  `environment` references for Java/Minecraft/NeoForge. Register distributions once with the SDK's capture/transfer
  commands, then submit every run through its queue. Health checks verify the running identity.

## Sender configuration

`TFC_STAND_TARGET` or `~/.config/tfc/minecraft-stand-target.json`, and `TFC_STAND_CACHE`, configure the sender.
Follow the SDK's [INSTALL](https://github.com/Jason1258t/minecraft-stand/blob/main/INSTALL.md) for sender setup and
explicit SDK updates. TFC frontend updates are separate: see [Frontend update and recovery](#frontend-update-and-recovery).

## Isolated network worker

`node scripts/stand-netns.mjs worker --proof <file> -- <cmd>` re-runs `<cmd>` under bwrap, appends the probe
(interfaces, routes, external TCP, DNS, loopback; fail → exit 86) and stays the parent. Setup: `systemd-run --user --unit=minecraft-stand-netns` on `~/tfc-stand/standalone-450/netns/` (own
queue/socket/output, same runner identity and CAS store) + a frontend copy (own `TFC_STAND_QUEUE`,
`TFC_STAND_PROFILE=<netns profile>`, `serve --no-print --no-pull`); the profile freezes into each job at `add` — fix
it before submitting. Evidence per run: the inside probe, an outside check of the live game process
(`/proc/<pid>/ns/net` differs from the host, `net/dev` = lo), SDK passports and logs.
