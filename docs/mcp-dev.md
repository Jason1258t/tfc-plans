# MCP `tfc-plans-dev` (git/workflow)

A second stdio MCP server, next to `tfc-pack` (`scripts/mcp/`) — but only for operations on the **project repository**
itself: worktrees, branches, commit, ship. Dev tasks, their log and their attachments live on the pack server, not in
Firestore: tasks and attachment metadata in SQLite `<DATA_DIR>/dev.db`, attachment content as files
`<DATA_DIR>/dev-files/<sha256>` (`server/pack-server/lib/dev.mjs`, `dev-files.mjs`). `dev_get` lists a task's
attachments from the task record and explicitly reports lookup failures.

- Server — `scripts/mcp-dev/server.mjs` (Node, no deps, the same minimal JSON-RPC as `tfc-pack`); registered in
  `.mcp.json` as `tfc-plans-dev`. Other agents add it to their config like `tfc-pack` (docs/agents.md).
- The main checkout is found via `git rev-parse --git-common-dir` (so it works from any worktree); `TFC_PLANS_REPO`
  overrides. Worktrees — `.claude/worktrees/<name>`, branches `feat|refactor|fix/<name>`.
- Safety: no `--force`; mutating tools refuse when the main checkout is dirty or not on `main` (parallel agents);
  `ship` is a dry-run preview unless `confirm=true`. Both `commit` and `ship` run the shared
  `npm run check` suite used by CI: lint, stand/media smoke, types, layer/package boundaries, agent definitions,
  documentation budgets, the git-hooks smoke and changed-file formatting. A missing runner or an invalid base is a
  failure; stale branches must merge main before shipping.

Tools: `git_state`, `worktree_add`, `worktree_preview`, `commit`, `ship`, `worktree_remove`, `hooks_smoke`. What their
descriptions don't say: `worktree_add` also writes the Claude app preview entry into the main checkout's
`.claude/launch.json` (port from 5190; `worktree_preview` — for an existing worktree; entries of removed worktrees
are pruned); `commit` stages everything (`git add -A`) and refuses on `main`; `ship` merges `--no-ff` into `main`,
pushes `origin/main`, removes the worktree and the branch; `worktree_remove` deletes the branch only if merged;
`hooks_smoke` runs the git-hooks smoke and returns the path of the protocol file (attach it with `dev_file_put`).

The worker tools `worker_diagnose`, `worker_logs`, `worker_control` mirror `ocw diagnose/logs/…`; the worker API is
reached with `OCW_URL`/`OCW_TOKEN` or `~/.config/ocw/client.json`. When the worker is unreachable (MCP running on
another host), `worker_diagnose` and `worker_control show` fall back to the snapshot the worker published on the
build server — fewer details, but honest; the other actions fail with the reason.

The session workflow (task → worktree → commit → ship) — skill `dev-session` (`.claude/skills/dev-session/SKILL.md`);
finish/deploy — skill `ship`.

## Dev task attachments

- `dev_get(id, notes)` lists attachment ids, names, MIME types, sizes and authors alongside the task.
- `dev_file_get(task, id)` verifies that the file belongs to the dev task, downloads it to
  `~/.cache/tfc-plans/dev-files/<id>` with size/SHA256 checks (zip unpacked into `files/`), and returns local paths
  plus inline PNG/JPEG/WebP/GIF images up to 10 MiB (up to 6, also from a zip). Logs are not analysed automatically;
  use `log_analyze` with the returned path.
- `dev_file_put(task, path, name, each, zip, report)` uploads a file, a folder (one deterministic zip, or `each=true` —
  file by file) or a list of paths (`zip=true` — one zip). Signed with the agent nick. Up to 50 MB per file; the same
  content with the same name is not stored twice. `report=true` names the zip `*.report.zip` — the site opens such an
  attachment in the report viewer; an ordinary archive stays `.zip`. `addon_stand … task=<id>` attaches `evidence/` +
  `verdict.json` this way.
- Restart the MCP process after updating its code.

## Checks before Git and deploy

`npm ci` / `npm install` installs `.githooks` through `prepare`. The absolute hook path is shared by all worktrees;
hooks dispatch to the main checkout but check the current worktree. `pre-commit` requires staged changes without
unstaged/untracked files, so the checked code matches the index. `pre-push` requires a clean checkout at the pushed
branch HEAD and checks the whole outgoing range. Other branch heads must be checked out before pushing; branch
deletions and tags do not run branch checks. Missing tools, refs or dependencies stop the operation.

Manual check: `npm run check -- --base <commit>` (default `HEAD`, including local changes and untracked files).
CI takes the PR base or the push's previous SHA, covering all commits in a multi-commit push. The site deploy command
also requires clean main and runs this suite, including with `--no-build` and `--dry-run`, before network access.
Hooks are local protection and can be bypassed explicitly with Git options; they are not server branch protection.

The git-hooks smoke (`npm run hooks:smoke`, MCP `hooks_smoke`) checks the protection itself: in a temporary clone with
a linked worktree and a temporary bare remote it runs the real `pre-commit`/`pre-push` — refusal on a syntax error,
refusal on an exceeded documentation budget, refusal of a push whose early commit has a format error, successful commit
and push, the shared `core.hooksPath` and the cleanup of `GIT_DIR`/`GIT_INDEX_FILE`. No live origin, no network, no
Firestore; the protocol is written to `~/.cache/tfc-plans/git-hooks-smoke/`. In the clone the check runs only the fast
steps (`--only lint,docs,format` of `scripts/quality-check.mjs`) — the stand, media and type checks are CI's job.
