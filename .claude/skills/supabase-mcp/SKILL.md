---
name: supabase-mcp
description: Connect local agents and the worker to Supabase MCP. Required before any Supabase write, migration, import, seed, Storage upload or deployment to verify the available project and its intended purpose.
---

# Supabase access and target selection

## Target policy

| Project ref            | Dashboard name            | Purpose                                               |
| ---------------------- | ------------------------- | ----------------------------------------------------- |
| `emwfpnnaqtpvrbnkgdsu` | OpenCode Worker Analytics | Worker analytics, telemetry and their derived metrics |

This project is not the site's general database or the worker's built-in task database. Do not deploy the optional
`builtin/supabase` TaskService profile (`ts_*` tables/RPC), a copy of the task tracker or its acceptance fixtures here.
Connecting MCP does not select or switch a runtime storage backend. Product tests of the optional task backend need
a separately selected disposable database or local Supabase; access to Analytics is not a substitute.

## Mandatory preflight before writes

Apply this to interactive agents, autonomous workers and scripts, before each planned write batch, including SQL,
DDL/migrations, imports/seeds, Storage and function/config deployments. Connection setup alone authorizes no writes.

1. List the projects actually accessible with the current credentials (`list_projects`, or the Management API).
   For a project-scoped MCP without account tools, resolve the selected project's metadata through an authorized
   account connection or Dashboard. Establish its exact ref, name and organization; do not infer purpose from a URL,
   a valid token or the fact that only one project is available.
2. Check the actual destination: MCP `project_ref` and tool `project_id`, CLI linked project, or the script's Supabase
   URL/environment. Compare them with the metadata and the target policy above. Never print secret values.
3. Inspect existing schemas/tables and migration history. Match the task's component, intended data and affected
   objects to the project's purpose. Record the chosen ref/name, purpose and write scope in the dev task or plan.
4. If the destination is missing, ambiguous or belongs to another purpose, stop dependent writes and ask the owner
   for the correct target. Do not create a convenient schema in an unrelated accessible project. If the target and
   scope match the user's authorized task, proceed without an additional confirmation.

Recheck after changing credentials, client configuration or target. A successful `select 1` proves connectivity;
it does not authorize application migrations or prove a storage profile's live acceptance.

## Interactive clients

The repository's `.mcp.json` (Claude Code) and `opencode.json` (OpenCode) contain a project-scoped URL without secrets.
Codex uses a separate `[mcp_servers.supabase]` block in `~/.codex/config.toml` with the same URL.

Authenticate each client separately: `claude /mcp` → Supabase → Authenticate, `opencode mcp auth supabase`, or
`codex mcp login supabase`. OAuth credentials stay in the client's local storage. Committing configuration does not
authorize another client, computer or the autonomous worker.

## Unattended worker

Store `SUPABASE_ACCESS_TOKEN` in `~/.config/tfc/worker.env` with mode `0600`. Never commit its value, pass it in command
arguments or write it to logs. Transfer secrets through a protected temporary file/SSH stdin and remove staging
files after verification.

The worker's global `~/.config/opencode/opencode.json` uses a remote server named `supabase-worker` with the
project-scoped URL and header `Authorization: Bearer {env:SUPABASE_ACCESS_TOKEN}`. Its unique name avoids replacement
by the project's OAuth server: OpenCode replaces an entire same-named server object with the project configuration.

Use `ocw run` for setup and do not restart an active attempt. Resolve paths from the actual runner environment;
the standard home is `/var/lib/ocworker/agent`, with `XDG_CONFIG_HOME` pointing to its `.config` directory.

## Read-only connection checks

- From the worker host, use the official MCP SDK: `listTools` and `execute_sql` with `select 1`.
- Start a private `opencode serve --stdio` with HOME/XDG matching the runner. Call `GET /api/agent` to initialize
  built-in plugins, then `GET /api/mcp`; the list can be empty before initialization. Remove any check session.
- Keep connection checks separate from migrations and from switching task/analytics storage.

Transport, authentication and token permissions: [Supabase MCP documentation](https://supabase.com/docs/guides/ai-tools/mcp).
