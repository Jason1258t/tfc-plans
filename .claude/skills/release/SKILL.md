---
name: release
description: Version and release rule for everything in this project — addons (`tfc-addons/<mod>`), the site, the tfc app, the pack server, packages split into their own repos (minecraft-stand…). How far to bump (by what the user gets, never by how much code changed), what a patch/minor/major is, where the changelog lives (GitHub Releases, addonVersions on the site — not in repo docs), and how to cut a release. Use for "выпусти", "какую версию поставить", "повышать minor или patch", "релиз", "changelog".
---

# Versions and releases

**Version is a promise to the user, not a measure of effort.** The number says what the person on the other side has to
expect — nothing else. A fix that took three days and touched forty files is still a **patch** if the user only gets
"the thing that was broken now works". A small edit that makes the user do something is a **major**.

## Адресация проекта

Каждый выпуск принадлежит репозиторию, указанном в поле `project` задачи (см. карту проектов `docs/architecture.md`).
Git-инструменты адресуются этому репозиторию; неизвестный `project` не подменяется `tfc-plans` (запрет fallback).
Выпуск компонента — это отдельный host-этап тройки «подготовка → хост-публикация → интеграция»; автономная задача не
выпускает ничего. Хост-публикация требует отдельного «да» хоста на каждый выпуск.

## The rule: by effect, in three questions

Ask in order; stop at the first "yes".

| #   | Question about the new version, compared with the previous **released** one                                                                                  | Bump      | Example         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- | --------------- |
| 1   | Does anyone have to **act** — reinstall, re-setup, rebuild, change a config, re-learn? Or does an old client / server / addon stop working with the new one? | **major** | 2.29.1 → 3.0.0  |
| 2   | Is there something a player or the host **could not do before** — a new block, item, machine, command, page, setting?                                        | **minor** | 2.29.1 → 2.30.0 |
| 3   | Anything else — fixes, rebalancing, models, textures, texts, speed, refactoring, internal rework                                                             | **patch** | 2.29.1 → 2.29.2 |

What does **not** move the number up:

- **Amount of code.** A rewrite, a refactor, a new internal layer, moving code between packages — invisible to the
  user, so at most a patch (usually not even a release).
- **How hard it was.** Days of work, a tricky bug, a reverse-engineered API — the user gets "it works": patch.
- **New internals with no user-facing change** — a new field in a save format that old worlds survive, a new API for
  other addons. Patch.
- **Many small fixes at once.** Ten fixes are still one patch: `2.29.1 → 2.29.2`, not `2.30.0`.

### Addons — the frequent doubts

- **New block / item / machine** → minor. That's the definition of "could not do before".
- **A new behaviour of an existing block** (a switch that can now be mounted, a bath that now accepts a side) →
  minor. New use, even if the block is old.
- **Changed numbers** (a recipe, a voltage, a speed) → patch, **unless** it breaks what players built (a machine stops
  working until rebuilt) → then it's major, or — better — keep old setups working and stay at patch.
- **New model / texture / GUI layout** → patch.
- **Fixing what the previous version broke** → patch, and say so in the changelog; it's not a new feature.
- **Several versions in a row for one feature** (beta cycle) → the feature is one minor: `2.30.0-beta.1`, `-beta.2`…,
  then `2.30.0`. Each beta is **not** its own minor.
- **Internal rework before a feature** ("prepared the code for X") → no release at all, or a patch if it must ship.

Before bumping, write the changelog line for players **first**. If it reads «исправлено…», «улучшено…», «перерисовано…»
or «подготовлено…» — it's a patch. If you cannot name the new thing a player gets — it's not a minor.

### The site, `tfc`, the pack server, split packages

The same three questions. Who "the user" is:

| What                                            | User                        | major when                                                           | minor when                               |
| ----------------------------------------------- | --------------------------- | -------------------------------------------------------------------- | ---------------------------------------- |
| site (`tfc-plans`)                              | players and the host        | data format / login changes, old browser storage stops working       | a new page, section, tool or setting     |
| `tfc` app                                       | host and players            | must reinstall / re-login, old `tfc` refuses to work with the server | a new command, flag or visible behaviour |
| pack server                                     | host, `tfc`, agents (MCP)   | API change that breaks an old client or MCP tool                     | a new endpoint / tool                    |
| `@tfc/minecraft-stand` and other split packages | the agent / CI that runs it | job format or CLI flags change incompatibly                          | a new adapter, backend, check type       |
| `@tfc/core`                                     | other packages              | exported function signature changes                                  | a new exported module                    |

Rule of thumb for a **0.x** package (not yet split, API still moving): stay in `0.x` — `0.5.0 → 0.5.1` for a patch,
`0.5.0 → 0.6.0` for a new capability; go to `1.0.0` once it is used from outside the repo and its interface is kept.

One bump **per release**, not per commit. Work in between does not change the version.

## Where the history lives

Never in `AGENTS.md`, skills, `docs/` or `docs/state/` — those describe the **current** state (AGENTS.md →
«Documentation»). A version's story goes to exactly one place per thing:

| What           | Changelog and release                                                                                                                                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| addons         | site: `addonVersions` (page tab «Версии», patch notes) — skill `addon-release`; plus a GitHub Release in **tfc-addons** tagged `<mod>-<version>`, and a pinned catalog release `catalog-YYYY.MM.DD` (`addons-catalog.json`) |
| `tfc` app      | GitHub Release in tfc-cli tagged `<version>`; players read the «Обновления» page                                                                                                                                            |
| site           | GitHub Release in tfc-plans tagged `site-<date>` (`site-YYYY-MM-DD`) — the site has no visible version number                                                                                                               |
| pack server    | GitHub Release in tfc-server tagged `pack-server-<version>` (`server/pack-server/package.json`)                                                                                                                             |
| split packages | GitHub Release in **their own** repo tagged `<version>` (`0.5.0`), with a `CHANGELOG.md` in that repo                                                                                                                       |

A release note is short and for people: **what the user gets** (3–7 bullets, Russian for players' things), **action
needed** if any, **known gaps**. Technical detail stays in the dev tracker (`dev_finish` report, linked tasks).

## Cutting a release

1. Version already bumped per the table above, changelog text written (`addon_version_put` for an addon).
2. For a GitHub Release: the commit is on `main` and pushed → `gh release create <tag> --target main --title … --notes-file <file>`
   (`--notes-file` from a temp file outside the repo). A tag names an existing released build — do not tag a worktree.
   **Publishing a GitHub Release needs the host's explicit «да» for that release** — a release is public the moment it
   exists; drafting the notes needs no permission.
3. Add the release link to the dev task (`dev_note`), not to the docs.
4. Docs: only if **how to use it** changed (a new command, flag, page, rule) — update the relevant file per AGENTS.md.
