# Site launch adapters

No implementation of `@tfc/scripts` belongs here. The canonical source and its rules are in
[the separate tfc-scripts repository](https://github.com/Jason1258t/tfc-scripts/blob/main/AGENTS.md).
Run installed commands from the site root with `node scripts/run.mjs <path.mjs>`, or the existing npm scripts.
The few direct wrappers preserve the tracker CLI and git hooks; `workspaces.mjs` is a read-only legacy guard for OCW.
Do not change its scheduler signature or restore an applying weekly job.
