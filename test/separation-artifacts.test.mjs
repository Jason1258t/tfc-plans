import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  readFileSync,
  existsSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scriptEntry } from '../scripts/run.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const json = (file) => JSON.parse(readFileSync(new URL(file, new URL('../', import.meta.url)), 'utf8'));

test('канонические пакеты установлены из закреплённых архивов, без gitlinks', () => {
  const manifest = json('package.json');
  const lock = json('package-lock.json');
  assert.deepEqual(manifest.workspaces, ['packages/*']);
  assert.equal(existsSync(new URL('../server', import.meta.url)), false);
  assert.equal(existsSync(new URL('../scripts/package.json', import.meta.url)), false);
  const index = execFileSync('git', ['ls-files', '--stage'], { cwd: root, encoding: 'utf8' });
  assert.doesNotMatch(index, /^160000 /m);
  for (const name of ['@tfc/core', '@tfc/scripts', '@tfc/pack-server', '@tfc/ocw-server']) {
    const spec = manifest.dependencies?.[name] ?? manifest.devDependencies?.[name];
    const pkg = lock.packages[`node_modules/${name}`];
    assert.match(spec, /^https:\/\/github\.com\/Jason1258t\/.+\/releases\/download\/.+\.tgz$/);
    assert.equal(pkg.resolved, spec);
    assert.match(pkg.integrity, /^sha512-/);
    assert.notEqual(pkg.link, true);
  }
  for (const name of ['@tfc/core', '@tfc/scripts', '@tfc/pack-server', '@tfc/ocw-server', '@tfc/cli']) {
    const copies = Object.entries(lock.packages).filter(([path]) => path.endsWith(`node_modules/${name}`));
    assert.ok(copies.length, `${name}: нет закреплённого артефакта`);
    const [first, ...others] = copies.map(([, record]) => record);
    assert.match(first.resolved, /^https:\/\/github\.com\/Jason1258t\/.+\/releases\/download\/.+\.tgz$/);
    assert.match(first.integrity, /^sha512-/);
    for (const copy of others) {
      assert.equal(copy.resolved, first.resolved, `${name}: потребители используют разные выпуски`);
      assert.equal(copy.integrity, first.integrity, `${name}: разные байты одного компонента`);
    }
  }
  assert.match(require.resolve('@tfc/core/dev-refs'), /node_modules\/\@tfc\/core\//);
  assert.match(require.resolve('@tfc/pack-server/dev-refs'), /node_modules\/\@tfc\/pack-server\//);
  assert.match(require.resolve('@tfc/ocw-server/task-api'), /node_modules\/\@tfc\/ocw-server\//);
});

test('шлюзы MCP разрешают команды установленного выпуска; обход пути запрещён', () => {
  const config = json('.mcp.json');
  for (const name of ['tfc-pack-read', 'tfc-pack-write', 'tfc-plans-dev', 'tfc-plans-ocw']) {
    const entry = config.mcpServers[name];
    assert.equal(entry.command, 'node');
    assert.equal(entry.args[0], 'scripts/run.mjs');
    assert.match(scriptEntry(entry.args[1]), /node_modules\/\@tfc\/scripts\//);
  }
  for (const name of ['../foo.mjs', 'mcp/../../foo.mjs', '/tmp/foo.mjs', 'foo', 'https://x/a.mjs']) {
    assert.throws(() => scriptEntry(name), /Нужен относительный путь/);
  }
});

test('legacy weekly entrypoint запрещает запуск cleanup при rollback', () => {
  const result = spawnSync(process.execPath, ['scripts/workspaces.mjs', '--apply', '--remote', '--json'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /только сухой аудит/);
});

test('launcher не запускает чужой install при отсутствии или подмене пакета', () => {
  const fixture = mkdtempSync(join(tmpdir(), 'tfc-launcher-'));
  try {
    const outside = join(fixture, 'node_modules/@tfc/scripts');
    const child = join(fixture, 'worktree');
    const local = join(child, 'node_modules/@tfc/scripts');
    mkdirSync(outside, { recursive: true });
    mkdirSync(join(child, 'scripts'), { recursive: true });
    writeFileSync(
      join(outside, 'package.json'),
      JSON.stringify({
        name: '@tfc/scripts',
        version: '1.0.0',
        type: 'module',
        exports: { './*': './*.mjs' },
      }),
    );
    writeFileSync(join(outside, 'probe.mjs'), "console.log('WRONG_INSTALL');\n");
    copyFileSync(join(root, 'scripts/run.mjs'), join(child, 'scripts/run.mjs'));
    copyFileSync(join(root, 'scripts/stand-route.mjs'), join(child, 'scripts/stand-route.mjs'));
    writeFileSync(
      join(child, 'package-lock.json'),
      JSON.stringify({
        packages: {
          'node_modules/@tfc/scripts': { version: '1.0.0' },
        },
      }),
    );
    const invoke = () =>
      spawnSync(process.execPath, ['scripts/run.mjs', 'probe.mjs'], {
        cwd: child,
        encoding: 'utf8',
        timeout: 5000,
      });
    const blocked = () => {
      const result = invoke();
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /В текущем клоне нужен закреплённый @tfc\/scripts/);
      assert.doesNotMatch(result.stdout, /WRONG_INSTALL/);
    };
    blocked();
    mkdirSync(join(child, 'node_modules/@tfc'), { recursive: true });
    symlinkSync(outside, local, 'dir');
    blocked();
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
