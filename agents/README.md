# Subagents

One file per role — `agents/<name>.md`. This folder is the **only** place to edit a subagent. The harness folders
(`.zcode/agents/`, `.claude/agents/`) hold generated copies: `npm run agents:sync` rewrites them, `--check` (CI) fails
when they differ from the source.

A subagent does a bounded job for the agent that called it and reports back. It never takes a dev task, commits,
ships or releases — the caller owns those. Definition format is the common frontmatter: `name` (must equal the file
name), `description` (when to use it — the main agent picks a subagent by this text), `tools` (an **allow-list of exact
tool names**; the harness matches names and ignores wildcards, so `task_*` would do nothing), optional `color`,
`maxTurns`, `skills`.

| Name                | For                                                                                                                                                                                                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mods-addons`       | Mod and addon engineering: read a pack mod's bytecode / decompiled code, develop an addon in `TFC_ADDONS_DIR/<mod>-mod/`, build it (JDK 21, Gradle), debug on the dev server (RCON, logs, crash reports), check resources and models, get it accepted on the full-pack stand |
| `ocw-site`          | OCW-профиль сайта: FSD/CSS Modules по действующим правилам, доступный OCW браузер, боевой Firestore, чистота общих данных и доказательства. Тонкая надстройка над css-modules/dev-session.                                                                                   |
| `ocw-pack`          | OCW-профиль пака: рецепты/KubeJS/конфиги/datapacks, существующие recipe-dev и tfc-pack, факты из модов, overlay, предложения хозяину, границы подтверждения. Тонкая надстройка над recipe-dev.                                                                               |
| `ocw-addons`        | OCW-профиль аддонов: адаптация mods-addons/addon-dev к Linux, JDK/Gradle и sender bridge; различие проверки кода и живой приёмки. Тонкая надстройка над addon-dev/recipe-dev.                                                                                                |
| `ocw-cli-server`    | OCW-профиль CLI/сервера/MCP: границы пакетов, проверки, разделение клона исходников и установленного сервиса, доставка.                                                                                                                                                      |
| `ocw-worker`        | OCW-профиль самого OCW: исходники, установленный демон и активная попытка; проверка изменений без самовольной перезагрузки собственной попытки.                                                                                                                              |
| `ocw-review`        | OCW-профиль ревью: проверка артефакта, доказательств, ограничений среды и незавершённых действий поверх стандартного ревью.                                                                                                                                                  |
| `workspace-manager` | Гигиена рабочего пространства и окружение: аудит/очистка брошенных worktree и веток по dev-задачам (`npm run workspaces`, только безопасное, с архивом), проверка окружения, поиск готовых решений в интернете. Удаление — только по заданию caller'а и через скрипт.        |

Навыки OCW (`ocw-environment`, `ocw-browser-check`, `ocw-stand-check`, `ocw-delivery`, `ocw-recovery`, `ocw-report`) — см. `.claude/skills/` и AGENTS.md → «Skills».

## Adding a subagent

1. `agents/<name>.md` — copy the structure of `mods-addons.md`: frontmatter, then the rules and the workflow, then
   «What you hand back». Keep the instructions under ~6 KB: they are loaded on every run of the subagent.
2. `tools:` — list what the role needs and nothing that writes where the caller decides (tasks, tracker, releases,
   site content). Take names from the live server: `node scripts/mcp-call.mjs tfc-pack` (and `… tfc-plans-dev`).
3. `npm run agents:sync` — validates and copies. No comments inside the frontmatter: YAML attaches a `#` line to the
   neighbouring value — put explanations in the body.
4. Say so in the table above and in `AGENTS.md` → «Skills» (the subagent list).
