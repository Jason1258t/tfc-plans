# TFC Studio — agent notes

Source of truth for every coding agent (Claude Code, Codex, Gemini CLI, Cursor, OpenCode, …). Tool-specific additions
live next to it: Claude Code — [CLAUDE.md](CLAUDE.md); setup for other agents — [docs/agents.md](docs/agents.md).

Planner site for a group playing the TerraFirmaCraft RealWorld pack (Minecraft 1.21.1, NeoForge): tasks, docs, Create
schematics, datapacks, recipes, reference, world map, pack updates.

- Site https://tfc-plans-fd2c.web.app · repo https://github.com/Jason1258t/tfc-plans · Firebase `tfc-plans-fd2c`
  (Firestore eur3, anonymous auth, App Check reCAPTCHA Enterprise, AI Logic/Gemini).
- **State:** [docs/STATE.md](docs/STATE.md) is a short index — read it; open `docs/state/<topic>.md` only for the topic
  at hand. State files describe **how things are now** — no dates, no change log (that lives in the dev tracker).
- More on demand: [docs/architecture.md](docs/architecture.md) (code map, data pipeline), [docs/mcp.md](docs/mcp.md) (MCP tools), [docs/addons.md](docs/addons.md) (addons), [docs/pack-server.md](docs/pack-server.md), [docs/tfc-app.md](docs/tfc-app.md), [docs/plans/](docs/plans/) (feature plans), README.md (human docs).
- **Folder rules** (read before editing there): editing `src/` — `src/AGENTS.md`; scripts and server source rules are in [tfc-scripts](https://github.com/Jason1258t/tfc-scripts/blob/main/AGENTS.md) and [tfc-server](https://github.com/Jason1258t/tfc-server/blob/main/AGENTS.md). Addon sources are in the separate `tfc-addons` repo (its own `AGENTS.md`).

## Packages

Package map, paths and exports — [docs/architecture.md#packages-npm-workspaces](docs/architecture.md#packages-npm-workspaces).
The full **repo → source → checks → release → runtime** map lives in
[docs/architecture.md#карта-проектов-repo-source-checks-release-runtime](docs/architecture.md#карта-проектов-repo-source-checks-release-runtime);
all other instructions reference it instead of duplicating it.

`@tfc/minecraft-stand` is an external pinned release from [its own repo](https://github.com/Jason1258t/minecraft-stand),
used by scripts; setup and support boundaries — [docs/state/stand.md](docs/state/stand.md).

Dependencies flow site → core; tooling → pinned scripts and server archives; scripts → core/cli/pack-server and the external stand. The standalone tfc-cli depends on core/pack-server. Another
package's code — only as `@tfc/<package>/<module>`; `npm run boundaries` checks it. `npm install` / `npm ci` — only in
the repo root, never inside a package; a new dependency goes into the `package.json` of the package that imports it.
`exports` and exceptions — [docs/architecture.md](docs/architecture.md) «Packages».

## Language

Agent docs are in English. **Everything the user or players see is Russian:** replies to the user, UI text, code
comments, commit messages, guides, MCP tool output. Keep Russian UI labels verbatim when quoting them.

## Workflow

- Done = **verified, merged into `main`, deployed, pushed** — use the **`ship` skill**. Deploy only from clean `main`.
- **One isolated worktree per repo per session**; the main folder stays on `main` — never edit or switch
  branches there; without a worktree, read only. Mac: `~/vscodeProjects/.worktrees/<repo>/<short>`; reuse handoffs,
  no per-task clones/projects. Start with **`dev-session`**: task in the dev
  tracker (`tfc-plans-dev` `dev_*`), isolated branch (`feat/`, `refactor/`, `fix/` + latin kebab-case), and
  `dev_finish` with a short Russian report at the end. Creation/cleanup commands live in that skill. A task already
  `doing` under another agent — ask the user, don't take it. Before editing shared agent files (`AGENTS.md`, skills,
  `docs/mcp.md`, `docs/mcp-tools.md`) check other worktrees for the same files (`git worktree list`,
  `git log main..<branch>`).
- **Cleanup:** preserve unique evidence, verify refs and free disk space; follow `dev-session`/`ship`.
- **One canonical repo per component, not per task** — `project` is the primary Git/worker route; a task may span
  explicitly named repos with separate worktrees/PRs and joint acceptance. Use explicit repo tools, no fallback to
  `tfc-plans`; `npm ci` in each repo root. Autonomous routing stays unambiguous. See `dev-session` and `ship`.
  Readiness means required delivery, not universal hosting; branch publication, journal entry or install needs no
  `deploy:site`.
- **Addons are their own repo** — [tfc-addons](https://github.com/Jason1258t/tfc-addons), not a submodule here. This repo
  pins its catalog (`addons-catalog.json`, tag/sha256) and snapshot cards (`src/data/addonsCatalog.json`); local sources are
  optional via `TFC_ADDONS_DIR` or an explicit addon folder. Workflow — skills `addon-dev`, `addon-release`.
- **Lint and format before commit**: `npm run lint` (zero errors), `npx prettier --write <changed files>`; `ship` and CI
  (`.github/workflows/ci.yml`) refuse otherwise. Commit message `Раздел: что сделано`, one line; merge
  `Слияние feat/<short>: что сделано`. Co-author trailer — the one your harness uses.
- Firestore rules change with the code: deploy `firestore:rules` first, then hosting.

Не объявлять уже выполненным то, что ещё не установлено (профили) и не завершённое выносом — действующее правило и план
перехода разделены явно (см. карту проектов и «Действующее правило и план перехода» в
`docs/architecture.md`).

- **Game facts (mod mechanics, KubeJS filters, map projection) — from jars via MCP, never from memory**; say what was
  checked in code and what wasn't. You can't run the game: no routine «в игре не проверялось» unless it matters.
- **Player-run in-game checks belong in the ordinary `/tasks` tracker**, not `dev_*` or host checklist #435.
  Search `tasks_list` first, then `task_create` in «Игровые тесты» with player-facing steps and success criteria.
  Engineering/automated acceptance and host-only installation/deployment keep their dev cards; split mixed work and link the two.
- **Report to the user** (not a frontend dev): what changed for players, what was checked and how, what wasn't; no
  internal names unless needed for an action.
- Addon work — skill `addon-dev` (it has the required visual report and the per-harness image tools); one session = one
  feature. **Delegation:** a role with a subagent (`agents/`) → the subagent; a broad read-only search → the harness's
  read-only subagent. A session drifting into several unrelated features — finish it and start a new one instead of
  growing the context.
- Worker sessions: never use `/compact`; prepare `handoff.md` and continue in a new session — **`dev-session`**.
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
Code that the site **and** Node (tfc-scripts, MCP, tfc-server and the standalone `tfc` app) both run lives in the external package
`@tfc/core` ([tfc-core](https://github.com/Jason1258t/tfc-core), installed from its GitHub Release tarball — dev #895);
Node never imports `src/`.

## Skills

Step-by-step procedures in `.claude/skills/<name>/SKILL.md` (standard `SKILL.md` format; `.agents/skills` is a symlink
to the same folder for Codex and other agents that look there): `dev-session`, `ship`, `deploy`, `release`, `addon-dev`,
`addon-release`, `integration-plan`, `update-plan`, `recipe-dev`, `css-modules`, `design`, `audit-resolve`, `workspace-manager`,
`stand-doctor`, `freellmapi-operator`. If your harness doesn't load skills, open
the `SKILL.md` and follow it. Edit skills only in `.claude/skills/`.

**Subagents** (definitions in `agents/`, one file per role, copied into the harness's agent folder by
`npm run agents:sync`): `mods-addons` — mod/addon code analysis, decompilation, development, build, debugging; the
others — see `agents/README.md`. Use them for their role instead of doing it in the main context.

## Verification

Commands and browser procedure — **`dev-session`**. No tests: use browser checks and one-off Node scripts outside
the repo. Old lint warnings are not an invitation to fix unrelated code.

## Supabase

Before any write, migration or import, follow the [supabase-mcp target preflight](.claude/skills/supabase-mcp/SKILL.md).
MCP access alone does not choose or authorize a deployment target.

## MCP `tfc-pack`

**For game facts, recipes, tags, configs, mod code, logs, guides and site content use it first**, not grep over
`public/*.json` or unzipping jars. Which tool for what — [docs/mcp.md](docs/mcp.md) «Agent's usual path».

- Tools not connected, or the harness call timeout is shorter than the tool (`pack_devserver`) → the same tools from a
  shell: `node scripts/mcp-call.mjs <server> <tool> '<json>' [--timeout <s>]`, not a temporary JSON-RPC client —
  [docs/mcp.md](docs/mcp.md) «Calling from a shell».
- Pack config changes → `config_propose`. Other pack files (KubeJS, lang, resources) → check with
  `pack_devserver overlay=<dir>`, then `tfc admin propose <overlay dir> --note …`; the host approves.
- Site tasks/plans/guides/datapacks → its write tools with `baseRevision`, not ad-hoc scripts; they cost Firestore reads
  — don't loop them.
- **If a needed tool is missing** or answers wrongly: finish by the workaround, then propose a separate session to add
  it — [tfc-scripts MCP rules](https://github.com/Jason1258t/tfc-scripts/blob/main/mcp/AGENTS.md) «Adding a tool».

## Datapacks

New editable fixes go to site cards via `datapack_put`; the rest, including deployment levels —
[docs/agents-datapacks.md](docs/agents-datapacks.md). An agent cannot verify in game: **do not declare a version tested
or run live `confirm` without the host's explicit confirmation.**

## Whole-pack test stand

Server and client checks of the full pack run on Ubuntu `home-server` through a queue: MCP `stand_submit`
(`kind=server|client`) → `stand_wait id=…` — one call, never poll over SSH. Prefer compact/remote reads; full reports/worlds
only for explicit needs. See [docs/state/stand.md](docs/state/stand.md). AutoLab, Docker and Ollama on that host are not ours.

## Browser checks

- Dev server on port 5176 (5177 if busy), see Commands; it needs no jars.
- The dev server talks to **production Firestore**. Don't leave test records in shared collections. Preview nick is
  `ClaudeTest` (cookie `tfc_nick`) for every agent; deliberate writes on the user's request are signed with your agent
  name.
- Browser mechanics (page imports, file inputs, visibility) — **`dev-session`**, «Browser checks».

## Pitfalls already hit

- Same Russian names for items of different mods («Медный люк» in TFC and vanilla) — show mod/id.
- Firestore free tier: 50k reads/day. Heavy stuff (icons, maps, catalogues) — static only.
- Pack data (items, recipes, icons, KubeJS) on the site is published **only by the pack server** after `tfc publish`
  (`docs/plans/vps-publish.md`); a Mac deploy used to roll it back to a stale local `public/`. Builder changes reach the
  site via `tfc admin rebuild --pull` + `tfc admin publish --live`.
- Guides live only in Firestore: `npm run guides -- pull` before `push`, or use MCP `guide_get`/`guide_put`.
- By topic: site code — `src/AGENTS.md`; KubeJS recipe filters — skill `recipe-dev`; calc YAML — `docs/plans/guides.md`.
