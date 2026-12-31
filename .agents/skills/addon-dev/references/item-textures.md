# Item textures for pack addons

Use this workflow when creating or replacing a flat item texture. For block faces, respect the model UV layout;
a rendered block icon and its face textures are different assets. Preserve an explicit user choice of style or size.

## References and visual brief

- Inspect similar items in the actual pack first: MCP `items_search`, `texture_get`, and `model_render` where relevant.
  Open the reference images; record the item ids and source mod. Choose references for silhouette, palette, material
  treatment and detail density, rather than copying an unrelated icon because it is convenient.
- Define the object and its recognizable parts, viewing angle, material, palette, lighting and intended texture size.
  Match the parent mod and the addon's own blocks, not just a generic Minecraft theme.
- **Pack art preference (user-approved, dev #135):** simple pixel-art forms, flat planes, clear outline and a small
  palette. For mechanical parts prefer straight edges, rectangular housings and functional details matching the
  host block. Do not simulate curves, rounded shoulders or bevels through many tiny highlights and shadow pixels.
  Avoid glossy rendering, ornate trim, noise and illustrative detail. For powders, fuel and liquids keep their
  recognizable silhouettes; this preference does not turn every object into a box. Add restrained material cues
  so the result is not a uniform colour patch. Explicit new user direction takes precedence.
- The approved example is `$TFC_ADDONS_DIR/create-aeronautics-extra-mod/art/preview-modules.png` (or
  `art/preview-modules.png` in that addon folder): modules share the onboard
  computer's simple case and panels, with functional contacts or windings. Inspect it when choosing detail density;
  do not copy its brass palette onto unrelated addons.
- Keep the generation original separate from the runtime PNG. A large source is for tool output and editing, not
  a reason to add detail. Choose a power-of-two runtime size from the parent mod and readability: usually 16 or 32
  pixels for these pack items; increase only when references or explicit requirements justify it.

## Generate the artwork

Use the harness's available generation tool for new artwork. **Codex** uses its installed `imagegen` skill and
built-in image tool for original textures. **Kimi** uses the relevant image-generation skill for flat textures or
its 3D-modeling skill when the asset needs a model or baked texture. Other agents use the equivalent available skill.
Use pack assets as visual references and inspect the texture on the final game asset. Reused textures and deterministic
asset preparation such as UV assembly, palette reduction and format conversion can use the existing tooling.

Supply the inspected references as images when supported, with each image's role explained. Merely naming a mod
is not a visual reference. A useful prompt structure (adapt to the actual item):

```text
Create one inventory item texture for [item and its function].
References: [images and which palette/material/silhouette traits to match].
Show [recognizable parts], viewed [angle], using simple forms and a few flat material shades.
Match the parent mod/host block, clear outline and restrained pixel-art detail, readable at [runtime size].
No glossy bevels, tiny highlights, ornamental trim or noisy texture; use only details that identify the item.
One complete isolated object, centered with a small transparent margin, no cropped edges.
True transparent background; no checkerboard drawn into the image, scene, text, watermark or cast ground shadow.
Use a consistent logical pixel grid and a small palette; deliver an enlarged source suitable for reduction.
```

Do not substitute a few programmatically drawn rectangles, ellipses or random noise for generated artwork.
Code is appropriate for technical patterns, UV assembly and mechanical processing when needed; original artwork
is generated unless the user requests procedural drawing. If generation is unavailable, state that limitation and
ask about an available alternative; do not silently present a procedural placeholder as a finished texture.

For revisions, preserve the approved silhouette, palette and materials and name the specific defect to fix.
Use the image tool for visual edits according to its instructions. Keep the selected original and final prompt
under the addon's `art/` directory so later work does not depend on a temporary file or an agent's personal cache.

## Prepare and inspect the game asset

- Keep the original, then use supported image processing for mechanical crop/resize/export. Preserve aspect ratio,
  transparent margins and alpha; do not remove a painted background using a rough color threshold. If it is not
  truly transparent, correct it with the image tool. Inspect edges on both light and dark backgrounds.
- Reduce to the chosen runtime size. Use nearest-neighbor for an intentionally pixel-aligned source; for smooth
  detailed art use a suitable downsampling filter and inspect the result for blur and alpha halos. Do not blindly
  apply one filter to every style. If reduction destroys identifying parts, simplify the artwork or revise size.
- Inspect beside the host block and parent-mod items, not only beside other generated artwork. A high-resolution
  pixel-styled illustration is not yet a native-size sprite. Check outline, flat planes and limited palette after
  reduction; quantization is mechanical cleanup, not a substitute for simple source geometry.
- For approved source art, preserve its silhouette, proportions and identifying marks. Do not force 16×16 or a
  fixed tiny palette when they erase the approved design: compare 32/64 first, before redrawing features. Compare
  source → runtime PNG → rendered item at equal display size; check transparent margins and all contour extremes.
  A standard single-layer `item/generated` uses the PNG alpha, not a separate clipping mask. Check custom loaders
  separately instead of assuming that every apparent cut is a mask.
- Save the runtime PNG under `src/main/resources/assets/<modid>/textures/item/<name>.png`; check the consuming
  item model and its texture reference against the addon's existing conventions. Keep source artwork outside
  runtime resources. Do not add Pillow as a runtime/build requirement just for one conversion.
- View the final PNG at native resolution, enlarged without smoothing, and in a 16/32-pixel inventory-style preview
  beside the references. Assess silhouette, material, palette, legibility, padding and transparency. A large attractive
  source alone does not prove the final icon works. Show the resulting image to the user.
- Run MCP `resources_check` for the addon and `model_render` for the consuming model when supported. If a tool
  cannot render that item model, report the limitation and inspect the PNG/model reference separately.
- Report the source and final paths, final dimensions, generation tool and prompt, references used, and checks.
  Client appearance is noted as unchecked in game only if it is load-bearing; otherwise omit it.
