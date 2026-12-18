import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const policy = fileURLToPath(new URL('./component-lock.mjs', import.meta.url));
const implementation = fs.readFileSync(policy, 'utf8');
const inspector = '@jason1258t/mc-instance-inspector';
const resources = '@jason1258t/mc-resources';
const baseKey = `node_modules/${resources}`;
const inspectorKey = `node_modules/${inspector}`;
const resourceIntegrity =
  'sha512-bCBfgSy/pTIrCYa/rMl0asGOWP7codepLPcskx4Fg0OyAoAjkIKMHkajNEJWjtRol13zm7QvnLyq44IwHZWyOg==';
const inspectorIntegrity =
  'sha512-2qrBSim5y+LtUVsII3xWRySrU+Dbqy1gjww7+b5mkv/KmduYAFQHj1H/R8pM91yIro/quy+bzV7I0bHCR9AXtw==';
const artifact = (name, integrity, dependencies) => ({
  version: '0.1.1',
  resolved: `https://registry.npmjs.org/${name}/-/${name.split('/')[1]}-0.1.1.tgz`,
  integrity,
  ...(dependencies && { dependencies }),
});

function sample(component, mutate = () => {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'tfc-component-lock-'));
  try {
    const deps = component === 'cli' ? {} : { [resources]: '0.1.0' };
    const previous = {
      packages: {
        [component]: { dependencies: deps },
        [baseKey]: { version: '0.1.0', resolved: 'old', integrity: 'old' },
      },
    };
    const dep = component === 'cli' ? inspector : resources;
    const manifest = { dependencies: { [dep]: '0.1.1' } };
    const next = structuredClone(previous);
    next.packages[component].dependencies = { ...manifest.dependencies };
    if (component === 'cli') {
      next.packages[inspectorKey] = artifact(inspector, inspectorIntegrity, { [resources]: '0.1.1' });
      next.packages[`${inspectorKey}/${baseKey}`] = artifact(resources, resourceIntegrity);
    } else {
      next.packages[`scripts/${baseKey}`] = artifact(resources, resourceIntegrity);
    }
    const fixture = { manifest, next, head: implementation.match(new RegExp(`${component}: '([a-f0-9]{40})'`))[1] };
    mutate(fixture);
    fs.mkdirSync(path.join(temp, 'bin'));
    fs.mkdirSync(path.join(temp, component));
    fs.writeFileSync(path.join(temp, component, 'package.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(temp, 'package-lock.json'), JSON.stringify(previous));
    fs.writeFileSync(path.join(temp, 'candidate.json'), JSON.stringify(next));
    fs.writeFileSync(
      path.join(temp, 'bin/git'),
      `#!/bin/sh
if [ "$3" = show ]; then
  echo '${fixture.parents ?? 'unreviewed'}'
  exit 0
fi
case "$5" in
HEAD) echo '${fixture.head}';;
'HEAD^{tree}') echo '${fixture.tree ?? ''}';;
*'^{tree}') echo 'reviewed-tree';;
*) exit 1;;
esac
`,
      { mode: 0o755 },
    );
    fs.writeFileSync(path.join(temp, 'bin/npm'), '#!/bin/sh\ncp candidate.json package-lock.json\n', { mode: 0o755 });
    const output = spawnSync(process.execPath, [policy, component], {
      cwd: temp,
      env: { ...process.env, PATH: `${path.join(temp, 'bin')}:${process.env.PATH}` },
      encoding: 'utf8',
    });
    const final = JSON.parse(fs.readFileSync(path.join(temp, 'package-lock.json'), 'utf8'));
    return { output, final, previous, next };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

for (const component of ['cli', 'scripts']) {
  test(`accepts exact scoped migration for ${component}`, () => {
    const { output, final, next } = sample(component);
    assert.equal(output.status, 0, output.stderr);
    assert.deepEqual(final, next);
  });
}

test('accepts a GitHub merge checkout only when its approved second parent and tree match', () => {
  const { output, final, next } = sample('cli', (f) => {
    f.parents = `base ${f.head}`;
    f.head = '0'.repeat(40);
    f.tree = 'reviewed-tree';
  });
  assert.equal(output.status, 0, output.stderr);
  assert.deepEqual(final, next);
});

const rejected = [
  [
    'different synthetic merge tree',
    (f) => {
      f.parents = `base ${f.head}`;
      f.head = '0'.repeat(40);
      f.tree = 'other-tree';
    },
  ],
  [
    'different merge parent',
    (f) => {
      f.parents = 'base other';
      f.head = '0'.repeat(40);
      f.tree = 'reviewed-tree';
    },
  ],
  [
    'octopus merge',
    (f) => {
      f.parents = `base ${f.head} extra`;
      f.head = '0'.repeat(40);
      f.tree = 'reviewed-tree';
    },
  ],
  ['different source', (f) => (f.head = '0'.repeat(40))],
  ['arbitrary new runtime package alongside migration', (f) => (f.manifest.dependencies.another = '0.1.1')],
  ['changed existing lock pin', (f) => (f.next.packages[baseKey].integrity = 'other')],
  ['bad inspector integrity', (f) => (f.next.packages[inspectorKey].integrity = 'sha512-other')],
  ['unexpected inspector dependency', (f) => (f.next.packages[inspectorKey].dependencies.another = '0.1.1')],
  ['bad transitive integrity', (f) => (f.next.packages[`${inspectorKey}/${baseKey}`].integrity = 'sha512-other')],
  ['unexpected transitive artifact', (f) => (f.next.packages['node_modules/another'] = { version: '0.1.1' })],
];
for (const [label, mutate] of rejected) {
  test(`rejects ${label} and preserves old lock`, () => {
    const { output, final, previous } = sample('cli', mutate);
    assert.notEqual(output.status, 0);
    assert.deepEqual(final, previous);
  });
}
