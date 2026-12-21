# State: addon scenes and whole-pack acceptance

Part of [STATE.md](../STATE.md). For server/client launch, queue, frozen inputs and logs, read
[stand.md](stand.md); host maintenance is in [stand-operations.md](../stand-operations.md).

## Scenes (addon client checks)

`tfc-addons/stand-scene/src/tfc/stand/scene/Scene.java` (в репозитории tfc-addons) is shared source compiled into an addon's `devtest` source set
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

scene.env из scenes[].env stand.json и флаг --env CLI addon-stand уходят в декларацию шага (step.env) и файлом env.json в кандидата; SDK 0.13.0 и новее применяет их к процессу клиента сцены в любом режиме, включая самостоятельный профиль. Профили (profiles) задают STAND_BOARD_* каждому заданию серии тем же путём. Переменные действуют ТОЛЬКО на процесс этой сцены/задания, не на глобальное окружение worker, и отдельно от env сборки Gradle (buildJars).

Звуковой lifecycle ≠ прослушивание. На headless-стенде OpenAL с null-backend (ALSOFT_DRIVERS=null) создаёт настоящее устройство и контекст, звуковой движок жив и тикает экземпляры звука, но слышимого аудиовыхода нет. Проверки жизненного цикла звука (создание/тиканье sound instances) возможны; «услышать звук» на headless нельзя.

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
- **Builder Tools check stays separate.** `builder-tools-mod/test-client.sh` (в tfc-addons) is an addon dev test, not a pack
  check: ModDevGradle `runClient` from sources with the `devtest` source set (not in the release jar), a few mods
  (addon `libs/`, optionally TFC + Patchouli), assertions in code (`BTCLIENT OK/FAIL`). The client stand answers a
  different question — does the released jar work in the full pack (250 jars, KubeJS, production launch).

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
  commit and dirty count, `released=false`, `runtimeChecked`, job id, task). The directory follows
  `TFC_ADDON_STAND_CACHE` when set (the stand smoke uses its own temp cache and never the user's); the file is written
  atomically and a broken/empty entry is skipped when searching by job instead of breaking the call.
- **Job**: client queue job with both frozen jars, `--exclude` of the snapshot copy (prefix from the card's `jar`),
  `--scene`, `timeout` (1500 s or the scene's). Returns the job id; `wait=N` judges in the same call.
- **result** `job=<id>`: waits (long-poll) and judges: job ended without error, `SCENE END PASS <scene>`, no crash
  report, both frozen file names in «свои:», no unexpected fail line (`SCENE FAIL`, `<X>CLIENT … FAIL` — old
  `EECLIENT FAIL` style, `ASSERTFAIL`, scene `failOn`), every scene `expectFail` regex matched (negative controls must
  fail), at least one `SCENE SHOT` and each came back as a PNG whose luminance spread is not flat (an empty/black
  frame fails; byte-identical frames are noted), scene `shots` present. Writes `verdict.json` and `evidence/`
  (summary, `latest.log`, `client.log`, frames) next to the frozen jars; `task=<dev id>` attaches `evidence/` +
  `verdict.json` as one `*.report.zip` to the work-log task, so the site opens it in the report viewer (chains too;
  their `evidence/<step>/world` folders make it a few MB, the limit is 50 MB).

`<addon>/stand.json` в tfc-addons (optional, per addon; without it a scene still runs with defaults): `"scenes": { "<name>":
{ note, timeout, env, classes, shots, expectFail, failOn, profiles } }` and `"chains": { "<name>": { note, env, classes, steps } }`.
`profiles` — array of `{ id, nominal, voltage: { min, max } }` (board parameters instead of numbers in scene code):
the scene is submitted as one queue job per profile with `STAND_BOARD_NOMINAL`, `STAND_BOARD_VOLT_MIN`,
`STAND_BOARD_VOLT_MAX` in its env (one build and freeze for all); the result waits for every job and judges per
profile (`verdict.json` `profiles[]`, evidence per profile).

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
- Example: `ee-extras-mod/stand.json` в tfc-addons, `rectifier-restart` — build + measure + save → a new server process on
  that world checks the blocks (`execute if block …` with `failOn: Test failed`) and the measurement → the client logs
  in.
