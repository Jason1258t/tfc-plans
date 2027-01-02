---
name: ship
description: Finish a task in this repo — merge the worktree branch into main, deploy (rules/site/full), push, then remove the worktree as a separate step. Use when work is verified and ready ("пусти в деплой", "готово, выкатывай"), or before any firebase deploy.
---

# Ship: merge → deploy → push; cleanup separately

The pinned **tfc-plans-dev** helper (Scripts 0.2.2) supports absolute registered `worktreePath=<WT>` for `commit`,
`ship` and `worktree_remove` (also pass `worktree=<short>`). No deploy needed → authorized `ship ... confirm=true`
(merge → push), then separate cleanup in §6. `git_state` and `worktree_preview` still resolve legacy short names only;
use explicit Git and a free preview port for central worktrees. On older helpers use explicit Git steps and the same gates.
Do not guess a short name if paths could collide.

Canonical repository (`MAIN`, always on `main`) is e.g. `~/vscodeProjects/tfc-taskmanager` on Mac or
`/var/lib/ocworker/projects/tfc-plans` on the worker. On Mac the session's named worktree `WT` is under
`~/vscodeProjects/.worktrees/tfc-plans/`; legacy helpers use `.claude/worktrees/<short>`. Resolve the actual paths and
branch from `git worktree list` before any action. Do not create another checkout/project.

## 1. Before merging (in the worktree)

- Everything committed: `git status --short` is empty. Commit message `Раздел: что сделано` (Russian, one line).
- **Dev server started from this worktree is stopped** (Claude: `preview_stop`; otherwise kill the `vite` process
  whose cwd is the worktree). A running Vite recreates `node_modules/.vite` while the worktree is being deleted, and
  the worktree removal fails with «Directory not empty».
- `npm run check -- --base main --gate ci` passed (the same suite CI runs).
  Format changed files with `npx prettier --write <files>` first. Both `commit` and `ship` refuse on check failures.
  Merge current main into the worktree before shipping; the gate refuses a stale branch.
- Submodule changes: committed and pushed **in their repository** and on its configured main branch before shipping
  here; `ship` checks every pointer from `.gitmodules` and refuses dirty or unpushed submodules. After merging it
  initializes and updates the submodules in the main checkout before `npm ci`.
- `docs/state/<topic>.md` updated if the state changed (and the `docs/STATE.md` index line, if any).

## 2. Project of the task

`project` names the primary Git/worker route, not a limit on the task. For a multi-repo task, use the explicitly named
canonical repos, separate worktrees/PRs and coordinated merge/release order; verify each delivery and the end-to-end
result before closing. Merge in each repository's clean main; `npm ci` in its root. Never redirect unknown routes to
`tfc-plans`. Readiness is required delivery, not mandatory hosting: branch publication, journal entry or install needs no `deploy:site`.

## 3. Merge into main

```bash
git -C $MAIN status --short          # must be empty and on main (git -C $MAIN branch --show-current)
git -C $MAIN merge --no-ff <branch> -m "Слияние <branch>: что сделано"
git -C $MAIN submodule sync --recursive
git -C $MAIN submodule update --init --recursive
npm --prefix "$MAIN" ci --no-audit --no-fund
```

For a package migration that removes an initialized submodule, follow `repo-split`: preserve the old checkout and its
Git metadata before switching the main directory, or use a clean separate clone of main. Never force deinit or overwrite
old source paths. The current site uses released packages and has no initialized submodules in a fresh clone.

If the main folder has someone else's uncommitted changes or isn't on `main` — **stop and ask the user**, don't touch
them. On a merge conflict (another session merged first) — resolve in the worktree (`git merge main` there), re-check,
then merge again.

## 4. Deploy (from clean `main`, never from a branch)

The full safe procedure — skill `deploy` (`.claude/skills/deploy/SKILL.md`): verify access, pick the route,
`firestore:rules` first, `npm run deploy:site -- --dry-run` then real, verify the live URL. Pack data is set only by the
pack server; `firebase deploy --only hosting` stays blocked by predeploy (`ALLOW_FULL_HOSTING_DEPLOY=1`). `deploy:site`
refuses when another deploy is running or the site holds a commit you don't have — then update `main` and rerun (skill
`deploy` §6).

Deploy only when the task's delivery requires it. Docs, agent files, MCP tools, addon sources — no deploy needed.

## 5. Push

```bash
git -C $MAIN push
```

## 6. Remove the worktree (separate step)

Ship only merges the branch into `main` and pushes `origin/main`; it does not remove the worktree or its branch.

Move the session out of the worktree first (`session.move` or `cd "$MAIN"`); stop your processes and check no active
handoff, collector or open file depends on the path. Preserve unique evidence and source/unfinished changes; remove
only verified unused, recoverable temporary artifacts and keep the branch/ref until delivery and recovery are confirmed.
Use `tfc-plans-dev worktree_remove worktree=<short> worktreePath=<WT>` only after these checks (it also removes
its merged branch). For a clean manual tree without initialized submodules, `git -C "$MAIN" worktree remove "$WT"`
(no `--force`), then check disk space. Git refuses a tree with initialized submodules; use the supported helper or
coordinate a verified clean, pushed submodule release. Never force-deinit or delete a tree to bypass this refusal.

## 7. Report (in Russian)

What changed for players, what was checked and how, what wasn't (in game — never), deploy/push done. No internal
function names unless needed for an action.
