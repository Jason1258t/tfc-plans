import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const component = process.argv[2];
if (!['server', 'cli', 'scripts', 'packages/core'].includes(component)) {
  throw new Error('Для временного lockfile нужен известный путь компонента');
}

const file = 'package-lock.json';
const readJson = (name) => JSON.parse(fs.readFileSync(name, 'utf8'));
const sections = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const exactVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const installed = (name) => /(^|\/)node_modules\//.test(name);

function additionsFor(lock) {
  const additions = [];
  for (const [dir, old] of Object.entries(lock.packages)) {
    if (installed(dir) || (dir !== component && !dir.startsWith(component + '/'))) continue;
    const manifest = readJson(dir + '/package.json');
    for (const section of sections) {
      const was = old[section] ?? {};
      const next = manifest[section] ?? {};
      // Временное дополнение только для новых точных runtime-зависимостей; остальное проверяет обычный npm ci.
      if (Object.entries(was).some(([name, version]) => next[name] !== version)) return [];
      for (const [name, version] of Object.entries(next)) {
        if (Object.hasOwn(was, name)) continue;
        if (section !== 'dependencies' || !exactVersion.test(version)) return [];
        additions.push({ dir, name, version });
      }
    }
  }
  return additions;
}

function checkResolution(previous, candidate, additions) {
  for (const [key, record] of Object.entries(previous.packages)) {
    if (!installed(key)) continue;
    const actual = candidate.packages[key];
    if (!actual || ['version', 'resolved', 'integrity'].some((field) => actual[field] !== record[field])) {
      throw new Error(`Изменился закреплённый артефакт: ${key}`);
    }
  }
  const expected = new Set();
  for (const { dir, name, version } of additions) {
    const nested = `${dir}/node_modules/${name}`;
    const key = candidate.packages[nested] ? nested : `node_modules/${name}`;
    const record = candidate.packages[key];
    if (
      candidate.packages[dir]?.dependencies?.[name] !== version ||
      record?.version !== version ||
      !record.resolved?.startsWith('https://registry.npmjs.org/') ||
      !record.integrity?.startsWith('sha512-')
    ) {
      throw new Error(`Не подтверждён точный артефакт npm для ${name}@${version}`);
    }
    expected.add(key);
  }
  for (const key of Object.keys(candidate.packages)) {
    if (installed(key) && !Object.hasOwn(previous.packages, key) && !expected.has(key)) {
      throw new Error(`Для нового транзитивного артефакта нужен lockfile композиции: ${key}`);
    }
  }
}

const original = fs.readFileSync(file, 'utf8');
const previous = JSON.parse(original);
const additions = additionsFor(previous);
if (additions.length) {
  try {
    execFileSync(
      'npm',
      [
        'install',
        '--package-lock-only',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--registry=https://registry.npmjs.org',
      ],
      { stdio: 'inherit' },
    );
    checkResolution(previous, readJson(file), additions);
    console.log(
      `Дополнен временный lockfile CI: ${additions.map(({ name, version }) => `${name}@${version}`).join(', ')}`,
    );
  } catch (error) {
    fs.writeFileSync(file, original);
    throw error;
  }
}
