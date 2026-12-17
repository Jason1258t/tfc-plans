---
name: ship
description: Finish a task in this repo — merge the worktree branch into main, deploy (rules/site/full), push, then remove the worktree as a separate step. Use when work is verified and ready ("пусти в деплой", "готово, выкатывай"), or before any firebase deploy.
---

# Ship: merge → deploy → push; cleanup separately

Git steps are automated by the **tfc-plans-dev** MCP server (git_state, commit, ship, worktree_remove). No deploy needed (docs, agent files, MCP tools, addon sources) → run `tfc-plans-dev ship worktree=<short> confirm=true` (merge → push), then perform the separate cleanup in §5. The raw commands below are for the deploy-ordering case.

Main folder: `MAIN=/var/lib/ocworker/projects/tfc-plans` (always on `main`). Your work is in
`.claude/worktrees/<short>` on branch `feat|refactor|fix/<short>`.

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

Each dev task carries a `project` field naming the repository it belongs to. The merge happens in that repository's
main checkout; `npm ci` runs in its root. Git tools address that project — unknown `project` is never silently redirected
to `tfc-plans` (запрет fallback). Readiness is defined by the required delivery, not by mandatory hosting: delivery
that is a branch publication, a journal entry or an install does not require `deploy:site`.

## 3. Merge into main

```bash
git -C $MAIN status --short          # must be empty and on main (git -C $MAIN branch --show-current)
git -C $MAIN merge --no-ff <branch> -m "Слияние <branch>: что сделано"
git -C $MAIN submodule sync --recursive
git -C $MAIN submodule update --init --recursive
npm --prefix "$MAIN" ci --no-audit --no-fund
```

For a first conversion of ordinary folders into submodules, use the MCP `ship` transaction: it preserves residual
folders in `~/.cache/tfc-plans/submodule-migrations/` before initializing the new checkouts. It also preserves partial
checkouts before a rollback. Backup paths are included in the result; recover local data selectively, without copying
the old source tree over the new submodule.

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

First move the session out of the worktree to the main checkout with `session.move` (the main repository root). Then
run `tfc-plans-dev` `worktree_remove worktree=<short>`: it removes the worktree and the merged branch. The tool refuses
to remove the directory from which its caller is running, so moving the session first is mandatory.

Not plain `git worktree remove` — git refuses a worktree containing submodules. The tool checks their clean, pushed
state and releases them before removing the worktree.

## 7. Report (in Russian)

What changed for players, what was checked and how, what wasn't (in game — never), deploy/push done. No internal
function names unless needed for an action.
