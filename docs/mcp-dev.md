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
  `ship` is a dry-run preview unless `confirm=true`; it also runs `oxlint` + `prettier --check` on the branch changed
  files (binaries from the main checkout `node_modules`; `TFC_LINT_TOOLS` overrides) and refuses on failure.

Tools: `git_state`, `worktree_add`, `worktree_preview`, `commit`, `ship`, `worktree_remove`. What their
descriptions don't say: `worktree_add` also writes the Claude app preview entry into the main checkout's
`.claude/launch.json` (port from 5190; `worktree_preview` — for an existing worktree; entries of removed worktrees
are pruned); `commit` stages everything (`git add -A`) and refuses on `main`; `ship` merges `--no-ff` into `main`,
pushes `origin/main`, removes the worktree and the branch; `worktree_remove` deletes the branch only if merged.

The session workflow (task → worktree → commit → ship) — skill `dev-session` (`.claude/skills/dev-session/SKILL.md`);
finish/deploy — skill `ship`.

## Dev task attachments

- `dev_get(id, notes)` lists attachment ids, names, MIME types, sizes and authors alongside the task.
- `dev_file_get(task, id)` verifies that the file belongs to the dev task, downloads it to
  `~/.cache/tfc-plans/dev-files/<id>` with size/SHA256 checks (zip unpacked into `files/`), and returns local paths
  plus inline PNG/JPEG/WebP/GIF images up to 10 MiB (up to 6, also from a zip). Logs are not analysed automatically;
  use `log_analyze` with the returned path.
- `dev_file_put(task, path, name, each, zip)` uploads a file, a folder (one deterministic zip, or `each=true` — file by
  file) or a list of paths (`zip=true` — one zip). Signed with the agent nick. Up to 50 MB per file; the same content
  with the same name is not stored twice. `addon_stand … task=<id>` attaches `evidence/` + `verdict.json` this way.
- Restart the MCP process after updating its code.
