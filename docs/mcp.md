# Pack MCP (`tfc-pack`)

The pack MCP server is a local program the coding agent (Claude Code, Codex, …) uses to ask about the pack: items,
recipes, tags, reference, settings, mod books, map, guides and site content — instead of grepping large JSON and
unzipping jars. A tool's `description` and parameter descriptions are its primary documentation: the server sends
every definition at session start (`tools/list`); this file does not restate them. It keeps only what the server
cannot say about itself: connection, shell calls, data sources, the usual path, conventions and limits. What the
descriptions do not say about the tools — merging rules, workflows, gotchas — is in [mcp-tools.md](mcp-tools.md), by
section; adding a tool and the code layout — in [scripts/mcp/AGENTS.md](../scripts/mcp/AGENTS.md).

## Connection

- Сервер чтения фактов pack — `scripts/mcp/server-read.mjs` (`tfc-pack-read`), только чтение: предметы, рецепты, теги,
  справочник, гайды, jar, байткод, логи, моды, KubeJS, книги, квесты, блоки, ресурсы, сайт, схемы, карта.
  ≈ 56,9 КБ, 78 инструментов.
- Сервер действий и записей — `scripts/mcp/server-write.mjs` (`tfc-pack-write`), только действия: запись в Firestore
  (гайды, конфиги, квесты, задачи, артефакты, датапаки, схемы, версии аддонов) и на стенд (stand_submit, pack_client,
  pack_devserver, addon_stand, schematic_print_check). ≈ 30,1 КБ, 18 инструментов.
- **Граница:** объединённый список = чтение ∪ запись без пересечений (77 + 18 = 95), каждый инструмент ровно на одной
  стороне; сверх этого `code` живёт только на сервере чтения (песочница над его же функциями). Агентам выдают
  `tfc-pack-read` и `tfc-pack-write`, а не объединённый сервер: он отдаёт те же имена второй раз и удваивает
  `tools/list` в сессии. Границу и покрытие Code Mode проверяет `npm run mcp:boundaries` (шаг CI).
- **Code Mode** — `code-mode-*.mjs`: те же инструменты именованными async-функциями `(args) => Promise<…>`, серверы
  берут из них `handler` (ответы идентичны). У сервера чтения есть инструмент `code` (`code-sandbox.mjs`): модель
  присылает JS, функции чтения доступны в песочнице — цепочки и агрегация идут кодом и не льются в контекст. Пилот
  только на чтении; запись, стенд и git — обычными инструментами.
- Оба сервера зарегистрированы в `.mcp.json` в корне проекта. Claude Code starts it when the project is open; other
  agents — their own config, see [agents.md](agents.md).
- Оригинальный объединённый сервер `scripts/mcp/server.mjs` (`tfc-pack`, все 95 инструментов, ≈ 88,7 КБ) оставлен для
  обратной совместимости и shell-вызовов; в конфигах агентов он не регистрируется.
- No dependencies: the MCP protocol (line-delimited JSON-RPC 2.0) is implemented in the server itself, without
  `@modelcontextprotocol/sdk`.
- Firestore is read with the MCP service key (`TFC_FIRESTORE_KEY` in `.mcp.json`, default
  `~/.config/tfc/mcp-firestore.json`; the server resolves the path and uses it only inside its process —
  setup in `scripts/mcp/firestore-key.example.md`), else as `firebase login`, via `scripts/firestore-rest.mjs`.
  Without login everything works except configs, guides, pack updates and site content.
- `javap` for `jar_javap` — system JDK; decompiler for `decompile` — Vineflower from the Gradle cache or
  `TFC_DECOMPILER`; Java — JDK 21 from `~/.gradle/local-tools/jdk21` or system.
- **After editing code in `scripts/mcp/`** restart the server (Claude Code — `/mcp`; desktop apps — a new session).
  Data (`public/`, jars, KubeJS) is re-read automatically when files change.

## Calling from a shell

`scripts/mcp-call.mjs` starts a server from `.mcp.json` (plus the built-in `tfc-pack`, which is no longer registered
for agents), makes one call and exits. For
an agent without the servers connected, or one whose harness call timeout is shorter than the tool. Works from any
folder and worktree; writes are signed as usual (`TFC_AGENT_NICK` or the detected agent). No need to write a
JSON-RPC client.

```bash
node scripts/mcp-call.mjs                              # servers
node scripts/mcp-call.mjs tfc-pack                     # tools of a server
```

- Arguments: a JSON string, `@file`, or `-` (stdin). A file is the way around shell quoting (PowerShell).
- `--timeout <s>` — default 300, `0` — no limit. It stops the MCP server, and the server stops the stand it started.
  A stand took 478 s in a real run, so pass more than the default for stands
  (`pack_devserver` — 900 s to boot plus commands and shutdown; `pack_client` — sync, up to 900 s to the menu/world:
  `--timeout 1500`).
- `--out <dir>` — where images go; the path is printed. `--json` — the raw result; `--verbose` — the server log on
  stderr.
- Tool text goes to stdout, a tool error to stderr. Exit code: `0` success, `1` tool or server error, `2` bad call,
  `124` timeout.
- Each call is a new server process (`tfc-pack` code index and caches start cold), so don't loop it where a
  connected server is available.

## Data sources

The server builds nothing itself: it reads what the site scripts built. Stale site data → stale answers.

- Items, recipes, tags, reference, mod manifest — `public/*.json`; refresh — `npm run mods`.
- KubeJS rules and recipes, `kubejs/data` — `public/kubejs.json`, `kubejs-data.json`; refresh — `npm run kubejs`.
- KubeJS sources — `instance/kubejs/<layer>/`; refresh — `npm run pack:fetch -- --kubejs`.
- Quest book (FTB Quests) — `~/.cache/tfc-plans/pack/config/ftbquests/quests/`; refresh — `npm run pack:fetch`.
- Mod code, books, translations, loot tables — `~/.cache/tfc-plans/pack/mods/*.jar` (and nested jar-in-jar); refresh —
  `npm run pack:fetch`.
- Loader config (`dependencyOverrides` for `mods_check`) — `~/.cache/tfc-plans/pack/config/fml.toml`; refresh —
  `npm run pack:fetch`.
- Candidate mods (not in the pack) — `<root>/.cache/mcp/candidates/*.jar`; refresh — `candidate_get` (path / Modrinth /
  link).
- Minecraft + NeoForge code and sources (Mojang names) — `TFC_ADDONS_DIR/<addon>/build/moddev/artifacts/neoforge-*.jar`,
  `-sources.jar` (или запуск MCP из папки аддона); refresh — addon build (docs/addons.md).
- Vanilla translations — `.cache/assets/minecraft-1.21.1/`; refresh — `npm run mods`.
- Resource packs — `instance/resourcepacks/`; refresh — `npm run pack:fetch`.
- Minecraft and NeoForge resources (models, textures) —
  `TFC_ADDONS_DIR/<addon>/build/moddev/artifacts/neoforge-*-client-extra-aka-minecraft-resources.jar`, `neoforge-*.jar`; refresh
  — addon build.
- Addon resources and classes — `TFC_ADDONS_DIR/<mod>/src/main/resources`, `build/classes/java/main` (или `addon=<папка>`); refresh — addon edit,
  `./gradlew build`.
- Server and world configs — Firestore `config`; refresh — `npm run serverconfig`, `npm run world`.
- Guides, tasks, datapacks (also as a recipe layer), schematics, site scripts — Firestore; refresh — site edits.
- Pack updates — Firestore `packUpdates`; refresh — written on deploy (`pack-release.mjs`).

A git worktree has no `public/` or `instance/`: the server finds the main checkout (`git rev-parse
--git-common-dir`) and reads from there. Pack jars live outside the repo, one snapshot copy per machine
(`scripts/pack-cache.mjs`), filled by `npm run pack:fetch` (address and key — `TFC_PACK_URL`/`TFC_PACK_TOKEN` or the
`tfc` app login); without it the jar tools answer «нет папки модов … npm run pack:fetch», data tools work from
`public/`.

Paths can be set via env vars (for running on the pack server):

- `TFC_PACK_ROOT` — main checkout root.
- `TFC_PUBLIC_DIR` — `<root>/public`.
- `TFC_PACK_CACHE` — `~/.cache/tfc-plans/pack`.
- `TFC_MODS_DIR` — `$TFC_PACK_CACHE/mods`; when set, `.cache/mcp`, `instance/` are looked up next to it
  (pack server).
- `TFC_ADDONS_DIR` — clone/worktree of the separate tfc-addons repo: addon sources, classes and build caches for
  `resources_check`/`model_render`/`addon_check`/platform jars (optional; an explicit addon folder works too).
- `TFC_INSTANCE_DIR` — `<root>/instance`.
- `TFC_KUBEJS_DIR` — `<root>/instance/kubejs`.
- `TFC_VANILLA_DIR` — `<root>/.cache/assets/minecraft-1.21.1`.
- ``TFC_PLATFORM_JAR` / `TFC_PLATFORM_SOURCES`` — newest `neoforge-X.jar` / `-sources.jar` in
  `TFC_ADDONS_DIR/*/build/moddev/artifacts` (or run from the addon folder).
- `TFC_DECOMPILER` — newest Vineflower in the Gradle cache.
- `TFC_AGENT_NICK` — launching agent (`Claude`, `Kimi`…; unknown — `Агент?`) — author/`updatedBy` of every write; set
  per agent, see [agents.md](agents.md).
- `TFC_CODE_ONLY=1` — сервер чтения отдаёт только `code` (Code Mode): в сессии вместо описаний десятков инструментов
  одно, а список функций берётся пустым вызовом `code`. По умолчанию выключено — сервер отдаёт 77 фактов и `code`.

## Agent's usual path

Server instructions: `INSTRUCTIONS` in `tools.mjs`.

- Game facts, recipes, tags, configs, mod code, logs, guides and site content — this server first, not grep over
  `public/*.json` or unzipping jars. Where each kind of data lives — [Data sources](#data-sources).
- Mod code: `decompile method=` to read; `bytecode` instead of `javap` in a shell.
- Цепочка из нескольких чтений (найти → рецепт → теги → вывод) — инструмент `code`: скрипт с `await item_get(…)` и
  т.п.; в ответ идёт только то, что вернул скрипт, промежуточные ответы в контекст не льются.
- Crash / "what broke" → start with `log_analyze`. How an Electroenergetics circuit behaves (LC, filters, sources,
  diodes, energy growth) → `ee_circuit`, not a hand-written Java program or the stand.
- A mod not in the pack (integration analysis) → `candidate_get`, then jar tools with `jar=candidate:<file>`.
- Editing addon resources → `resources_check` + `model_render`. Developing an addon (new addon, block, mixin) →
  skill `addon-dev`; releasing an addon to the site → skill `addon-release` (`addon_check`). An addon's devtest
  scene in the full client → `addon_stand addon=<path> scene=<name>`, then `addon_stand job=<id> task=<dev id>`;
  persistence across a restart, a saved world to log into → `addon_stand chain=<name>` from
  `TFC_ADDONS_DIR/<mod>/stand.json` (в папке аддона tfc-addons).
- Pack config changes → `config_propose`, not "edit the file".
- Other pack file changes (KubeJS scripts, lang, resources, whole files) → check the overlay on the whole pack
  first — `pack_devserver overlay=<dir>` (production dedicated server with full KubeJS, no game needed; on `home-server`
  — `stand_submit kind=server overlay=<dir>`; client-side resources, GUI or client crashes — `pack_client
overlay=<dir> world=flat`) — then `tfc admin propose <overlay dir> --note …` (agent key in the `tfc`
  app settings — see `@tfc/cli/config`); the host approves via `tfc admin updates`.
- Site tasks/plans/guides/datapacks → its write tools (signed with `TFC_AGENT_NICK`, with `baseRevision`), not
  ad-hoc scripts. Site-content tools cost Firestore reads — don't loop them.
- A needed tool is missing or answers wrongly, and you had to fall back to grep/unzip/a script → finish the current
  task by the workaround, then propose a separate session (own worktree, branch `feat/mcp-<short>`) to add the tool
  per «Adding a tool» in [scripts/mcp/AGENTS.md](../scripts/mcp/AGENTS.md#adding-a-tool); in the brief say what you
  looked for, the workaround, and the desired answer.

## Tools

The server reports the live tool list itself (`tools/list`, or `node scripts/mcp-call.mjs tfc-pack`). Beyond the
descriptions there are two references, each read only by the section you need:

- [Tool notes](mcp-tools.md) — per section what the descriptions do not say: merging rules, conventions, workflows,
  gotchas.
- [Tool details](mcp-tool-details.md) — formats, defaults and acceptance rules of one tool.

`offset` is zero-based except `kubejs_read` (source line, starts at 1); `limit` bounds records or lines; follow the
returned next offset.

Regex queries (`query` of `log_analyze`, `regex=true` in searches, `grep`, `members`) are case-insensitive; leading
Java/PCRE flags (`(?i)…`, `(?s)…`) are accepted and translated into JS flags. Non-regex search understands «`a|b`» —
any of. Lists are paged (`limit`, `offset`); a page ends with «дальше: offset=…».

Sections of the tool notes:

- [Items, recipes, tags](mcp-tools.md#items-recipes-tags)
- [Reference and settings](mcp-tools.md#reference-and-settings)
- [Pack](mcp-tools.md#pack)
- [KubeJS sources](mcp-tools.md#kubejs-sources)
- [Pack debugging: mod code, mixins, dependencies, logs](mcp-tools.md#pack-debugging-mod-code-mixins-dependencies-logs)
- [Candidate mods (not in the pack)](mcp-tools.md#candidate-mods-not-in-the-pack)
- [Mod books](mcp-tools.md#mod-books)
- [Quest book (FTB Quests)](mcp-tools.md#quest-book-ftb-quests)
- [Blocks, entities, loot](mcp-tools.md#blocks-entities-loot)
- [Client resources: models, textures, checks](mcp-tools.md#client-resources-models-textures-checks)
- [World map](mcp-tools.md#world-map)
- [Electric circuits: Create: Electroenergetics](mcp-tools.md#electric-circuits-create-electroenergetics)
- [Reference guides](mcp-tools.md#reference-guides)
- [Pack addons](mcp-tools.md#pack-addons)
- [Site content: tasks, plan docs, datapacks](mcp-tools.md#site-content-tasks-plan-docs-datapacks)
- [Create schematics](mcp-tools.md#create-schematics)
- [Dev tracker (`tfc-plans-dev`)](mcp-tools.md#dev-tracker-tfc-plans-dev)
- [Stand rules](mcp-tools.md#stand-rules)

## Limits

- Answers are capped at 20 000 chars: longer ones are cut with «сузьте запрос».
- Firestore free tier — 50k reads/day for everyone. Configs cached 5 min, guides 1, pack updates 10, site content
  lists 3, site datapacks 10. Don't call site-content tools in a loop.
- First recipe request — 1–3 s (catalogue load), then tens of ms.
- `resources_check` of a big mod (TFC) ~15 s, an addon < 1 s; `model_render` — fractions of a second.

## What's next

- Wishlist of new tools — [plans/mcp-next.md](plans/mcp-next.md).
- Moving to the pack server (HTTP instead of stdio) so MCP works from any device without jars and `public/` —
  stage 4 of [plans/pack-cli.md](plans/pack-cli.md). Tools don't depend on transport; paths are already
  env-configurable.
- World generation (what spawns where) isn't indexed (accepted — in TFC it depends on climate and rocks; without
  running the mod the answer would be inaccurate).
