# packages/minecraft-stand — `@tfc/minecraft-stand`

The test stand core: job contract, input store and freezing, runner, game backends, queue, transport, step adapters.
Node ≥22, **no npm dependencies, no Firebase, no git, no TFC settings** — the folder is installed on a worker as a
released archive and must run without a checkout or `node_modules`. Its own docs: [README.md](README.md) (job format,
backends, adapters, queue), [INSTALL.md](INSTALL.md), [MIGRATION.md](MIGRATION.md); how it is used from here —
[docs/state/stand.md](../../docs/state/stand.md).

- Imports: `node:*` builtins and this folder's own modules only. No `@tfc/*`, no `../..` — `npm run boundaries` checks
  it. Anything TFC-specific (a pack config, an overlay, a KubeJS scenario) is a **job input or a step adapter**, never
  core code.
- Entry points: `cli.mjs` (`node cli.mjs` prints the commands: identity, archive, validate, capture, freeze,
  transfer, run, serve, submit, wait…), modules by `./*.mjs` through `exports` (`@tfc/minecraft-stand/<module>`); `scripts/` is the only dependent
  (`stand-declaration.mjs`, `stand-queue.mjs`).
- **Any code change changes the runner identity.** `identity` hashes every `.mjs`, `.java` and `package.json` of the
  folder (`identity.mjs`), so a run passport names exactly the bytes that verified it. A change of behaviour — a new
  adapter, backend or check type — goes with a `version` bump in `package.json` (skill `release`).
- `archive` is reproducible (fixed names, modes, timestamps): the same code must give the same SHA256 on any machine.
  Check after a change: `node cli.mjs archive --out /tmp/a` twice — the two archives must be byte-identical, and
  `identity` of an unpacked copy must equal the repo's.
- Verification without Minecraft or SSH: `npm run stand:smoke` (repo root; also in CI). Real game acceptance runs on
  `test1a` through the queue — see [docs/state/stand.md](../../docs/state/stand.md); what is not accepted yet is
  tracked as #430.
