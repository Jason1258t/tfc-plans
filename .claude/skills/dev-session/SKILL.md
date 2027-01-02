---
name: dev-session
description: Start and finish a dev/fix session by the repo workflow — dev task (tfc-plans-dev dev_*, pack server) + worktree/branch, then commit, hand off to `ship` (merge → push → cleanup) and close the task with a report. Use at the start of any dev work («начни задачу», «в отдельной ветке») and to finish it.
---

# Dev session: task → worktree → work → commit → ship → task done

The workflow is in AGENTS.md. This skill drives it with **`tfc-plans-dev`**: worktree tools and the dev tracker
(`dev_*`, on the pack server — no Firestore reads, [docs/plans/dev-tracker.md](../../../docs/plans/dev-tracker.md)).
Finish/deploy — skill `ship`; this skill only hands it off. Players' tasks and pack plans stay on the site
(`tfc-pack` `task_*`).

## 1. Start

- `tfc-plans-dev` `git_state` — main clean, on `main`, in sync with `origin/main`.
- `dev_list query=<words>` / `dev_create` — take or create the task (kind `fix` for fixes), then
  `dev_start id=<id> branch=<branch>`: status `doing`, assignee = **your own agent name**, signed from `TFC_AGENT_NICK`
  ([docs/agents.md](../../../docs/agents.md)). It refuses a task another agent is working on —
  ask the user, don't pass `takeover` on your own.
- **Project of the task** — `project` is a primary canonical repo for Git/worker routing, not a feature boundary.
  One task may span explicitly named canonical repos; record them, separate worktrees/PRs, dependency order and joint
  acceptance in its plan/checklist. For additional repos use explicit repo-specific Git tools, never redirect an unknown
  route to `tfc-plans`. Autonomous workers keep an unambiguous assigned repo; coordinate multi-repo delivery separately.
  Run `npm ci` in each repo root. Close only after all required deliveries; hosting is not mandatory for a branch,
  journal entry or install.
- One isolated Git worktree per canonical repository per session. Reuse the existing organizational project and an
  assigned handoff worktree; never make a per-task clone/project. For a new local Mac task, verify `git worktree list`
  and create the named worktree from the canonical checkout, for example (`<short>` = Latin kebab-case):

  ```bash
  MAIN="$HOME/vscodeProjects/tfc-taskmanager"  # canonical tfc-plans checkout
  SHORT=example-task  # replace with task name
  TYPE=feat           # feat, refactor or fix
  WT="$HOME/vscodeProjects/.worktrees/tfc-plans/$SHORT"
  mkdir -p "$(dirname "$WT")"
  git -C "$MAIN" worktree add "$WT" -b "$TYPE/$SHORT" main
  cd "$WT" && npm ci
  ```

  Use the corresponding canonical repo and `.worktrees/<repo>/<short>` for addons or other explicitly named repos.
  Reuse remote/legacy registered trees in place. Check the installed helper's schema before choosing a creation method:
  the pinned Scripts 0.2.2 `worktree_add` still creates `.claude/worktrees/<short>` (Claude Code app: `preview_start
name=wt-<short>`; `dev-alt` shows `main`). For a new central worktree use the manual Git path above, not both methods.
  Scripts 0.2.2 `git_state` and `worktree_preview` still accept only a legacy short name; for a central worktree use
  `git -C "$WT" status` and a free preview port (`npm run dev -- --port <port> --strictPort`). Never share a stale
  workspace dependency directory. Read-only inspection needs no new worktree.

## 2. Work

- Edit and verify (the relevant skill or MCP tools); `npm run check -- --base main --gate ci` runs the steps CI runs. Never touch the main checkout; do not take another agent’s task.
- Verified milestone — `dev_check id=<id> done=[<item numbers>]`, numbers from `dev_get`; they never shift.
- Findings and progress — `dev_note`; a bigger plan — `dev_doc_put task=<id>`. Found a separate problem along the way —
  a new dev task.
- **Docs go with the change** (AGENTS.md → «Documentation»): the change touched a command, path, rule or way of working —
  the doc that describes it says so in the same commit. It did not — nothing to write. The task is the only place for
  what was done, when and how it was verified; never add that to a doc. `npm run agent:docs` — size of the agent files
  against their budgets; one is over — a separate optimization task.

### After a profile task — create a skill if the work repeats

When a profile task is done and the work is **reproducible and repeatable** (you did it by hand and will do it again),
create a skill for it in `.claude/skills/<name>/SKILL.md`, or log a dev task to create one. One skill per repeatable
procedure; agent docs grow by improving skills, never by adding paragraphs. This is AGENTS.md «Repeatable work → a
skill».

### Worker session handoff

Never use `/compact`, especially repeatedly. Write `handoff.md` at the worktree root and continue in a new session.
Include mistakes and wrong paths, completed work, stopping point, next steps and approaches to avoid. Tokens are
accounted per session; the task panel shows session count and each session's usage.

### Commands

```bash
npm run dev -- --port 5176 --strictPort   # Vite; offline — TFC_KEEP_MODS=1
npm run pack:fetch                        # pack jars → ~/.cache/tfc-plans/pack for MCP, npm run mods, addons
npx tsc -b                                # types
npm run lint                              # zero errors; old warnings — don't fix in passing
npx prettier --write <files>              # singleQuote, printWidth 120
npm run deploy:site                       # deploy the site from clean main
# firebase deploy --only hosting — blocked; pack data → pack server, see docs/pack-server.md
npm run deploy:rules                      # Firestore rules
npm run firebase -- <command>             # any Firebase CLI command
npm run ui:classes -- --css <file>        # CSS class audit — skill css-modules
npm run ui:boundaries                     # FSD layer imports
npm run boundaries                        # package boundaries
npm run ui:shots -- capture before --only <page>   # screenshots; then `capture after`, `diff before after`
npm run mods | serverconfig | kubejs | world | pack | guides | pack:fetch | pack:publish | freshness   # docs/architecture.md
```

### Browser checks

- Site modules are importable from the page: `await import('/src/shared/pack-data/recipes.ts')`. Prefer element refs or page JS
  over clicking screenshot coordinates. Local file into the page: put it in `public/__test.*`, `fetch` +
  `DataTransfer` into `input[type=file]`, then delete.
- A hidden browser pane freezes the page — long operations look like hangs.

### Checklist items

### Reading and small edits

Search — `dev_find`; log pages — `dev_log`; small plan edits — `dev_doc_edit` and `dev_doc_append` instead of `dev_doc_put`
with the whole text; a long plan — `dev_doc_get heading=…`.

### Attachments

Evidence that is a file — stand screenshots, logs, `verdict.json`, renders, reports — goes onto the task with
`dev_file_put task=<id> path=<file|folder>` (a folder → one zip; `each=true` — file by file; up to 50 MB per file),
not into the repo or a log note. A report or evidence bundle that should open in the site's report viewer —
`report=true` (or a name ending `*.report.zip`); an ordinary archive stays `.zip`. `addon_stand … task=<id>` attaches
its evidence itself as `*.report.zip`. Read one — `dev_file_get` (ids are in `dev_get`). Attachments live on the pack
server, the site shows them in the task card.

### Links

Tie work together with refs `#175`, `#175.3`, `doc:12#Раздел`, `note:881` — the server finds them in texts itself (a ref
that is only an example goes in backticks). Follow one — `dev_open`; explicit link — `dev_link`; log entry or doc to a
checklist item — field `item`.

## 3. Finish

- Stop the dev server you started from the worktree (Claude Code app: `preview_stop`; otherwise kill the `vite`
  process whose cwd is the worktree) — a running Vite breaks the worktree removal in `ship`.
- For a registered worktree the pinned helper supports `tfc-plans-dev commit worktree=<short> worktreePath=<WT>
message="Раздел: что сделано"` (one line, Russian). Verify the absolute path and intended staged contents first; the
  tool stages all changes. For an older helper without that argument use `git -C "$WT"` after the same checks.
- Skill `ship` — preview and confirm the authorized merge; use exact `worktreePath` when supported or the skill's
  explicit Git steps. After each task clean your obsolete reproducible builds, test copies, temporary
  files and caches; preserve source, unfinished changes and unique evidence. Verify retained refs/artifacts and no live
  process or handoff before normal Git worktree removal; never force. Prefer remote stand metadata, bounded logs or
  compact results, never automatic full report/world downloads. If the installed tool cannot do this, coordinate before
  bulk hydration. Check free disk space and pass these rules to workers/subagents.
- `dev_finish id=<id> report="…"` — short Russian report: what changed for
  players, what was checked, what wasn't (in game — never).
