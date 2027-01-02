import { strict as assert } from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { transform } from '../pack-patches/recipe-viewer-1247/materialize-overlay.mjs';

const pack = new URL('../pack-patches/', import.meta.url);
const json = (path) => JSON.parse(readFileSync(new URL(path, pack), 'utf8'));
const candidate = json('recipe-viewer-1247/candidate.json');
const profile = json('neoforge-1079/profile.json');
const generator = fileURLToPath(new URL('recipe-viewer-1247/materialize-overlay.mjs', pack));
const hex256 = /^[\da-f]{64}$/;

// No pack snapshot or vendor JAR is supplied to CI. Refusal is tested without either.
test('RecipeViewer overlay refuses non-matching source and does not create even a partial destination', () => {
  const root = mkdtempSync(join(tmpdir(), 'tfc-recipe-viewer-'));
  try {
    const fixture = Buffer.from('itemReg.forEach(item => {\n        var key = String(itemReg.getKey(item))');
    const files = Object.keys(candidate.overlayFiles);
    assert.deepEqual(files.sort(), [
      'kubejs/server_scripts/recipes/fluid_bucket_fixes.js',
      'kubejs/server_scripts/recipes/jei_cleanup.js',
    ]);
    for (const name of files) {
      assert.throws(() => transform(fixture, name), /unexpected source SHA/);
      const target = join(root, name);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, fixture);
    }
    assert.throws(() => transform(fixture, 'not-a-candidate.js'), /unexpected source SHA/);
    const dest = join(root, 'overlay');
    const failed = spawnSync(process.execPath, [generator, root, dest], { encoding: 'utf8' });
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, /unexpected source SHA/);
    assert.equal(existsSync(dest), false);
    mkdirSync(dest);
    writeFileSync(join(dest, 'preserve.txt'), 'unchanged');
    const existing = spawnSync(process.execPath, [generator, root, dest], { encoding: 'utf8' });
    assert.notEqual(existing.status, 0);
    assert.equal(readFileSync(join(dest, 'preserve.txt'), 'utf8'), 'unchanged');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('exact isolated manifest pins distinct loaders and competing recipes stay acceptance-only', () => {
  assert.equal(candidate.baseSnapshot, profile.baseSnapshot);
  assert.equal(candidate.minecraft, profile.minecraft);
  assert.equal(candidate.loader, profile.baseLoader);
  assert.equal(profile.testLoader, 'neoforge-21.1.256');
  assert.equal(profile.baseLoader, 'neoforge-21.1.251');
  assert.equal(candidate.acceptanceOnlyOverlay, 'acceptance-only/');
  for (const pair of Object.values(candidate.overlayFiles)) {
    assert.match(pair.before, hex256);
    assert.match(pair.after, hex256);
    assert.notEqual(pair.before, pair.after);
  }
  assert.match(candidate.replacement.oldSha256, hex256);
  assert.match(candidate.replacement.sha256, hex256);
  assert.match(candidate.replacement.publisherSha512, /^[\da-f]{128}$/);
  assert.equal(candidate.replacement.modId, 'polymorph');
  assert.equal(new URL(candidate.replacement.url).hostname, 'cdn.modrinth.com');
  assert.equal(new URL(profile.installer.url).hostname, 'maven.neoforged.net');
  assert.match(profile.installer.sha256, hex256);
  assert.match(profile.universalSha256, hex256);
  assert.match(profile.baselineClientManifestSha256, hex256);
  assert.equal(Object.keys(profile.requiredUnchangedMods).length, 3);
  for (const sha of Object.values(profile.requiredUnchangedMods)) assert.match(sha, hex256);
  const prefix = 'recipe-viewer-1247/acceptance-only/kubejs/data/tfc_plans_acceptance/recipe/polymorph_1247_';
  const lever = json(`${prefix}lever.json`);
  const torch = json(`${prefix}torch.json`);
  assert.equal(lever.type, 'minecraft:crafting_shapeless');
  assert.equal(torch.type, lever.type);
  assert.deepEqual(lever.ingredients, torch.ingredients);
  assert.deepEqual(lever.result, { id: 'minecraft:lever', count: 1 });
  assert.deepEqual(torch.result, { id: 'minecraft:torch', count: 1 });
});

test('NeoForge audit and game configuration parse without installed pack input', () => {
  const checker = fileURLToPath(new URL('neoforge-1079/check-loader.py', pack));
  const config = fileURLToPath(new URL('going-nuclear/config/goingnuclear-common.toml', pack));
  execFileSync('python3', [
    '-c',
    'import pathlib, sys, tomllib; compile(pathlib.Path(sys.argv[1]).read_text(), sys.argv[1], "exec"); tomllib.loads(pathlib.Path(sys.argv[2]).read_text())',
    checker,
    config,
  ]);
});
