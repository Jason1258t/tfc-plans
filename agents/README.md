# Subagents

One file per role — `agents/<name>.md`. This folder is the **only** place to edit a subagent. The harness folders
(`.zcode/agents/`, `.claude/agents/`) hold generated copies: `npm run agents:sync` rewrites them, `--check` (CI) fails
when they differ from the source.

A subagent does a bounded job for the agent that called it and reports back. It never takes a dev task, commits,
ships or releases — the caller owns those. Definition format is the common frontmatter: `name` (must equal the file
name), `description` (when to use it — the main agent picks a subagent by this text), `tools` (an **allow-list of exact
tool names**; the harness matches names and ignores wildcards, so `task_*` would do nothing), optional `color`,
`maxTurns`, `skills`.

| Name          | For                                                                                                                                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mods-addons` | Mod and addon engineering: read a pack mod's bytecode / decompiled code, develop an addon in `tools/<mod>-mod/`, build it (JDK 21, Gradle), debug on the dev server (RCON, logs, crash reports), check resources and models, get it accepted on the full-pack stand |

Not written yet, add when a need repeats: site (`src/`, FSD layers, CSS Modules, `ui:boundaries` / `ui:classes`),
pack and datapacks (KubeJS, `recipe-dev`, `config_propose`, `datapack_*`), docs and tracker (`dev_*`, `guide_*`).

## Adding a subagent

1. `agents/<name>.md` — copy the structure of `mods-addons.md`: frontmatter, then the rules and the workflow, then
   «What you hand back». Keep the instructions under ~6 KB: they are loaded on every run of the subagent.
2. `tools:` — list what the role needs and nothing that writes where the caller decides (tasks, tracker, releases,
   site content). Take names from the live server: `node scripts/mcp-call.mjs tfc-pack` (and `… tfc-plans-dev`).
3. `npm run agents:sync` — validates and copies. No comments inside the frontmatter: YAML attaches a `#` line to the
   neighbouring value — put explanations in the body.
4. Say so in the table above and in `AGENTS.md` → «Skills» (the subagent list).
