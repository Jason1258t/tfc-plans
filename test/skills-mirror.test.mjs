import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../.agents/sync-skills.mjs', import.meta.url));

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tfc-skills-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  git('init', '-q');
  fs.mkdirSync(path.join(root, '.claude/skills/example/references'), { recursive: true });
  fs.mkdirSync(path.join(root, '.agents'));
  fs.copyFileSync(script, path.join(root, '.agents/sync-skills.mjs'));
  const write = (p, value) => fs.writeFileSync(path.join(root, p), value);
  write('.claude/skills/example/SKILL.md', 'original\n');
  write('.claude/skills/example/references/binary.bin', Buffer.from([0, 0x80, 0xff]));
  write('.claude/skills/example/secret-local.txt', 'not tracked\n');
  git('add', '.claude/skills/example/SKILL.md', '.claude/skills/example/references/binary.bin');
  const run = (flag, expected = 0) => {
    const result = spawnSync(process.execPath, [path.join(root, '.agents/sync-skills.mjs'), flag], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(result.status, expected, result.stderr);
    return result.stderr;
  };
  return { root, git, write, run };
}

test('зеркало содержит только отслеживаемые байты и обнаруживает дрейф и удаление', (t) => {
  const { root, git, write, run } = fixture(t);
  run('--check', 1);
  run('--write');
  git('add', '.agents/skills');
  run('--check');
  assert.deepEqual(
    fs.readFileSync(path.join(root, '.agents/skills/example/references/binary.bin')),
    Buffer.from([0, 0x80, 0xff]),
  );
  assert.equal(fs.existsSync(path.join(root, '.agents/skills/example/secret-local.txt')), false);
  write('.claude/skills/example/SKILL.md', 'changed\n');
  git('add', '.claude/skills/example/SKILL.md');
  run('--check', 1);
  run('--write');
  assert.match(run('--check', 1), /Git index/);
  git('add', '.agents/skills');
  run('--check');
  write('.agents/skills/example/SKILL.md', 'drift\n');
  run('--check', 1);
  run('--write');
  run('--check');
  git('rm', '-f', '.claude/skills/example/references/binary.bin');
  run('--check', 1);
  run('--write');
  assert.equal(fs.existsSync(path.join(root, '.agents/skills/example/references/binary.bin')), false);
  git('add', '-A', '.agents/skills');
  run('--check');
});

test('незнакомый файл не удаляется, ссылки не разыменовываются', (t) => {
  const { root, git, write, run } = fixture(t);
  run('--write');
  git('add', '.agents/skills');
  write('.agents/skills/local.txt', 'keep\n');
  assert.match(run('--write', 1), /Неотслеживаемый файл/);
  assert.equal(fs.readFileSync(path.join(root, '.agents/skills/local.txt'), 'utf8'), 'keep\n');
  fs.unlinkSync(path.join(root, '.agents/skills/local.txt'));
  if (process.platform !== 'win32') {
    const target = path.join(root, '.agents/skills/example/SKILL.md');
    const outside = path.join(root, 'outside.txt');
    fs.writeFileSync(outside, 'untouched\n');
    fs.unlinkSync(target);
    fs.symlinkSync(outside, target);
    run('--check', 1);
    run('--write', 1);
    assert.equal(fs.readFileSync(outside, 'utf8'), 'untouched\n');
    fs.unlinkSync(target);
    fs.writeFileSync(target, 'original\n');
    fs.renameSync(path.join(root, '.agents/skills'), path.join(root, 'moved'));
    fs.symlinkSync(path.join(root, 'moved'), path.join(root, '.agents/skills'), 'dir');
    run('--write', 1);
    assert.equal(fs.readFileSync(path.join(root, 'moved/example/SKILL.md'), 'utf8'), 'original\n');
  }
});
