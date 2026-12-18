/** Browser 3D backed by the pinned npm renderer; UI and source ownership remain in TFC. */
import * as renderer from '@jason1258t/mc-schematic-renderer';
import type { ItemIndex } from '@/shared/pack-data';
import type { AssetSource } from '../assetSource';
import type { Schematic } from '../schematic';
import { rendererSource } from './sourceAdapter';

export { disposeMesh, meshObject, newRenderer } from '@jason1258t/mc-schematic-renderer';

export function buildMesh(
  schematic: Schematic,
  rules: Map<string, string>,
  items: ItemIndex,
  opts?: renderer.MeshOptions,
  source?: AssetSource,
) {
  return renderer.buildMesh(schematic, rules, items, opts, rendererSource(source));
}

export function renderPreview(schematic: Schematic, rules: Map<string, string>, items: ItemIndex) {
  return renderer.renderPreview(schematic, rules, items, rendererSource());
}
