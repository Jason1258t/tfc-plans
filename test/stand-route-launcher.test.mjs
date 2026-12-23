import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { standRouteEnvironment } from '../scripts/stand-route.mjs';

const route = {
  repo: '/opt/example-release',
  env: '/home/operator/stand/env',
  script: 'node_modules/@tfc/scripts/stand-queue.mjs',
};
const sdkTarget = { kind: 'ssh', host: 'operator@example.test', socket: '/tmp/sdk.sock', storeRoot: '/tmp/store' };
const values = {
  TFC_QUEUE_REPO: route.repo,
  TFC_QUEUE_ENV: route.env,
  TFC_QUEUE_SCRIPT: route.script,
};
function fixture(fn) {
  const home = mkdtempSync(join(tmpdir(), 'tfc-stand-route-'));
  const dir = join(home, '.config', 'tfc');
  const targetFile = join(dir, 'minecraft-stand-target.json');
  mkdirSync(dir, { recursive: true });
  const write = (target) => writeFileSync(targetFile, JSON.stringify(target));
  try {
    fn({ home, write, targetFile });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

test('нет private route — прежнее окружение; существующая SDK цель и bridge без поля не меняются', () => {
  fixture(({ home, write }) => {
    const env = { HOME: home, KEEP: 'value' };
    const launch = () => standRouteEnvironment('mcp/server-read.mjs', [], env, home);
    assert.equal(launch(), env);
    write(sdkTarget);
    assert.equal(launch(), env);
    write({ kind: 'bridge', socket: '/tmp/bridge.sock', token: 'fixture-not-a-real-token' });
    assert.equal(launch(), env);
    write({ kind: 'local', socket: '/tmp/local.sock', storeRoot: '/tmp/local-store' });
    assert.equal(launch(), env);
  });
});

test('private route действует только на pack/stand MCP и CLI, не меняет SDK и входное окружение', () => {
  fixture(({ home, write, targetFile }) => {
    write({ ...sdkTarget, legacyQueue: route });
    const env = { KEEP: 'value', TFC_STAND_TARGET: targetFile };
    for (const name of [
      'mcp/server.mjs',
      'mcp/server-read.mjs',
      'mcp/server-write.mjs',
      'mcp-ocw/server.mjs',
      'stand-queue-remote.mjs',
      'addon-stand.mjs',
    ]) {
      assert.deepEqual(standRouteEnvironment(name, [], env, home), { ...env, ...values });
    }
    assert.deepEqual(
      standRouteEnvironment('mcp-call.mjs', ['--timeout', '10', 'tfc-pack', 'stand_runtime'], env, home),
      {
        ...env,
        ...values,
      },
    );
    for (const [name, args] of [
      ['mcp-dev/server.mjs', []],
      ['mcp-call.mjs', ['tfc-plans-dev', 'dev_list']],
      ['workspaces.mjs', ['--json']],
      ['deploy-site.mjs', ['--dry-run']],
      ['stand-smoke.mjs', []],
    ])
      assert.equal(standRouteEnvironment(name, args, env, home), env);
    assert.deepEqual(env, { KEEP: 'value', TFC_STAND_TARGET: targetFile });
  });
});

test('явные overrides выигрывают; чужой SSH host без полной явной конфигурации отклонён', () => {
  fixture(({ home, write, targetFile }) => {
    write({ ...sdkTarget, legacyQueue: route });
    const env = { TFC_QUEUE_REPO: '/custom/release', TFC_CLIENT_HOST: sdkTarget.host };
    assert.deepEqual(standRouteEnvironment('addon-stand.mjs', [], env, home), {
      ...env,
      TFC_QUEUE_ENV: route.env,
      TFC_QUEUE_SCRIPT: route.script,
    });
    const full = { ...values, TFC_QUEUE_SCRIPT: 'custom.mjs', TFC_CLIENT_HOST: 'other@example.test' };
    assert.equal(standRouteEnvironment('mcp/server-read.mjs', [], full, home), full);
    assert.throws(
      () => standRouteEnvironment('addon-stand.mjs', [], { TFC_CLIENT_HOST: 'other@example.test' }, home),
      /другого TFC_CLIENT_HOST/,
    );
    assert.throws(
      () =>
        standRouteEnvironment(
          'addon-stand.mjs',
          [],
          { TFC_CLIENT_HOST: 'other@example.test', TFC_QUEUE_REPO: '/custom/release' },
          home,
        ),
      /другого TFC_CLIENT_HOST/,
    );
    writeFileSync(targetFile, '{invalid-target-do-not-read');
    assert.equal(standRouteEnvironment('mcp/server-read.mjs', [], full, home), full);
  });
});

test('невалидный JSON/route не запускает старый default и не выдаёт токены/опасные значения', () => {
  fixture(({ home, write, targetFile }) => {
    const run = () => standRouteEnvironment('mcp/server-read.mjs', [], {}, home);
    writeFileSync(targetFile, '{bad-json fixture-secret');
    assert.throws(
      run,
      (error) => /прочитать конфигурацию/.test(error.message) && !error.message.includes('fixture-secret'),
    );
    for (const invalid of [
      null,
      { ...route, repo: '/tmp/../other' },
      { ...route, repo: '/tmp/a;echo' },
      { ...route, env: '/tmp/with space' },
      { ...route, env: '~/unsafe' },
      { ...route, script: '../stand-queue.mjs' },
      { ...route, script: 'arbitrary.mjs' },
      { ...route, token: 'fixture-secret' },
      { repo: route.repo, script: route.script },
    ]) {
      write({ ...sdkTarget, legacyQueue: invalid });
      assert.throws(
        run,
        (error) => /Некорректный legacyQueue/.test(error.message) && !error.message.includes('fixture-secret'),
      );
    }
    write({ kind: 'bridge', socket: '/tmp/bridge', token: 'fixture-secret', legacyQueue: route });
    assert.throws(run, /Некорректный legacyQueue/);
  });
});

test('launcher передаёт ровно три route значения при запуске и не создаёт child для неверного конфига', () => {
  fixture(({ home, write, targetFile }) => {
    const childRoot = join(home, 'checkout');
    const scriptRoot = join(childRoot, 'scripts');
    const pkg = join(childRoot, 'node_modules/@tfc/scripts');
    mkdirSync(scriptRoot, { recursive: true });
    mkdirSync(join(pkg, 'mcp'), { recursive: true });
    for (const name of ['run.mjs', 'stand-route.mjs']) {
      copyFileSync(fileURLToPath(new URL(`../scripts/${name}`, import.meta.url)), join(scriptRoot, name));
    }
    writeFileSync(
      join(pkg, 'package.json'),
      JSON.stringify({
        name: '@tfc/scripts',
        version: '1.0.0',
        type: 'module',
        exports: { './*': './*.mjs' },
      }),
    );
    writeFileSync(
      join(childRoot, 'package-lock.json'),
      JSON.stringify({
        packages: {
          'node_modules/@tfc/scripts': { version: '1.0.0' },
        },
      }),
    );
    writeFileSync(
      join(pkg, 'mcp/server-read.mjs'),
      'console.log(JSON.stringify({repo:process.env.TFC_QUEUE_REPO,env:process.env.TFC_QUEUE_ENV,script:process.env.TFC_QUEUE_SCRIPT}));\n',
    );
    const invoke = () =>
      spawnSync(process.execPath, ['scripts/run.mjs', 'mcp/server-read.mjs'], {
        cwd: childRoot,
        env: { HOME: home, TFC_STAND_TARGET: targetFile },
        encoding: 'utf8',
        timeout: 5000,
      });
    write({ ...sdkTarget, legacyQueue: route });
    const ok = invoke();
    assert.equal(ok.status, 0, ok.stderr);
    assert.deepEqual(JSON.parse(ok.stdout), route);
    write({ ...sdkTarget, legacyQueue: { ...route, env: '/tmp/unsafe;echo fixture-secret' } });
    const denied = invoke();
    assert.notEqual(denied.status, 0);
    assert.equal(denied.stdout, '');
    assert.match(denied.stderr, /Некорректный legacyQueue/);
    assert.doesNotMatch(denied.stderr, /fixture-secret/);
  });
});
