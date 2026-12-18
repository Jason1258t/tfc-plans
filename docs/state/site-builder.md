# State: Building generator (removed)

Part of [STATE.md](../STATE.md); [site topic index](site.md). UI labels are quoted in Russian as they appear in the code.

## Building generator — removed

The site's building generator (`/builder`) and its generation logic have been removed from the site codebase.

What remains:

- **BuildingSpec** — the type is still stored in schematic library records as historical data (the `building` field on a
  schematic record). User schematics with `building` are not deleted and keep working in the schematic library.
- **Page `/builder`** — deleted; old links redirect to `/schematics` (the schematic library).

What was removed:

- Building generation: volumes, roofs, palettes, roles, brush, copycat trim.
- The `/builder` page itself.
- Core building modules (the generator modules); `color/`, `families/`, `grid/`, `similar/` and
  `spec` remain in `@tfc/core/building/*` as shared modules used by the schematic library.
