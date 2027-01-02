# MCP `tfc-plans-dev` (git/workflow)

A second stdio MCP server, next to `tfc-pack-read` / `tfc-pack-write` — but only for operations on the
**project repository** itself: worktrees, branches, commit, ship. Dev tasks, their log and their attachments live on the pack server, not in
Firestore: tasks and attachment metadata in SQLite `<DATA_DIR>/dev.db`, attachment content as files
`<DATA_DIR>/dev-files/<sha256>` (`server/pack-server/lib/dev.mjs`, `dev-files.mjs`). `dev_get` lists a task's
attachments from the task record and explicitly reports lookup failures.

- Server — `node scripts/run.mjs mcp-dev/server.mjs` (the pinned `@tfc/scripts` package); registered in
  `.mcp.json` as `tfc-plans-dev`. Other agents add it to their config like `tfc-pack` (docs/agents.md).
- The main checkout is found via `git rev-parse --git-common-dir` (so it works from any worktree); `TFC_PLANS_REPO`
  overrides. New local worktrees use sibling `.worktrees/tfc-plans/<name>`, branches `feat|refactor|fix/<name>`.
  Scripts 0.4.5 `worktree_add` creates this central path using the origin repository slug; an operator may set
  `TFC_PLANS_WORKTREES_DIR` to an absolute, non-symlink per-repo directory outside the canonical checkout.
  Legacy trees stay registered in place. `git_state`, `worktree_preview`, `hooks_smoke`, `commit`, `ship`,
  `worktree_remove` accept exact registered `worktreePath`; the last three also require `worktree` for compatibility.
  Ambiguous names, unregistered paths and symlink substitutions are rejected. Older helpers: use native Git to
  create the central path and check installed schemas for path support.
- Safety: no `--force`; mutating tools refuse when the main checkout is dirty or not on `main` (parallel agents);
  `ship` is a dry-run preview unless `confirm=true`. Both `commit` and `ship` run `node scripts/run.mjs quality-check.mjs`
  before writing: `commit` — the fast static gate, `ship` — the full CI gate (static, infra smokes, build; steps
  outside the gate or outside the changed paths are skipped). A missing runner or an invalid base is a
  failure; stale branches must merge main before shipping.

Tools: `git_state`, `worktree_add`, `worktree_preview`, `commit`, `ship`, `worktree_remove`, `hooks_smoke`. What their
descriptions don't say: `worktree_add` writes the Claude app preview entry into the main checkout's
`.claude/launch.json` (port from 5190; `worktree_preview` — for an existing worktree; cleanup removes only the
exact generated entry); `commit` stages everything (`git add -A`) and refuses on `main`; `ship` merges `--no-ff` into `main`,
pushes `origin/main`; separate `worktree_remove` preserves the branch and refuses ignored data or initialized submodules.
Before removal, ensure all sessions have moved out and unique evidence is retained;
`hooks_smoke` runs the git-hooks smoke and returns the path of the protocol file (attach it with `dev_file_put`).

## Code Mode (прямые вызовы без MCP-обёртки)

Все 30 инструментов `tfc-plans-dev` доступны как именованные async-функции из
`scripts/mcp-dev/code-mode-dev.mjs` с сигнатурой `(args) => Promise<string | { text, images[] }>`. Handler'ы берутся
из `tools.mjs` — те же самые, что использует `server.mjs`, поэтому ответы идентичны MCP-версии и инструменты не
зависят от транспорта: `import { git_state, commit, ship } from './code-mode-dev.mjs'`.

`server.mjs` импортирует `* as cm` из `code-mode-dev.mjs` и строит `byName` с `handler: cm[t.name]`; `name`,
`description` и `inputSchema` берутся из `TOOLS` (tools.mjs). MCP-сервер продолжает использовать те же
handler-функции; ответы идентичны.

The worker tools `worker_diagnose`, `worker_logs`, `worker_control` mirror `ocw diagnose/logs/…`; the worker API is
reached with `OCW_URL`/`OCW_TOKEN` or `~/.config/ocw/client.json`. When the worker is unreachable (MCP running on
another host), `worker_diagnose` and `worker_control show` fall back to the snapshot the worker published on the
build server — fewer details, but honest; the other actions fail with the reason.

## MCP `tfc-plans-ocw` — удалённый доступ к данным воркера (dev #517)

Third stdio MCP server, `scripts/mcp-ocw/server.mjs`, registered as `tfc-plans-ocw`. It gives the agent's computer
remote access to the autonomous OpenCode Worker data **without SSH and without publishing the worker loopback API
(127.0.0.1:8790) to the internet**: it reuses the existing worker API (OCW_URL/OCW_TOKEN or
~/.config/ocw/client.json) for live answers and the authorized build server (TFC_PACK_URL/TFC_PACK_TOKEN) for the
saved result (tracker, sessions, attachments) and the worker's published snapshot (GET /dev/worker). Live answer /
saved result / shortened snapshot are distinguished in every response.

Tools: `ocw_state` (worker state: link freshness, current task/attempt, progress, pause, resources, model), `ocw_queue`
(tracker queue in execution order `order=queue` with position/project/devId/queueId, plus live current/waiting and the
snapshot with mismatches), `ocw_find` (search worker records and attempt history by dev task number and/or project,
filters and pagination), `ocw_diagnose` (full attempt diagnostics: outcome, reason, stage, network error, duration,
last useful step, active command, loop detection, recovery/cleanup, worktrees, linked dev task), `ocw_errors`
(unsuccessful/blocked runs with filters and pagination), `ocw_logs` (attempt log with byte cursor offset/next/size/complete
for streams output|journal|tools|system), `ocw_sessions` (saved session transcripts per dev task from the build server),
`ocw_live` (live worker→build-server channel via SSE one-shot read: latest messages/actions/progress, status
ok/timeout/worker_offline/no_task/server_error, no endless subscription), `ocw_diff` (attempt change summary and related
worktrees), `ocw_export` (attempt artifacts tar.gz: attempt number, size, restore-archive presence; delivered to the
agent as a dev-task attachment fetchable with `dev_file_get` or a local cache file — the worker path itself is not a
delivery), `ocw_control` (show/cancel/retry/retry-resume/restore/export with state checks, `force` for loops, signed by
the agent). Tool descriptions are in English, output in Russian; tokens/secrets are masked.

Mutating actions (`ocw_control` cancel/retry/retry-resume/restore/export, `ocw_export`) go only through the live worker
API — without it they are refused; `show` and the read tools also work from the published snapshot.

## Code Mode (прямые вызовы без MCP-обёртки)

Все 11 инструментов `tfc-plans-ocw` доступны как именованные async-функции из
`scripts/mcp-ocw/code-mode-ocw.mjs` с сигнатурой `(args) => Promise<string | { text, images[] }>`. Handler'ы берутся
из `tools.mjs` — те же самые, что использует `server.mjs`, поэтому ответы идентичны MCP-версии и инструменты не
зависят от транспорта: `import { ocw_state, ocw_queue } from './code-mode-ocw.mjs'`.

`server.mjs` импортирует `* as cm` из `code-mode-ocw.mjs` и строит `byName` с `handler: cm[t.name]`; `name`,
`description` и `inputSchema` берутся из `TOOLS` (tools.mjs). MCP-сервер продолжает использовать те же
handler-функции; ответы идентичны.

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
branch HEAD and checks the whole outgoing range, including changes inside submodules. Other branch heads must be checked out before pushing; branch
deletions and tags do not run branch checks. Missing tools, refs or dependencies stop the operation.

Manual check: `npm run check -- --base <commit>` (default `HEAD`, including local changes and untracked files;
runs every step). `--gate commit|push|ci|deploy` takes a gateway's set instead: `commit` — fast static steps only,
`push`/`ci` — static, infra smokes and build, `deploy` — static and build without stand smokes. Steps outside the
gate or outside the changed paths are skipped and listed with the reason. Among the static steps is `classes`
(`scripts/ui/classes.mjs --check`): it fails on a mistyped `styles.x` key missing from a CSS module and on
module classes nobody takes, so a dead class or a typo turns the gate red. CI takes the PR base or the push's
previous SHA, covering all commits in a multi-commit push. The site deploy command also requires clean main and runs
the deploy gate, including with `--no-build` and `--dry-run`, before network access. Hooks are local protection and
can be bypassed explicitly with Git options; they are not server branch protection.

The git-hooks smoke (`npm run hooks:smoke`, MCP `hooks_smoke`) checks the protection itself: in a temporary clone with
a linked worktree and a temporary bare remote it runs the real `pre-commit`/`pre-push` — refusal on a syntax error,
refusal on an unknown `--only` step, refusal of a push whose early commit has a format error, successful commit and
push, the shared `core.hooksPath` and the cleanup of `GIT_DIR`/`GIT_INDEX_FILE`. No live origin, no network, no
Firestore; the protocol is written to `~/.cache/tfc-plans/git-hooks-smoke/`. In the clone the check runs only the fast
steps (`--only lint,format` of `node scripts/run.mjs quality-check.mjs`) — the stand, media and type checks are CI's job.
