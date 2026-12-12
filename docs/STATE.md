# Current state — index

Read this at session start; open a topic file only when the task touches it. Files describe **how things are now** — no
history: what was done, when and how it was verified is in the dev tracker (`dev_list`, `dev_get`), versions and
changelogs are in GitHub Releases and on the site. Sizes are for deciding what to open; `npm run agent:docs` recomputes them.

## Waiting for the host → dev task #435

Everything only the host can do (install on the server, check in game, apply a config, decide on a limitation) is the
checklist of dev task **#435** in status `review`. New host actions go there as checklist items (`dev_check add=`),
never into a doc.

## Topic files (`docs/state/`)

- [site.md](state/site.md) — site topic index; open only the relevant page:
  - [ui](state/site-ui.md) — 17 KB — navigation, player-key access, branding, theme, shared components, onboarding,
    analytics, map, updates and Firebase.
  - [tasks](state/site-tasks.md) — 15 KB — player tasks, Markdown plans/editor, file storage, development tasks,
    attachments and ZIP reports.
  - [schematics](state/site-schematics.md) — 14 KB — schematic library, replacements, layer editor, 3D rendering,
    copycats and export.
  - [builder](state/site-builder.md) — 9 KB — building generation, volumes, roofs, palettes, roles, brush and library
    integration.
  - [datapacks](state/site-datapacks.md) — 4 KB — datapack and KubeJS editing, recipe templates, tags, validation and
    install selection.
  - [reference](state/site-reference.md) — 8 KB — items and recipes, fuel, food, quests, geology, botany, multiblocks
    and electricity.
  - [guides](state/site-guides.md) — 9 KB — guide catalogue, article sections, embeds, shared structure viewer,
    chemistry and electricity articles.
- [stand.md](state/stand.md) — 23 KB — server/client launch, queue, pinned inputs, logs, print checks and SDK.
  Addon scenes and acceptance — [stand-scenes.md](state/stand-scenes.md) (11 KB); host maintenance —
  [stand-operations.md](stand-operations.md).
- [infra.md](state/infra.md) — 25 KB — data builders, file storage, the pack server (VPS), config edits, proposed pack
  updates, dev tracker, multi-agent setup, integration with the autonomous worker (code and CI in
  [opencode-worker](https://github.com/Jason1258t/opencode-worker); operations in its README).
- [cli.md](state/cli.md) — 15 KB — the `tfc` program: how its commands behave — pull, addons, reports, launcher
  integration, datapacks, upgrade, install.
- [addons.md](state/addons.md) — 9 KB — what each addon is, how it is checked, its quirks, ports.
- [icons.md](state/icons.md) — 3 KB — item icons: the 3D renderer, hidden items.

## References (`docs/`) and rules

- code map, data pipeline, packages, Firestore — [architecture.md](architecture.md) (15 KB)
- MCP `tfc-pack`: connection, data sources, the usual path, limits — [mcp.md](mcp.md) (12 KB); tool notes by section
  — [mcp-tools.md](mcp-tools.md) (26 KB — read by section); formats of single tools —
  [mcp-tool-details.md](mcp-tool-details.md) (27 KB — read by section); code layout, adding a tool —
  `scripts/mcp/AGENTS.md`.
- MCP `tfc-plans-dev`: worktrees, ship, the dev tracker, attachments — [mcp-dev.md](mcp-dev.md) (3 KB)
- addons: a device for Electro Energetics, Sable ships, `addon.json` fields — [addons.md](addons.md) (27 KB)
- running another harness here, per-harness setup — [agents.md](agents.md) (13 KB)
- datapacks: authoring and delivery levels — [agents-datapacks.md](agents-datapacks.md) (8 KB)
- what a recipe must fit — [recipe-canon.md](recipe-canon.md) (7 KB)
- for people: the `tfc` app, the pack server — [tfc-app.md](tfc-app.md), [pack-server.md](pack-server.md)
- feature plans with statuses (read as background) — `docs/plans/`

Rules are in `AGENTS.md` (root and per folder), procedures in `.claude/skills/`, subagents in `agents/`.

## Direction (discussed, not started)

- **Community release** — so others can deploy the project unchanged: workspaces (one workspace = own pack snapshot,
  world-gen config, map, tasks, schematics, datapacks), the pack snapshot as an artifact rather than part of the build,
  heavy storage outside Firestore, per-mod modules. Rule already in force: no new singletons; `config` has `scope`.
  No plan in `docs/plans/` yet.
- **Repo split** — packages become their own repos one by one, when one wants a separate release, other contributors or
  its own CI: the stand core is first (#430), then cli, scripts/MCP, core (#159).
- Ideas from README: nested groups, task dependencies, an item page broken down to raw materials, task history and
  comments.
