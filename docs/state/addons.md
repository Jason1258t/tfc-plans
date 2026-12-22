# State: pack addons

Part of [STATE.md](../STATE.md). How addons are built and released — [docs/addons.md](../addons.md), skills `addon-dev`
and `addon-release`. Version history and changelogs — the site («Версии» tab of each addon) and GitHub Releases of
tfc-addons; the step-by-step story of a change — the dev tracker. Nothing dated lives here.

## Where things are

- sources — repo [tfc-addons](https://github.com/Jason1258t/tfc-addons), отдельный репозиторий (не подмодуль); один
  каталог `<name>-mod/` на аддон; локально — `TFC_ADDONS_DIR` или явный путь `addon=<папка>`
- catalog — `addons-catalog.json` в корне tfc-plans (тег `catalog-…`, архив и sha256/размер) → снимок карточек
  `src/data/addonsCatalog.json` (`node scripts/run.mjs addons-index.mjs --snapshot`), который читает сайт
- card — `addon.json` в папке аддона (id, version, jar, sha256, `side`, `blocks` для страницы) — field meanings in
  [docs/addons.md](../addons.md#поля-addonjson); на сайте — карточка из снимка (`source: tfc-addons/<папка>`)
- jar — pack-server blob by sha256 (not in git); сайт кладёт текущий проверенный jar в `/addons/` (`verified: false` не
  попадает в список)
- version record — Firestore `addonVersions/{mod}@{ver}`: changelog for players, status draft/released/withdrawn,
  `checked` + note, jar {file, sha256, size}; players edit text fields on the «Версии» tab
- page — `/addons/<mod>` — Firestore guide `addon-<mod>` (section `addon`, widget `::addon-block`), editable on the site
- internals — `README.md` аддона в репозитории tfc-addons — how it works, what is verified, test commands
- tools — MCP `addons_list`, `addon_check` (release check), `addon_versions`, `addon_version_get/put`, `addon_stand`
  (full-pack acceptance); `tfc addons`, `tfc pull addons`, `tfc admin addon upload`

`tfc pull addons <mod>@<ver>` installs and pins a version (`state.addonPins`), `@latest` unpins, withdrawn versions are
skipped. `pack-release.mjs` lifts addon changelogs into pack-update records for «from < v ≤ to» (`formerIds` maps an old
mod id to the new one; a rollback is marked). The pack server's `/site/addons` serves versions to `tfc`; without a key only
the current version is downloadable.

### Betas

A version with a `-beta.N` tail is a beta: compared numerically (`beta.10` > `beta.2`, all < the release), never the
latest release, skipped by patch notes unless it is the from/to version itself. `tfc addons install <mod>@beta` pins
«beta» — every pull brings the newest released beta or a newer release; `@latest` unsubscribes. `/site/addons` hides betas
without `beta=1`, so an old `tfc` never takes a beta for the latest; `tfc publish` refuses a beta jar not already in the
snapshot without `--allow-beta`; `addon_check` refuses a beta in the card. Procedure — skill `addon-release`.

## Addons

Versions are those of the cards in the pinned catalog snapshot (`src/data/addonsCatalog.json`); the site shows the released ones. «Check» — the scripts that verify the
addon without the game; flags in parentheses are environment variables its scripts take.

- **`ee_extras` EE Extras** — electrics for Electro Energetics: rectifiers, converters, cables and power lines, boards
  (PCB), machines, controls. Checked: `test-server.sh` (`/rectest …`), `test-client.sh`, `stand.json`; flags
  `MICROTICKS`, `TFC`, `DESTROY`, `OLD_JAR`, `KEEP`. former id `ee_rectifier` (aliases kept); replaces 2 pack files; EE
  device API — [docs/addons.md](../addons.md#блок-устройство-electro-energetics)
- **`destroy_extras` Destroy Extras** — chemical machines on Destroy: membrane electrolyzer (IE-style multiblock),
  etching bath, metallurgical processor, gas hardware. Checked: `test-server.sh` (`/destroyextratest …`),
  `test-client.sh`, `stand.json`; flag `PROFILE` (`EE_VERSION`/`VERSION` come from gradle.properties). The laboratory
  fluid interface processes
  separate batches of 25–1000 mB at 120 V / 1 A. It identifies etching solution using the bath's Fe(III) criterion,
  keeps the original Destroy composition and volume, and passes unrecognised fluids through unchanged. Input is on
  the player's right and output on the left when facing the front panel; a partial batch starts on right-click or
  after a pause in filling. Right-click discards an input remainder below 25 mB; it otherwise waits for topping up. The etching bath consumes the actual reagent in the identified fluid and returns spent
  Destroy mixture. The etching bath shows the state of each of the four board slots,
  the mask, the working solution (volume, Fe(III) actual vs minimum) and the spent capacity independently — without a
  complete set — and the reason it waits; the full server route (electrolyzer gas ports → Vat → bath → L1 board) passes
  on the whole-pack stand. Open — tracked as #415: the player-specific idle cause is not reproduced, and a Create pump
  network feeding the bath is not verified (the passing route used fluid capabilities at the real ports). Electrolyzer
  rating 300 V / 8 A (270–330 V); an animated green panel, bubbles at the inspection windows, sparks at the terminals
  and quiet bubbling sound indicate actual electrolysis and stop when it waits or is dismantled. The panel works
  independently of particle settings. Model requirements — the addon's README, «Модели (OBJ)».
- **`destroy_bridge` Destroy Bridge** — the TFC / EE / Create boundary for Destroy chemistry: process power device,
  salt-water and HCl adapters, atomic fluid operations. Checked: `test-server.sh` (jar names in the script are stale —
  #600); flags `PROFILE`,
  `RCON_PORT`/`SERVER_PORT`. development dependency of Destroy Extras; the test controller is not in the release jar.
- **`create_aeronautics_extra` Create Aeronautics Extra** — on-board systems: avionics boards, flight computer, fuel
  system (CDG fuel, pumps, hoses) Checked: `test-server.sh`, `stand.json`; flags `SABLE`, `KEEP`, `MODS`. ships are
  Sable sub-levels — [docs/addons.md](../addons.md#корабли-create-aeronautics-sable)
- **`ie_extras` IE Extras** — blocks for Immersive Engineering: analog heater, basin heating, beamhouse. Checked:
  `test-server.sh`, `stand.json`. the TFC crucible never cools on a dev server (its calendar stops without players) —
  that part can only be checked in game.
- **`small_diesel` Small Diesel** — small engines for Create Diesel Generators; jerrycan. Checked: `test-server.sh`;
  flags `NO_EE`, `NO_IE`, `KEEP`. optional EE dependency in a separate package, loaded only when EE is present.
- **`better_fluids` Better Fluids** — tank sections, taps and interfaces for Create and Better Fluids tanks; library
  tankers. Checked: `test-server.sh`, `test-client.sh`; flag `EXTRA`. Schematic printing details — the addon's README,
  «Особенности».
- **`miner_tools` Miner Tools** — miner's gear: belt with group toggles and list modes. Checked: `test-server.sh`; flag
  `PORT` (game port = PORT + 100)
- **`builder_tools` Builder Tools** — builder's belt: place the last block in each hand, hold LMB to build. Checked:
  `test-server.sh`, `test-client.sh`; flags `PORT` (game port = PORT + 100), `MODS`. devtest module is not in the
  release jar.
- **`host_tools` Host Tools** — `/host`, close the world to the network, ping with numbers. Checked: `test-server.sh`,
  `test-client.sh`; flag `EXTRA_MODS`. `hostOnly`; ping is probed by its own `PingProbe` because Packet Fixer slows the
  vanilla one.
- **`rw_host_fix` TFC Real World: Host Fix** — fixes of the «host world» (registry race with Cold Sweat on join)
  Checked: `build.sh`, `test-server.sh`; flags `NO_COLDSWEAT`, `EXTRA_MODS`, `JVM_ARGS`. `hostOnly`; replaces
  `eratosthenes_portal_clamp.js`.
- **`perf_fix` Perf Fix** — fewer server lags: patches JourneyMap shared maps and TFC octopus. Checked:
  `test-server.sh`; flags `OFF`, `KEEP`, `MODS`. mixin addon.
- **`stress_fix` Create: Stress Fix** — phantom load after a re-login. Checked: `test-server.sh`; flags `OFF`, `KEEP`.
  `/stressfix` command.
- **`schematic_fix` Create: Schematic Fix** — the cannon no longer eats blocks. Checked: — (build only) mixin addon.
- **`incinerator` Incinerator** — waste incinerator with redstone off-switch. Checked: `test-server.sh`; flag `NO_MODS`.
  leaves 15 % residue (tag `incinerator:residue`)
- **`pyrofuel` TFC Pyrofuel** — industrial pyrofuel: briquettes, pyrogel, liquid fuel line. Checked: `test-server.sh`.
- **`ee_overheat` EE Heater Overheat** — the EE heater reaches superheated. Checked: — (`build.sh`, javac only) built
  against stubs, no Gradle.
- **`frontier` Frontier** — the «factoria»: fixed 23-part multiblock, craftable construction parts and market stall,
  persistent controller ownership and market/NPC/turnover data. GUI, market selection, NPC behaviour and economy remain
  in #398. Checks: the addon's README and `stand.json`. Beta builds are installed by `frontier@beta`; the stable card
  stays unpublished (no sha256).
- **`debug_tools` Debug Tools** — vein locate / check commands (`vein find`, `vein check`, `ore`) Checked: —. `manual`:
  install by name only; results are logged as `[tfcdebug]` because RCON misses deferred output.
- **`tp_trace` TP Trace** — teleport diagnostics. Checked: —; `build.sh` is stale — its classpath points to the removed
  `../ee-rectifier-mod` (#600). `unlisted`, server side.

`stress-test-mod` is a client-stand load mod (no `addon.json`), used when Stress Fix was verified; not a released addon.

### Ports

Each `test-server.sh` sets `RCON_PORT` and `SERVER_PORT`; `builder-tools` and `miner-tools` also accept `PORT` (RCON,
game default = `PORT` + 100). Read defaults from the scripts:
`rg -n '^(RCON_PORT|SERVER_PORT|PORT)=' "$TFC_ADDONS_DIR"/*/test-server.sh` (или в папке аддона).
Only `destroy-bridge` / `destroy-extras` intentionally share defaults: both scripts start the pair together, so choose
different ports to run them concurrently. Every script checks both ports through `check-test-ports.py` в корне tfc-addons before
building or changing its run directory; it requires Python 3 and `lsof`. An occupied port stops the script; set
`RCON_PORT` / `SERVER_PORT` for another instance. The check does not reserve ports until the server binds them.

## What is not checked in game

The agents cannot run the game. For every addon the host's in-game checks are listed in its dev task in the tracker
(`dev_list query=<mod>`); the site page's «Не проверено» section says the same to players.
