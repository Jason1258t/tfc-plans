---
name: agent-budget
description: Reduce AGENTS.md, skill or MCP tools/list overhead without weakening rules or contracts. Use for agent:docs budget failures and repeated context-cost audits.
---

# Agent context budgets

Start with `dev-session`; delivery uses `ship`. Work from the site root for its own context files; canonical package rules are edited in their own repository.

1. Read the optimization task and run `npm run agent:docs`; save the report outside the repo. For MCP, also run
   `node scripts/run.mjs mcp-tools-size.mjs` (real stdio, no handler calls). Budget and baseline semantics live in
   [the measurement reference](../../../docs/mcp-tool-details.md#measuring-session-overhead).
2. Before shared agent-file edits, inspect other worktrees' uncommitted changes and `git log main..<branch>` for
   those paths. Keep current requirements; do not copy stale text from an old worktree.
3. Rules: retain invariants and required entry points. Move procedures into existing skills and replace duplicate
   facts with links to their canonical docs. Verify that every removed requirement remains reachable.
4. MCP: shorten repeated tool/parameter prose; retain names, schema constraints, defaults, source selection and
   write/revision safeguards. Link complex syntax to its existing reference section; do not truncate descriptions
   at runtime, hide tools or change handlers merely to pass the budget.
5. Use a one-off Node script outside the repo to compare tool schemas with only `description` omitted and handler
   source before/after. Check initialize/tools/list/ping over stdio on combined/read/write servers; compare safe
   read-only calls. Avoid shared-database writes or submitting stand jobs for a prose change.
6. Run `npm run agent:docs` and the CI gate. Only after reviewing reductions, use
   `npm run agent:docs -- --update-baseline` to remove obsolete over-budget allowances. Never raise a ceiling to
   make the check pass. Attach before/after sizes and verification evidence to the dev task.

Docs/MCP-only delivery needs no hosting deploy. Restart connected MCP processes to load new descriptions.
