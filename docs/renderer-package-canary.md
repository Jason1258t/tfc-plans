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
