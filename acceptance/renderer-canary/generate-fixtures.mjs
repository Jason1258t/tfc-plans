import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { T, writeNbtRaw } from '../../packages/core/src/nbt.ts';
const C = (entries) => ({ type: T.Compound, value: new Map(Object.entries(entries)) });
const S = (value) => ({ type: T.String, value });
const I = (value) => ({ type: T.Int, value });
const L = (elemType, value) => ({ type: T.List, elemType, value });
export function fixture(name) {
  const industrial = name === 'industrial';
  const size = industrial ? [12, 6, 9] : [48, 14, 24];
  const palettes = [
    ['minecraft:stone', {}],
    ['minecraft:glass', {}],
    ['minecraft:spruce_stairs', { facing: 'east', half: 'bottom', shape: 'straight', waterlogged: 'false' }],
    ['create:fluid_pipe', { east: 'true', west: 'true' }],
    ['create:mechanical_pump', { facing: 'east' }],
    ['minecraft:oak_planks', {}],
  ];
  const cells = [];
  for (let x = 0; x < size[0]; x++)
    for (let y = 0; y < size[1]; y++)
      for (let z = 0; z < size[2]; z++) {
        let s;
        if (industrial) {
          if (y === 0) s = 0;
          if (y === 1 && z === 4 && x > 0 && x < size[0] - 1) s = x === 5 ? 4 : 3;
          if (y === 2 && (x === 3 || x === 8) && z > 1 && z < 7) s = 2;
          if (y === 3 && z === 4 && x > 2 && x < 9) s = 1;
        } else {
          const shape = Math.abs((x - 23.5) / 24) + Math.abs((z - 11.5) / 12);
          if (y < 6 && shape < 0.92 - (5 - y) * 0.07) s = y % 3 === 0 ? 0 : 5;
          if (y === 6 && shape < 0.92) s = shape > 0.79 ? 2 : 5;
          if (y >= 7 && y <= 11 && x > 16 && x < 31 && (z === 8 || z === 15)) s = y === 8 || y === 9 ? 1 : 5;
          if (y === 13 && x === 23 && z >= 8 && z <= 15) s = 2;
        }
        if (s !== undefined) cells.push(C({ state: I(s), pos: L(T.Int, [x, y, z].map(I)) }));
      }
  const palette = palettes.map(([id, p]) =>
    C({ Name: S(id), Properties: C(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, S(v)]))) }),
  );
  return writeNbtRaw({
    name: '',
    value: C({ size: L(T.Int, size.map(I)), palette: L(T.Compound, palette), blocks: L(T.Compound, cells) }).value,
  });
}

const output = process.argv[2];
if (!output) throw new Error('Usage: node acceptance/renderer-canary/generate-fixtures.mjs <output-directory>');
await mkdir(output, { recursive: true });
for (const name of ['industrial', 'airship']) await writeFile(path.join(output, name + '.nbt'), fixture(name));
