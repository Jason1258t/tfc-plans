# TFC Studio — agent notes

Source of truth for every coding agent (Claude Code, Codex, Gemini CLI, Cursor, OpenCode, …). Tool-specific additions
live next to it: Claude Code — [CLAUDE.md](CLAUDE.md); setup for other agents — [docs/agents.md](docs/agents.md).

Planner site for a group playing the TerraFirmaCraft RealWorld pack (Minecraft 1.21.1, NeoForge): tasks, docs, Create
schematics, datapacks, recipes, reference, world map, pack updates.

- Site https://tfc-plans-fd2c.web.app · repo https://github.com/Jason1258t/tfc-plans · Firebase `tfc-plans-fd2c`
  (Firestore eur3, anonymous auth, App Check reCAPTCHA Enterprise, AI Logic/Gemini).
- **State:** [docs/STATE.md](docs/STATE.md) is a short index — read it; open `docs/state/<topic>.md` only for the topic
  at hand. State files describe **how things are now** — no dates, no change log (that lives in the dev tracker).
- More, on demand: code map and data pipeline — [docs/architecture.md](docs/architecture.md); MCP tools —
  [docs/mcp.md](docs/mcp.md); addons — [docs/addons.md](docs/addons.md) (+ `tools/AGENTS.md`); pack server —
  [docs/pack-server.md](docs/pack-server.md); `tfc` app — [docs/tfc-app.md](docs/tfc-app.md); feature plans —
  `docs/plans/`; human docs — README.md.
- **Folder rules — read before editing there** (not every harness loads them itself): editing `src/` — read
  `src/AGENTS.md`; likewise `packages/core/AGENTS.md`, `scripts/AGENTS.md`,
  `scripts/mcp/AGENTS.md`, `cli/AGENTS.md`, `server/AGENTS.md`, `tools/AGENTS.md`.

## Packages (npm workspaces)

| Package            | Folder               | What                                             |
| ------------------ | -------------------- | ------------------------------------------------ |
| site (root)        | `src/`, root configs | the site (Vite, Firebase)                        |
| `@tfc/core`        | `packages/core`      | formats and pure functions for site **and** Node |
| `@tfc/scripts`     | `scripts/`           | data builders, MCP servers, deploy               |
| `@tfc/cli`         | `cli/`               | the `tfc` app                                    |
| `@tfc/pack-server` | `server/pack-server` | pack server (VPS, no npm dependencies)           |
| addons             | `tools/` (submodule) | repo tfc-addons — `tools/AGENTS.md`              |

`@tfc/minecraft-stand` is an external pinned release from [its own repo](https://github.com/Jason1258t/minecraft-stand),
used by scripts; setup and support boundaries — [docs/state/stand.md](docs/state/stand.md).

Dependencies flow site → core, scripts → core/cli/pack-server and the external stand, cli → core/pack-server. Another
package's code — only as `@tfc/<package>/<module>`; `npm run boundaries` checks it. `npm install` / `npm ci` — only in
the repo root, never inside a package; a new dependency goes into the `package.json` of the package that imports it.
`exports` and exceptions — [docs/architecture.md](docs/architecture.md) «Packages».

## Language

Agent docs are in English. **Everything the user or players see is Russian:** replies to the user, UI text, code
comments, commit messages, guides, MCP tool output. Keep Russian UI labels verbatim when quoting them.

## Workflow

- Done = **verified, merged into `main`, deployed, pushed** — use the **`ship` skill**. Deploy only from clean `main`.
- **One worktree per session** (agents run in parallel); the main folder stays on `main` — never edit or switch
  branches there; without a worktree, read and answer only. Start with the **`dev-session` skill**: task in the dev
  tracker (`tfc-plans-dev` `dev_*`), `worktree_add` (by hand: `git worktree add .claude/worktrees/<short> -b
feat/<short> main`; prefixes `feat/`, `refactor/`, `fix/` + latin kebab-case), at the end `dev_finish` with a short
  Russian report. A task already
  `doing` under another agent — ask the user, don't take it. Before editing shared agent files (`AGENTS.md`, skills,
  `docs/mcp.md`, `docs/mcp-tools.md`) check other worktrees for the same files (`git worktree list`,
  `git log main..<branch>`).
- **Addons are their own repo** — the `tools/` submodule; workflow and release order — `tools/AGENTS.md`. `ship` refuses a
  `tools` pointer not on its `origin/main` and uncommitted work in `tools/`.
- **Lint and format before commit**: `npm run lint` (zero errors), `npx prettier --write <changed files>`; `ship` and CI
  (`.github/workflows/ci.yml`) refuse otherwise. Commit message `Раздел: что сделано`, one line; merge
  `Слияние feat/<short>: что сделано`. Co-author trailer — the one your harness uses.
- Firestore rules change with the code: deploy `firestore:rules` first, then hosting.
- **Game facts (mod mechanics, KubeJS filters, map projection) — from jars via MCP, never from memory**; say what was
  checked in code and what wasn't. You can't run the game: no routine «в игре не проверялось» unless it matters.
- **Report to the user** (not a frontend dev): what changed for players, what was checked and how, what wasn't; no
  internal names unless needed for an action.
- Addon work — skill `addon-dev` (it has the required visual report and the per-harness image tools); one session = one
  feature. **Delegation:** a role with a subagent (`agents/`) → the subagent; a broad read-only search → the harness's
  read-only subagent. A session drifting into several unrelated features — finish it and start a new one instead of
  growing the context.
- **Repeatable work → a skill**: did it by hand and will do again — after a profile task, if the work is reproducible
  and repeatable, a skill is created for it (`.claude/skills/`), or a dev task is logged to create one. See skill
  `dev-session`.

## Documentation

**Changed something — change the doc that describes it, in the same commit.** A doc that contradicts the code is a bug.

- Rules — `AGENTS.md`; procedures — `.claude/skills/`; how the project is built — `docs/`; state of a topic —
  `docs/state/<topic>.md`; **history — only the dev tracker.** No dates, "was verified" or changelogs in a doc: a fact
  that is still true is stated without its date.
- **One fact, one place.** Found it elsewhere — edit there or link; a copy drifts. A tool's own `description` / `--help`
  is its primary doc — add only what the tool cannot say about itself.
- **Over budget — an optimization task, not one more paragraph.** `npm run agent:docs` gives every agent file's size
  against its budget (CI fails on it). Over: `dev_create` with what accumulated, why, its token cost and where it moves.
- **A limitation is a decision.** Something that does not work stays in a doc only as «accepted — <why>» or «tracked as
  #N». Neither — open the task first (`dev_create`: what fails, what it costs, 2–3 ways to resolve).
- **Versions** — skill `release`: bump by what the user gets (patch / minor / major), never by the amount of code.

## Where code goes

Editing `src/` — read [src/AGENTS.md](src/AGENTS.md) first: layers `app → pages → widgets → features → entities →
shared`, what goes where, public `index.ts`, alias `@/…`, CSS Modules. When in doubt, put the file next to its main user.
Code that the site **and** Node (`scripts/`, MCP, `cli/`, `server/`) both run lives in `packages/core`
(`@tfc/core/<module>`); Node never imports `src/`.

## Skills

Step-by-step procedures in `.claude/skills/<name>/SKILL.md` (standard `SKILL.md` format; `.agents/skills` is a symlink
to the same folder for Codex and other agents that look there): `dev-session`, `ship`, `deploy`, `release`, `addon-dev`,
`addon-release`, `integration-plan`, `update-plan`, `recipe-dev`, `css-modules`, `design`. If your harness doesn't load skills, open
the `SKILL.md` and follow it. Edit skills only in `.claude/skills/`.

**Subagents** (definitions in `agents/`, one file per role, copied into the harness's agent folder by
`npm run agents:sync`): `mods-addons` — mod/addon code analysis, decompilation, development, build, debugging; the
others — see `agents/README.md`. Use them for their role instead of doing it in the main context.

## Commands

```bash
npm run dev            # Vite; mod data from the pack server first (scripts/ensure-mods.mjs, no jars needed)
npm run dev -- --port 5176 --strictPort   # preview port for agents (5177 if busy); offline — TFC_KEEP_MODS=1
npm run pack:fetch     # pack jars → ~/.cache/tfc-plans/pack (outside the repo) for MCP, npm run mods, addons
npx tsc -b             # types (part of build)
npm run lint           # oxlint src scripts packages cli server; old set-state-in-effect / only-export-components warnings — don't fix in passing
npx prettier --write <files>   # singleQuote, printWidth 120; don't run on all of src
npm run deploy:site    # deploy the site; pack data on Hosting stays as the pack server published it (no jars; works from a worktree)
# npx firebase deploy --only hosting — blocked (would upload local pack data); pack data → pack server, see docs/pack-server.md
npm run deploy:rules   # Firestore rules; Firebase CLI wrapper picks Node
npm run firebase -- <command>   # any Firebase CLI command through the same wrapper
npm run ui:classes -- --css <file>   # where CSS classes are used (own / shared / dead / library) — skill css-modules
npm run ui:boundaries                # FSD layer imports: shared must not import pages/entities, pages must not import app
npm run boundaries                   # package boundaries: no ../other-package imports, dependencies declared per package
npm run ui:shots -- capture before --only <page>   # desktop+mobile screenshots; then `capture after`, `diff before after`
npm run mods | serverconfig | kubejs | world | pack | guides | pack:fetch | pack:publish | freshness   # see docs/architecture.md
```

No tests. Verification — in the browser (below) and one-off node scripts in a temp folder outside the repo.

## MCP `tfc-pack`

**For game facts, recipes, tags, configs, mod code, logs, guides and site content use it first**, not grep over
`public/*.json` or unzipping jars. Which tool for what — [docs/mcp.md](docs/mcp.md) «Agent's usual path».

- Tools not connected, or the harness call timeout is shorter than the tool (`pack_devserver`) → the same tools from a
  shell: `node scripts/mcp-call.mjs <server> <tool> '<json>' [--timeout <s>]`, not a temporary JSON-RPC client —
  [docs/mcp.md](docs/mcp.md) «Calling from a shell».
- Pack config changes → `config_propose`. Other pack files (KubeJS, lang, resources) → check with
  `pack_devserver overlay=<dir>`, then `npm run tfc -- admin propose <overlay dir> --note …`; the host approves.
- Site tasks/plans/guides/datapacks → its write tools with `baseRevision`, not ad-hoc scripts; they cost Firestore reads
  — don't loop them.
- **If a needed tool is missing** or answers wrongly: finish by the workaround, then propose a separate session to add
  it — scripts/mcp/AGENTS.md «Adding a tool».

## Datapacks

New editable fixes go to site cards via `datapack_put`; the rest, including deployment levels —
[docs/agents-datapacks.md](docs/agents-datapacks.md). An agent cannot verify in game: **do not declare a version tested
or run live `confirm` without the host's explicit confirmation.**

## Whole-pack test stand

Server and client checks of the full pack run on Ubuntu `test1a` through a queue: MCP `stand_submit`
(`kind=server|client`) → `stand_wait id=…` — one call until the result, never poll the log over SSH. Commands, ports,
what to use when, pitfalls — [docs/state/stand.md](docs/state/stand.md). AutoLab, Docker and Ollama on that host are
not ours.

## Browser checks

- Dev server on port 5176 (5177 if busy), see Commands; it needs no jars.
- The dev server talks to **production Firestore**. Don't leave test records in shared collections. Preview nick is
  `ClaudeTest` (cookie `tfc_nick`) for every agent; deliberate writes on the user's request are signed with your agent
  name.
- Site modules are importable from the page: `await import('/src/shared/pack-data/recipes.ts')`. Prefer element refs or page JS
  over clicking screenshot coordinates. Local file into the page: put it in `public/__test.*`, `fetch` +
  `DataTransfer` into `input[type=file]`, then delete.
- A hidden browser pane freezes the page — long operations look like hangs.

## Pitfalls already hit

- Same Russian names for items of different mods («Медный люк» in TFC and vanilla) — show mod/id.
- Firestore free tier: 50k reads/day. Heavy stuff (icons, maps, catalogues) — static only.
- Pack data (items, recipes, icons, KubeJS) on the site is published **only by the pack server** after `tfc publish`
  (`docs/plans/vps-publish.md`); a Mac deploy used to roll it back to a stale local `public/`. Builder changes reach the
  site via `tfc admin rebuild --pull` + `tfc admin publish --live`.
- Guides live only in Firestore: `npm run guides -- pull` before `push`, or use MCP `guide_get`/`guide_put`.
- By topic: site code — `src/AGENTS.md`; KubeJS recipe filters — skill `recipe-dev`; calc YAML — `docs/plans/guides.md`.
