# Renderer package canary (#874)

Default builds use the existing renderer. Set `VITE_SCHEMATIC_PACKAGE_CANARY=1`
only for a local or controlled preview build after checking the npm lock
integrity against the reviewed release archive. The existing 3D viewport
uses the package geometry with the site's model, texture, block and tint
sources. The 2D layer editor, library, previews and saved data formats
continue on their existing paths. Rebuild without the flag to roll back.

Local canary evidence: Chromium/WebGL loaded textured `old_brick_factory`
in the real TFC viewport: full 8933 blocks/35385 faces, Y=0 372/1616, Y=10
4660/18834, with canvas cleanup. These counts match the old engine fed
the correct canonical model table through a temporary compatibility
adapter. Layout state, item lists and rendering controls remain site-owned.
Browser smoke of the package's own optional UI is separate.
Do not remove the legacy implementation or switch the flag on by default
until #930's remaining fixtures or owner-approved stand-ins are verified.

### Extended desktop acceptance

The source-generated fixtures in `acceptance/renderer-canary/generate-fixtures.mjs`
exercise industrial Create pipes/pump, rotated stairs and glass, plus a
larger stepped airship hull. Generate them into a temporary directory:
`node acceptance/renderer-canary/generate-fixtures.mjs /tmp/renderer-fixtures`.
The corresponding original ore2dust_compact and cargoairshipforsamb1y
remain unverified: the generated fixtures cover likely technical features,
not the original structures, block entities, or authored appearance.

Desktop Chromium/WebGL used the same textured TFC viewport for both engines,
with identical canonical assets (temporarily adapted for the old engine's
model table shape). Nine PNG pairs were byte-identical across full view,
Alt-drag rotation and layer cut. For each engine, rotation changed pixels,
counts agreed and the viewport disposed its canvas without errors:

| Input                  | Full blocks/faces |  Cut | Cut blocks/faces |
| ---------------------- | ----------------: | ---: | ---------------: |
| Real old_brick_factory |      8933 / 35385 | Y=10 |     4660 / 18834 |
| Generated industrial   |         134 / 544 |  Y=1 |        118 / 408 |
| Generated airship      |       2584 / 3174 |  Y=4 |      1468 / 1284 |

The published package's opt-in path is the scope that passed. This does not
replace smoke on the exact missing assets or remove the cutover/cleanup gates.
