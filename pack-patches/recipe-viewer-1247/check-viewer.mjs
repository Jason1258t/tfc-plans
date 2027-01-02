// No Java/MC launch: exercise exactly the old and revised JS callbacks against
// a model where wrapping a registry Item triggers the observed Rhino failure.
// This models the boundary and compares removals; actual DedicatedServer is
// covered by the separate pinned stand acceptance (#1247).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { transform } from './materialize-overlay.mjs';
import vm from 'node:vm';
const base = process.argv[2];
assert(base, 'pass exact 6dff game directory');
const fixture = [
  'woodencog:machine/unfinished',
  'woodencog:unfinished_gear',
  'woodencog:finished_gear',
  'other:unfinished',
  'minecraft:oak_boat',
  'minecraft:oak_chest_boat',
  'minecraft:bamboo_raft',
  'minecraft:bamboo_chest_raft',
  'minecraft:boat_motor',
  'tfc:wood/lectern/oak',
  'afc:wood/lectern/acacia',
  'beneath:wood/lectern/example',
  'other:wood/lectern/oak',
  'tfc:wood/log/oak',
  'simulated:iron_handle',
  'simulated:portable_engine',
];
const records = [
  [
    'fluid_bucket_fixes.js',
    'd123b19d809050ef7d293088633f1168c9a08f70227d74f9186b4563ffb4c6d2',
    '1b0ca95e66aae0e33e90f1db7219f8c4a257925191286dcddd83b6ff207aab5e',
  ],
  [
    'jei_cleanup.js',
    'ef1c7adbebb76eaa0eedecf0ce2544fa07030507438c6dc4427bd517f4679901',
    '7a37a14637740917905ba84428ee06bbcb74c56b5ef3934544b3bfd592798def',
  ],
];
const path = 'kubejs/server_scripts/recipes';
const sha = (x) => createHash('sha256').update(x).digest('hex');
function execute(script, server) {
  const removed = [],
    errors = [],
    callbacks = [];
  let exposed = 0;
  const itemReg = {
    forEach(f) {
      for (const id of fixture) {
        exposed++;
        if (server) throw new Error('Rhino model: client-only Item generic type');
        f({ id });
      }
    },
    getKey(item) {
      return item.id;
    },
    keySet() {
      return {
        forEach(f) {
          for (const id of fixture) f({ toString: () => id });
        },
      };
    },
  };
  vm.runInNewContext(script, {
    ServerEvents: { recipes() {} },
    RecipeViewerEvents: {
      removeEntries(type, f) {
        assert.equal(type, 'item');
        callbacks.push(f);
      },
    },
    Java: {
      loadClass(c) {
        assert.equal(c, 'net.minecraft.core.registries.BuiltInRegistries');
        return { ITEM: itemReg };
      },
    },
    console: { log() {} },
  });
  for (const f of callbacks) {
    try {
      f({
        remove(id) {
          removed.push(id);
        },
      });
    } catch (e) {
      errors.push(e.message);
    }
  }
  return { removed, errors, callbacks: callbacks.length, exposed };
}
for (const [name, oldSha, newSha] of records) {
  const old = readFileSync(join(base, path, name), 'utf8');
  const revised = transform(Buffer.from(old), join(path, name)).toString('utf8');
  assert.equal(sha(old), oldSha);
  assert.equal(sha(revised), newSha);
  assert.equal(
    revised,
    old.replace(
      'itemReg.forEach(item => {\n        var key = String(itemReg.getKey(item))',
      'itemReg.keySet().forEach(id => {\n        var key = String(id)',
    ),
  );
  const prior = execute(old, false),
    red = execute(old, true),
    green = execute(revised, true);
  assert.deepEqual(prior.errors, []);
  assert.equal(red.errors.length, 1);
  assert.equal(red.exposed, 1);
  assert.deepEqual(green.errors, []);
  assert.equal(green.exposed, 0);
  assert.equal(green.callbacks, prior.callbacks);
  assert.deepEqual(green.removed, prior.removed);
  assert(
    green.removed.includes(
      name === 'fluid_bucket_fixes.js' ? 'woodencog:unfinished_gear' : 'minecraft:bamboo_chest_raft',
    ),
  );
  for (const id of [
    'other:unfinished',
    'woodencog:finished_gear',
    'minecraft:boat_motor',
    'other:wood/lectern/oak',
    'tfc:wood/log/oak',
    'simulated:portable_engine',
  ])
    assert(!green.removed.includes(id));
  console.log(
    `${name}: model RED=1, GREEN=0, callbacks=${green.callbacks}, removal list identical (${green.removed.length}), object exposures=0, byte-only change PASS`,
  );
}
