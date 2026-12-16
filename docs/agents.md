# Running other coding agents on this repo

Rules for every agent are in [AGENTS.md](../AGENTS.md) (root and per folder: `src/`, `packages/core/`, `scripts/`, `scripts/mcp/`,
`cli/`, `server/`, `tools/`). Each `CLAUDE.md` is only `@AGENTS.md` plus Claude-only notes, so Claude Code and the rest read the same text.
Edit rules in `AGENTS.md`, never duplicate them in tool-specific files.

What each agent needs: (1) read `AGENTS.md`, (2) the skills, (3) the `tfc-pack` MCP server, (4) its own name for the
site work log.

## Shared pieces

| Piece         | Where                                                                                                        | Who reads it as is                                                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules         | `AGENTS.md` (+ nested)                                                                                       | Codex, Cursor, OpenCode, Copilot, Zed, … natively; Claude Code via `@AGENTS.md` in `CLAUDE.md`; Gemini CLI after the setting below                                        |
| Skills        | `.claude/skills/<name>/SKILL.md`, symlink `.agents/skills` → same folder                                     | Claude Code (`.claude/skills`), Codex (`.agents/skills`); others — open the file by hand, AGENTS.md lists them                                                            |
| MCP servers   | `scripts/mcp/server-read.mjs` + `server-write.mjs` (stdio, no deps, Node 24); combined `server.mjs` kept for | Claude Code via `.mcp.json`; others — own config, below                                                                                                                   |
| Preview ports | `.claude/launch.json` (local, gitignored)                                                                    | Claude Code app only (the app reads the main checkout's file; worktree entries — `worktree_add`/`worktree_preview`); others run `npm run dev -- --port 5176 --strictPort` |

`.agents/skills` is a git symlink: on Windows it needs `git config core.symlinks true` (Developer Mode), otherwise it
checks out as a text file — then point the agent at `.claude/skills` directly.

Firebase auth for scripts and MCP (`scripts/firestore-rest.mjs`, without a service key) loads `firebase-tools` from
the real `firebase` on `PATH`, then `npm root -g`, then the usual prefixes (`/opt/homebrew`, `/usr/local`). If the
harness's npm prefix is unrelated (Kimi Work), that is enough; otherwise set `TFC_FIREBASE_TOOLS=<firebase-tools dir>`.
The Node under which the CLI runs is chosen by the same code (`scripts/firebase-runtime.mjs`): under Node 26 the CLI
falls on the removed `buffer.SlowBuffer`, so the wrapper returns the alias and, if that is not enough, looks for a
compatible Node (20–25) itself — `TFC_FIREBASE_NODE=/path/to/node` forces a specific one. Commands of the CLI go
through the wrapper: `npm run firebase -- <command>`.

Script service keys are independent: Firestore (including the Hosting release lease) takes `TFC_FIRESTORE_KEY`,
then `GOOGLE_APPLICATION_CREDENTIALS`; Hosting takes `TFC_HOSTING_KEY`, then `GOOGLE_APPLICATION_CREDENTIALS`.
Without a key for that API, scripts use `firebase login`. Use absolute paths. On a worker with separate accounts,
set `TFC_FIRESTORE_KEY` to the Firestore key and `TFC_HOSTING_KEY` to the Hosting key; no temporary wrapper or extra
Firestore permissions for the Hosting account are needed.

## Supabase MCP

Claude Code (`.mcp.json`) and OpenCode (`opencode.json`) include the hosted Supabase MCP scoped to the project's
Supabase database. The connection URL is configuration, not a credential. Codex uses a separate
`[mcp_servers.supabase]` entry in `~/.codex/config.toml` with the same URL from `.mcp.json`.

Each interactive client authenticates separately: `claude /mcp` → Supabase → Authenticate,
`opencode mcp auth supabase`, or `codex mcp login supabase`. OAuth credentials stay in the client's local storage;
committing MCP configuration does not authorize another computer or the autonomous worker.

For unattended worker MCP access, inject a separate project-scoped Supabase access token through its secret
configuration and an `Authorization: Bearer …` header; never commit the value. Worker task/analytics storage is a
separate integration: adding MCP does not switch the active tracker or apply database migrations. Setup and token
permissions: [Supabase MCP documentation](https://supabase.com/docs/guides/ai-tools/mcp).
Full connection procedure for agents and the autonomous worker — skill [supabase-mcp](../.claude/skills/supabase-mcp/SKILL.md).

## MCP `tfc-pack` for any agent

The pack MCP is split into two stdio servers so an agent that only needs pack facts does not pay for the whole
`tools/list`:

- `tfc-pack-read` — `scripts/mcp/server-read.mjs` — only facts: items, recipes, tags, reference, guides, jars,
  bytecode, mods, KubeJS, books, blocks, resources, site lists, schematics, map. ≈ 56,9 КБ, 78 инструментов.
- `tfc-pack-write` — `scripts/mcp/server-write.mjs` — only writes and actions: guides, configs, quests, tasks,
  artefacts, datapacks, schematics, addon versions in Firestore; pack server and stand (stand_submit, pack_client,
  pack_devserver, addon_stand, schematic_print_check). ≈ 30,1 КБ, 18 инструментов.

The original combined server `scripts/mcp/server.mjs` (`tfc-pack`, all 95 tools, ≈ 88,7 КБ) is kept for backward
compatibility and shell calls. It is registered for agents nowhere: it repeats every name the two servers already
have and doubles `tools/list` in the session. Give an agent both split servers when a session spans areas (addons:
code + resources + stand) — there is no saving there. The boundary (read ∪ write = combined, disjoint) and Code Mode
coverage are checked by `npm run mcp:boundaries` (a CI step).

Both servers: one command `node <repo>/scripts/mcp/server-read.mjs` (or `server-write.mjs`). Environment:

- `TFC_FIRESTORE_KEY` — service key for site content (default `~/.config/tfc/mcp-firestore.json`, setup in
  `scripts/mcp/firestore-key.example.md`). Use an absolute path: `${VAR:-default}` expansion is Claude Code syntax.
  An unexpanded `${VAR:-default}` and `~` in the path are resolved by the server itself and by `mcp-call`, which
  starts the server from `.mcp.json` — the key file is found either way.
- `TFC_AGENT_NICK` — name written as author / `updatedBy` on tasks, plan docs, guides, config proposals and addon
  versions. **Every agent sets its own name here** (`Codex`, `Gemini`, `Cursor`, `DeepSeek`…). Unset, the servers
  guess from the launching harness (`scripts/mcp/env.mjs`: Claude Code and Kimi Work; the `AI_AGENT`, Codex, Gemini,
  Cursor and OpenCode markers are in the code but have not been tried — accepted: every setup below sets the name
  explicitly) and otherwise sign `Агент?` — never a silent `Claude`. An unexpanded
  `${VAR:-default}` (Kimi Work passes `.mcp.json` literally) is expanded by the server. As dev-task assignee pass
  `"me"` — the server substitutes this name.
- `TFC_CODE_ONLY=1` (read server) — serve only the `code` tool (Code Mode) instead of the whole fact list; off by
  default. See [mcp.md](mcp.md).
- Autonomous worker: `OCW_AGENT_NAME` from its runner takes precedence over `TFC_AGENT_NICK`, including an explicit
  `OpenCode` in the project's MCP configuration. The worker's `agentName` controls both tracker and tool signatures
  (default `OCWorker`); manual OpenCode sessions keep their own signature. Historical records are not renamed.
- The server finds `public/` of the main checkout itself (also from a worktree; override with `TFC_PACK_ROOT`); pack
  jars — from the snapshot cache `~/.cache/tfc-plans/pack/mods` (`npm run pack:fetch`; `TFC_MODS_DIR` overrides).

Paths differ per system: on Windows `~` is `%USERPROFILE%`, and the `tfc` app keeps **its own** settings (pack server
address and player/admin key) at `%APPDATA%\tfc\config.json` — not in `~/.config/tfc`, where only the MCP Firestore key
lives (`configDir()` in `cli/lib/config.mjs`); `npm run pack:fetch` reads the same file.

Point the agent at the main checkout's `server-read.mjs` / `server-write.mjs` (absolute path) — then it works from any
worktree. Config shapes below come from the tools' docs; the ones not marked «checked» were not run here (those harnesses
are not at hand) — check the current docs if one fails.

**Codex** — `~/.codex/config.toml` (or project `.codex/config.toml` in a trusted project); reads `AGENTS.md` and
`.agents/skills` itself:

```toml
[mcp_servers.tfc-pack-read]
command = "node"
args = ["/abs/path/to/tfc-taskmanager/scripts/mcp/server-read.mjs"]
env = { TFC_FIRESTORE_KEY = "/abs/home/.config/tfc/mcp-firestore.json", TFC_AGENT_NICK = "Codex" }

[mcp_servers.tfc-pack-write]
command = "node"
args = ["/abs/path/to/tfc-taskmanager/scripts/mcp/server-write.mjs"]
env = { TFC_FIRESTORE_KEY = "/abs/home/.config/tfc/mcp-firestore.json", TFC_AGENT_NICK = "Codex" }
```

**Gemini CLI** — `.gemini/settings.json` (project) or `~/.gemini/settings.json`; `context.fileName` makes it read
`AGENTS.md` instead of `GEMINI.md`:

```json
{
  "context": { "fileName": ["AGENTS.md"] },
  "mcpServers": {
    "tfc-pack-read": {
      "command": "node",
      "args": ["/abs/path/to/tfc-taskmanager/scripts/mcp/server-read.mjs"],
      "env": { "TFC_FIRESTORE_KEY": "/abs/home/.config/tfc/mcp-firestore.json", "TFC_AGENT_NICK": "Gemini" }
    },
    "tfc-pack-write": {
      "command": "node",
      "args": ["/abs/path/to/tfc-taskmanager/scripts/mcp/server-write.mjs"],
      "env": { "TFC_FIRESTORE_KEY": "/abs/home/.config/tfc/mcp-firestore.json", "TFC_AGENT_NICK": "Gemini" }
    }
  }
}
```

**Cursor** — `.cursor/mcp.json` or `~/.cursor/mcp.json`, same `mcpServers` shape as above (`TFC_AGENT_NICK: "Cursor"`):
use both `tfc-pack-read` and `tfc-pack-write` entries pointing at `server-read.mjs` / `server-write.mjs`.

**OpenCode** — checked on v2.1.4. Schema is `mcp.servers` (not `mcp` — V1 shape), substitution is
`{env:NAME}` only (no `${VAR:-default}`, no shell expansion). Config files: global `~/.config/opencode/opencode.json(c)`
and project `opencode.json(c)` or `.opencode/opencode.json(c)` — searched from the session directory **up to the filesystem
root**, so a worktree inside the repo finds the main checkout's file too, and changes apply without a restart (`/reload`
forces it). A name like `.opencode.local.json` is **not** a config file: OpenCode never reads it — the setup must go into
one of the names above (checked: a hand-made local file stayed invisible while `opencode.json` was picked up).

`opencode.json` in the repo root (committed, no machine paths) is enough — it also covers sessions in
`.claude/worktrees/*`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "tfc-pack-read": {
        "type": "local",
        "command": ["node", "scripts/mcp/server-read.mjs"],
        "environment": {
          "TFC_FIRESTORE_KEY": "~/.config/tfc/mcp-firestore.json",
          "TFC_AGENT_NICK": "OpenCode"
        }
      },
      "tfc-pack-write": {
        "type": "local",
        "command": ["node", "scripts/mcp/server-write.mjs"],
        "environment": {
          "TFC_FIRESTORE_KEY": "~/.config/tfc/mcp-firestore.json",
          "TFC_AGENT_NICK": "OpenCode"
        }
      },
      "tfc-plans-dev": {
        "type": "local",
        "command": ["node", "scripts/mcp-dev/server.mjs"],
        "environment": { "TFC_AGENT_NICK": "OpenCode" }
      }
    }
  }
}
```

`~` in the key path is fine — our servers expand it themselves. A relative `command` resolves from the **session
directory**, so start OpenCode at the repo or worktree root: from a subfolder (`tools/…`) the server script is not found.
Outside the repo tree — the global config with absolute paths (CLI keeps the rest of the file):

```bash
opencode mcp add --global tfc-pack-read --env TFC_FIRESTORE_KEY=/abs/home/.config/tfc/mcp-firestore.json --env TFC_AGENT_NICK=OpenCode \
  -- node /abs/path/to/tfc-taskmanager/scripts/mcp/server-read.mjs
opencode mcp add --global tfc-pack-write --env TFC_FIRESTORE_KEY=/abs/home/.config/tfc/mcp-firestore.json --env TFC_AGENT_NICK=OpenCode \
  -- node /abs/path/to/tfc-taskmanager/scripts/mcp/server-write.mjs
opencode mcp add --global tfc-plans-dev --env TFC_AGENT_NICK=OpenCode \
  -- node /abs/path/to/tfc-taskmanager/scripts/mcp-dev/server.mjs
opencode mcp list      # ✓ tfc-pack-read / tfc-pack-write connected
```

Check: `opencode debug config` (which files were read) + `opencode mcp list`. OpenCode reads `AGENTS.md` and
`.claude/skills`.

**DeepSeek Harness (DSH)** — checked: servers are added in the profile patch
`~/.dsh/profiles/desktop/cordis.patch.yml` (outside the repo) as `insert` entries of `@deepseek-ai/dsh-mcp-client`. The
running app picks the patch up in place (no restart) and the tools appear as `mcp__tfc-pack-read__*` and
`mcp__tfc-pack-write__*`. Give an **absolute** `node` path — a GUI-launched app has no fnm/nvm `PATH` — and keep `cwd`
at the main checkout:

```yaml
- insert:
    - id: mcp-tfc-pack-read
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: tfc-pack-read
        transport: stdio
        command: /abs/home/.local/share/fnm/aliases/default/bin/node
        args: ['/abs/path/to/tfc-taskmanager/scripts/mcp/server-read.mjs']
        cwd: /abs/path/to/tfc-taskmanager
        env:
          TFC_FIRESTORE_KEY: /abs/home/.config/tfc/mcp-firestore.json
          TFC_AGENT_NICK: DeepSeek
    - id: mcp-tfc-pack-write
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: tfc-pack-write
        transport: stdio
        command: /abs/home/.local/share/fnm/aliases/default/bin/node
        args: ['/abs/path/to/tfc-taskmanager/scripts/mcp/server-write.mjs']
        cwd: /abs/path/to/tfc-taskmanager
        env:
          TFC_FIRESTORE_KEY: /abs/home/.config/tfc/mcp-firestore.json
          TFC_AGENT_NICK: DeepSeek
```

A second entry with `serverName: tfc-plans-dev`, `scripts/mcp-dev/server.mjs` and the same `env` (`TFC_AGENT_NICK:
DeepSeek`) adds the git tools and the dev log. Both servers
connect this way: Firestore read through `groups_list`, `git_state` lists the worktrees. Skills: DSH loads
`.claude/skills` by name.

**ZCode** (desktop app; config `~/.zcode/cli/config.json`, user scope) — checked. Servers go to `mcp.servers.<name>`
in ZCode's own canonical shape; the schema is strict and a server with a wrong field is **silently dropped** (no error):

```json
{
  "mcp": {
    "servers": {
      "tfc-pack-read": {
        "type": "stdio",
        "command": "/abs/home/.local/share/fnm/aliases/default/bin/node",
        "args": ["/abs/path/to/tfc-taskmanager/scripts/mcp/server-read.mjs"],
        "env": {
          "TFC_FIRESTORE_KEY": "/abs/home/.config/tfc/mcp-firestore.json",
          "TFC_AGENT_NICK": "ZCode"
        },
        "timeoutMs": 60000
      },
      "tfc-pack-write": {
        "type": "stdio",
        "command": "/abs/home/.local/share/fnm/aliases/default/bin/node",
        "args": ["/abs/path/to/tfc-taskmanager/scripts/mcp/server-write.mjs"],
        "env": {
          "TFC_FIRESTORE_KEY": "/abs/home/.config/tfc/mcp-firestore.json",
          "TFC_AGENT_NICK": "ZCode"
        },
        "timeoutMs": 60000
      },
      "tfc-plans-dev": {
        "type": "stdio",
        "command": "/abs/home/.local/share/fnm/aliases/default/bin/node",
        "args": ["/abs/path/to/tfc-taskmanager/scripts/mcp-dev/server.mjs"],
        "env": { "TFC_AGENT_NICK": "ZCode" },
        "timeoutMs": 60000
      }
    }
  }
}
```

- `command` is a **string**, the rest in `args`; the env block is `env` (not `environment`). An OpenCode-shaped entry
  (`mcp.servers.servers`, `command: ["node", …]`) is what ZCode imported from this repo's `opencode.json` on first
  open — both servers stayed disconnected until rewritten by hand.
- **Absolute `node` path**: ZCode is a GUI app and does not see the terminal's fnm/nvm `PATH`; a bare `node` fails with
  ENOENT. The fnm `default` alias follows whatever version fnm considers default — Node 24.
- `~` in paths is not expanded — absolute paths only. Saving the file is picked up by the running session without a
  restart (the tools appear as `mcp__tfc-pack-read__*`, `mcp__tfc-pack-write__*`, `mcp__tfc-plans-dev__*`).
- Commit trailer: `Co-authored-by: ZCode <zcode@agents.invalid>` (placeholder address, not a mailbox).
- Skills: ZCode scans `.zcode/skills/` and `.agents/skills/`, **not `.claude/skills/`** — the repo's `.agents/skills`
  symlink to `.claude/skills` is what makes them load. Subagents: `<project>/.zcode/agents/*.md`, built once at session
  start (the `agents/` folder in the repo is copied there by `npm run agents:sync`); a definition added later is seen
  only by a new session.
- Without the servers connected: the same tools from a shell with `TFC_AGENT_NICK=ZCode` exported
  (`node scripts/mcp-call.mjs …`), otherwise writes are signed «Агент?»**.

**Others** — any harness with stdio MCP: same command, args and env; skills load if it scans `.claude/skills` or
`.agents/skills`, otherwise AGENTS.md tells it to open `SKILL.md` by hand.

**No MCP connection, or a call timeout shorter than the tool** — the same tools from a shell:
`node scripts/mcp-call.mjs <server> <tool> '<json>' --timeout <s>`, see [mcp.md](mcp.md) «Calling from a shell».

**`tfc-plans-dev`** (git/workflow + dev work log) — a second stdio server `node <repo>/scripts/mcp-dev/server.mjs`. It
finds the main checkout via `git rev-parse --git-common-dir` (`TFC_PLANS_REPO` overrides). **Set `TFC_AGENT_NICK` here
too** — the dev log (`dev_*`) signs every write with it, and without it the server falls back to `Claude`. Add it as a
second `mcpServers` entry next to `tfc-pack-read` / `tfc-pack-write`, with the same `env` (`TFC_AGENT_NICK: "<your name>"`).
Tools: `git_state`, `worktree_add`, `commit`, `ship`, `worktree_remove` — see [mcp-dev.md](mcp-dev.md).

Personal configs (absolute paths, keys) stay out of git; commit a shared one only when it has no machine paths.

## Several agents at once

- One worktree and one branch per session (AGENTS.md → Workflow); the main checkout stays on `main`.
- One site task per session: take it with `doing` + your name; a task `doing` under another name is someone's work.
- Shared agent files (`AGENTS.md`, `.claude/skills/`, `docs/mcp.md`, `docs/mcp-tools.md`, `docs/STATE.md`) — small,
  focused edits; merge conflicts there are resolved by keeping both sides' rules.
- Dev servers: one port per session (5176, 5177, 5179; Claude app worktree entries — from 5190); a taken port means another agent is running — pick the next.
- Firestore reads are shared (50k/day free) — the "don't loop" rule matters more with several agents.

## Datapack authoring and delivery

Follow [agents-datapacks.md](agents-datapacks.md): editable sources are site cards via MCP `datapack_put` with
current card revisions. `datapacks_inventory` and `datapack_pack_get` read the live snapshot/exact ZIP, including
legacy sources. Give the host `tfc datapacks pull <id>` instead of a manual path into KubeJS. World testing and
host confirmation remain separate from writing a draft.
