import type { AssetSource as PackageSource, BlockModelsFile } from '@jason1258t/mc-schematic-renderer';
import { getDefaultSource } from '../assetSource';
import { buildMesh as buildLegacyMesh } from '../schematicMesh';

const sources = new WeakMap<object, PackageSource>();
const hasOnlyNumericValues = (value: unknown): value is NonNullable<BlockModelsFile['pm']> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every(Number.isInteger));

// Only the 3D viewport uses the package. Local dev and test builds remain opt-in.
const usePackageRenderer =
  import.meta.env.PROD && import.meta.env.MODE === 'production'
    ? import.meta.env.VITE_SCHEMATIC_PACKAGE_CANARY !== '0'
    : import.meta.env.VITE_SCHEMATIC_PACKAGE_CANARY === '1';
export const buildViewportMesh: typeof buildLegacyMesh = async (schematic, rules, items, opts, source) => {
  if (!usePackageRenderer) return buildLegacyMesh(schematic, rules, items, opts, source);

  const pkg = await import('@jason1258t/mc-schematic-renderer');
  const siteSource = source ?? getDefaultSource();
  let adapter = sources.get(siteSource);
  if (!adapter) {
    adapter = {
      models: async (ns) => {
        const file = await siteSource.models(ns);
        if (!file) return null;
        const m: BlockModelsFile['m'] = [];
        for (const model of file.m) {
          const g: unknown = Array.isArray(model) ? model[0] : model.g;
          const t: unknown = Array.isArray(model) ? model[1] : model.t;
          if (typeof g !== 'number' || !Number.isInteger(g) || !Array.isArray(t) || !t.every(Number.isInteger))
            return null;
          m.push([g, t]);
        }
        const pm = 'pm' in file && hasOnlyNumericValues(file.pm) ? file.pm : file.parts;
        return { v: 1, tex: file.tex, geo: file.geo, b: file.b, m, ...(pm ? { pm } : {}) };
      },
      texture: (path) => siteSource.texture(path),
      blockInfo: (id) => siteSource.blockInfo?.(id),
      tint: (id, props, index) => siteSource.tint?.(id, props, index),
    };
    sources.set(siteSource, adapter);
  }
  return pkg.buildMesh(schematic, rules, items, opts, adapter);
};
