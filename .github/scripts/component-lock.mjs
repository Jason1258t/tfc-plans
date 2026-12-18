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
// Временная миграция #892: удалить после фиксации обеих версий в lockfile композиции.
const resources = '@jason1258t/mc-resources';
const inspector = '@jason1258t/mc-instance-inspector';
const migrationVersion = '0.1.1';
const migrationIntegrity = {
  [resources]: 'sha512-bCBfgSy/pTIrCYa/rMl0asGOWP7codepLPcskx4Fg0OyAoAjkIKMHkajNEJWjtRol13zm7QvnLyq44IwHZWyOg==',
  [inspector]: 'sha512-2qrBSim5y+LtUVsII3xWRySrU+Dbqy1gjww7+b5mkv/KmduYAFQHj1H/R8pM91yIro/quy+bzV7I0bHCR9AXtw==',
};
const migrationHeads = {
  cli: 'e351c59aa6c7d2f6df369029a80ac7e6df985d99',
  scripts: '767838a6575295ccf39862e2190dc46a521473ef',
};
const scriptsUpgrade = (dir, section, name, from, to) =>
  dir === 'scripts' && section === 'dependencies' && name === resources && from === '0.1.0' && to === migrationVersion;
function exactMigrationArtifact(record, name) {
  const basename = name.split('/')[1];
  const depEntries = Object.entries(record?.dependencies ?? {});
  return (
    record?.version === migrationVersion &&
    record.resolved === `https://registry.npmjs.org/${name}/-/${basename}-${migrationVersion}.tgz` &&
    record.integrity === migrationIntegrity[name] &&
    (name === resources
      ? depEntries.length === 0
      : depEntries.length === 1 && record.dependencies[resources] === migrationVersion) &&
    ['optionalDependencies', 'peerDependencies'].every((section) => Object.keys(record[section] ?? {}).length === 0)
  );
}

function additionsFor(lock) {
  const additions = [];
  for (const [dir, old] of Object.entries(lock.packages)) {
    if (installed(dir) || (dir !== component && !dir.startsWith(component + '/'))) continue;
    const manifest = readJson(dir + '/package.json');
    for (const section of sections) {
      const was = old[section] ?? {};
      const next = manifest[section] ?? {};
      // Временное дополнение только для новых точных runtime-зависимостей; остальное проверяет обычный npm ci.
      if (
        Object.entries(was).some(
          ([name, version]) => next[name] !== version && !scriptsUpgrade(dir, section, name, version, next[name]),
        )
      )
        return [];
      for (const [name, version] of Object.entries(next)) {
        if (Object.hasOwn(was, name) && !scriptsUpgrade(dir, section, name, was[name], version)) continue;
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
    if (
      version === migrationVersion &&
      ((dir === 'cli' && name === inspector) || (dir === 'scripts' && name === resources))
    ) {
      if (!exactMigrationArtifact(record, name)) throw new Error(`Не совпадает артефакт миграции: ${name}`);
      if (name === inspector) {
        const nestedResources = `${key}/node_modules/${resources}`;
        const cliResources = `cli/node_modules/${resources}`;
        const resourcesKey = [nestedResources, cliResources, `node_modules/${resources}`].find(
          (entry) => candidate.packages[entry],
        );
        if (!exactMigrationArtifact(candidate.packages[resourcesKey], resources)) {
          throw new Error(`Не совпадает транзитивный артефакт миграции: ${resources}`);
        }
        expected.add(resourcesKey);
      }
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
const migrating = additions.filter(
  ({ dir, name, version }) =>
    version === migrationVersion &&
    ((dir === 'cli' && name === inspector) || (dir === 'scripts' && name === resources)),
);
if (migrating.length) {
  const verified = migrationHeads[component];
  const rev = (ref) =>
    execFileSync('git', ['-C', component, 'rev-parse', '--verify', ref], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  const sha = rev('HEAD');
  let identicalMerge = false;
  if (sha !== verified) {
    // PR checkout — синтетическое слияние. Разрешаем только 2-й родитель, совпадающий с
    // проверенным SHA, и полностью совпадающее дерево; обновление базы не может скрыть иной исходник.
    try {
      const parents = execFileSync('git', ['-C', component, 'show', '-s', '--format=%P', 'HEAD'], { encoding: 'utf8' })
        .trim()
        .split(' ');
      identicalMerge =
        parents.length === 2 && parents[1] === verified && rev('HEAD^{tree}') === rev(`${verified}^{tree}`);
    } catch {
      /* Нет ожидаемого merge parent/tree. */
    }
  }
  if ((sha !== verified && !identicalMerge) || additions.length !== 1) {
    throw new Error('Временная миграция разрешена только для проверенного коммита и одной точной зависимости');
  }
}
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
