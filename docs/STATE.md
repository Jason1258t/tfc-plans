# Current state — index

Read this at session start; open a topic file only when the task touches it. Files describe **how things are now** — no
history: what was done, when and how it was verified is in the dev tracker (`dev_list`, `dev_get`), versions and
changelogs are in GitHub Releases and on the site. Sizes are for deciding what to open; `npm run agent:docs` recomputes them.

## Waiting for the host → dev task #435

Everything only the host can do (install on the server, check in game, apply a config, decide on a limitation) is the
checklist of dev task **#435** in status `review`. New host actions go there as checklist items (`dev_check add=`),
never into a doc.

## Topic files (`docs/state/`)

| File                         | Size  | Read when                                                                                                                                    |
| ---------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [site.md](state/site.md)     | 74 KB | any work on the site — sections, styles, schematics, the reference, guides, map, analytics. Large: find the section first (`grep -n "^## "`) |
| [stand.md](state/stand.md)   | 40 KB | running a check on the pack or an addon without the game: which tool for which check, host `test1a`, the queue, scenes, addon acceptance     |
| [infra.md](state/infra.md)   | 20 KB | data builders, file storage, the pack server (VPS), config edits, proposed pack updates, dev tracker, multi-agent setup                      |
| [addons.md](state/addons.md) | 19 KB | what each addon is, how it is checked, its quirks, ports                                                                                     |
| [cli.md](state/cli.md)       | 15 KB | the `tfc` program: how its commands behave — pull, addons, reports, launcher integration, datapacks, upgrade, install                        |
| [icons.md](state/icons.md)   | 3 KB  | item icons: the 3D renderer, hidden items                                                                                                    |

## References (`docs/`) and rules

| Need                                                                      | Open                                                       |
| ------------------------------------------------------------------------- | ---------------------------------------------------------- |
| code map, data pipeline, packages, Firestore                              | [architecture.md](architecture.md) (19.5 KB)               |
| MCP `tfc-pack`: connection, data sources, limits, adding a tool           | [mcp.md](mcp.md) (39.5 KB — read by section)               |
| MCP `tfc-plans-dev`: worktrees, ship, the dev tracker, attachments        | [mcp-dev.md](mcp-dev.md) (4 KB)                            |
| addons: a device for Electro Energetics, Sable ships, `addon.json` fields | [addons.md](addons.md) (29 KB)                             |
| running another harness here, per-harness setup                           | [agents.md](agents.md) (13 KB)                             |
| datapacks: authoring and delivery levels                                  | [agents-datapacks.md](agents-datapacks.md) (8 KB)          |
| what a recipe must fit                                                    | [recipe-canon.md](recipe-canon.md) (7 KB)                  |
| for people: the `tfc` app, the pack server                                | [tfc-app.md](tfc-app.md), [pack-server.md](pack-server.md) |
| feature plans with statuses (read as background)                          | `docs/plans/`                                              |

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
