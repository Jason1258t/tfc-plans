import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const base = new URL('../pack-patches/going-nuclear/', import.meta.url);
const text = (path) => readFileSync(new URL(path, base), 'utf8');
const json = (path) => JSON.parse(text(path));
const source = text('kubejs/server_scripts/tfc_plans/goingnuclear.js');
const candidate = process.env.GOING_NUCLEAR_JAR;
const sha = 'aa645231f9ebece38aaa64c9692b0a0c06a2a76da66835c6af9242ec0ce27961';
const capture = (exists = () => true) => {
  const ops = [];
  runInNewContext(source, {
    Item: { exists },
    ServerEvents: {
      recipes: (cb) =>
        cb({
          replaceInput: (filter, before, after) => ops.push({ kind: 'input', id: filter.id, before, after }),
          remove: (filter) => ops.push({ kind: 'remove', id: filter.id }),
          shapeless: (output, inputs) => ({ id: (id) => ops.push({ kind: 'sameId', id, output, inputs }) }),
        }),
    },
  });
  return JSON.parse(JSON.stringify(ops));
};

test('Going Nuclear patch skips absent optional mods and uses only exact recipe filters', () => {
  assert.deepEqual(
    capture(() => false),
    [],
  );
  assert.deepEqual(
    capture((id) => !id.startsWith('goingnuclear:')),
    [],
  );
  assert.deepEqual(
    capture((id) => id.startsWith('goingnuclear:')),
    [],
  );
  const ops = capture();
  assert.equal(ops.length, 19);
  assert.equal(new Set(ops.map((op) => op.id)).size, 17);
  assert.equal(new Set(ops.map((op) => `${op.id}:${op.kind}:${op.before ?? ''}`)).size, ops.length);
  assert.ok(ops.every((op) => /^goingnuclear:[a-z0-9_\/]+$/.test(op.id)));
  assert.deepEqual(
    ops.filter((op) => op.kind !== 'input'),
    [
      { kind: 'remove', id: 'goingnuclear:lead_ingot_from_block' },
      {
        kind: 'sameId',
        id: 'goingnuclear:lead_ingot_from_block',
        output: '9x immersiveengineering:ingot_lead',
        inputs: ['goingnuclear:lead_block'],
      },
    ],
  );
  assert.equal(capture((id) => id !== 'immersiveengineering:ingot_lead').length, 4);
  assert.equal(capture((id) => id !== 'tfc_ie_addon:powder/uraninite').length, 15);
});

test('worldgen overrides, localization and game safety config are narrow', () => {
  for (const id of ['lead_ore', 'radioactive_cavern', 'uranium_vein']) {
    assert.deepEqual(json(`kubejs/data/neoforge/neoforge/biome_modifier/${id}.json`), { type: 'neoforge:none' });
  }
  assert.deepEqual(json('kubejs/data/goingnuclear/tags/worldgen/biome/has_structure/abandoned_plant.json'), {
    replace: true,
    values: [],
  });
  const lang = json('kubejs/assets/goingnuclear/lang/ru_ru.json');
  assert.equal(Object.keys(lang).length, 86);
  assert.ok(Object.values(lang).every((s) => typeof s === 'string' && /[А-Яа-яЁё]/.test(s)));
  const conf = text('config/goingnuclear-common.toml');
  for (const key of ['meltdownEnabled', 'accidentsEnabled', 'resonanceCascade', 'randomIncidents', 'oreEnabled']) {
    assert.match(conf, new RegExp(`^${key} = false$`, 'm'));
  }
});

test(
  'exact previously authorized candidate JAR: existing recipe IDs, input/output IDs, and language keys',
  { skip: !candidate },
  () => {
    assert.equal(createHash('sha256').update(readFileSync(candidate)).digest('hex'), sha);
    const jarJson = (name) => JSON.parse(execFileSync('unzip', ['-p', candidate, name], { encoding: 'utf8' }));
    for (const op of capture()) {
      const path = op.id.split(':')[1];
      const recipe = jarJson(`data/goingnuclear/recipe/${path}.json`);
      // Check only the part changed by the overlay; no creation of recipes, no game simulation.
      if (op.kind === 'input') {
        const side = [recipe.key, recipe.ingredients, recipe.ingredient];
        assert.ok(JSON.stringify(side).includes(`"${op.before}"`), `Missing exact item in ${op.id}`);
      } else {
        assert.equal(recipe.type, 'minecraft:crafting_shapeless');
        assert.deepEqual(recipe.ingredients, [{ item: 'goingnuclear:lead_block' }]);
        assert.deepEqual(recipe.result, { id: 'goingnuclear:lead_ingot', count: 9 });
      }
    }
    for (const id of ['lead_ore', 'radioactive_cavern', 'uranium_vein']) {
      assert.equal(jarJson(`data/neoforge/biome_modifier/${id}.json`).type, 'neoforge:add_features');
    }
    assert.ok(jarJson('data/goingnuclear/tags/worldgen/biome/has_structure/abandoned_plant.json').values.length > 0);
    const en = jarJson('assets/goingnuclear/lang/en_us.json');
    const keys = Object.keys(en).filter((k) => /^(?:block|item|fluid_type)\.goingnuclear\.[a-z0-9_]+$/.test(k));
    assert.deepEqual(Object.keys(json('kubejs/assets/goingnuclear/lang/ru_ru.json')).sort(), keys.sort());
  },
);
