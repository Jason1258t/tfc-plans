#!/usr/bin/env node
// Локальная метаоперация репозитория: Git определяет состав, .claude/skills — содержание.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fs.realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const SOURCE = '.claude/skills';
const MIRROR = '.agents/skills';
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });

function checkRelative(relative) {
  const parts = relative.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || part.includes('\\') || part.includes(':'))) {
    throw new Error(`Недопустимый путь: ${relative}`);
  }
  return parts;
}

// Каждая существующая часть пути обязана быть обычным каталогом или конечным файлом.
// Ссылки не разрешаются даже внутри репозитория.
function inspect(relative, directory = false) {
  let current = ROOT;
  const parts = checkRelative(relative);
  for (let i = 0; i < parts.length; i++) {
    current = path.join(current, parts[i]);
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (!stat) return undefined;
    if (i < parts.length - 1 || directory) {
      if (!stat.isDirectory()) throw new Error(`Не обычный каталог: ${relative}`);
    } else {
      if (!stat.isFile() || stat.nlink !== 1) throw new Error(`Не обычный файл: ${relative}`);
      return stat;
    }
  }
  return fs.lstatSync(current);
}

function indexed(prefix) {
  const files = new Map();
  for (const record of git('ls-files', '--stage', '-z', '--', prefix).split('\0').filter(Boolean)) {
    const tab = record.indexOf('\t');
    const [mode, oid, stage] = record.slice(0, tab).split(' ');
    const name = record.slice(tab + 1);
    if (!name.startsWith(`${prefix}/`) || !['100644', '100755'].includes(mode) || stage !== '0') {
      throw new Error(`Недопустимая запись в Git index: ${name}`);
    }
    const relative = name.slice(prefix.length + 1);
    checkRelative(relative);
    if (files.has(relative)) throw new Error(`Дублированная запись в Git index: ${name}`);
    files.set(relative, { mode, oid });
  }
  return files;
}

function mirrorFiles(relative = MIRROR) {
  if (!inspect(relative, true)) return [];
  return fs.readdirSync(path.join(ROOT, relative), { withFileTypes: true }).flatMap((entry) => {
    const child = `${relative}/${entry.name}`;
    if (entry.isDirectory()) return mirrorFiles(child);
    inspect(child); // Отказ для symlink, hardlink и специальных файлов.
    return [child.slice(MIRROR.length + 1)];
  });
}

function bytes(relative) {
  if (!inspect(relative)) throw new Error(`Файл отсутствует: ${relative}`);
  return fs.readFileSync(path.join(ROOT, relative));
}

function sameMode(stat, mode) {
  return process.platform === 'win32' || Boolean(stat.mode & 0o111) === (mode === '100755');
}

function sync(write) {
  if (fs.realpathSync(git('rev-parse', '--show-toplevel').trim()) !== ROOT)
    throw new Error('Ожидался корень Git worktree');
  const source = indexed(SOURCE);
  const mirror = indexed(MIRROR);
  if (!source.size) throw new Error('Нет отслеживаемых исходников skills');

  // Полный preflight перед записью: не трогаем незнакомые файлы, ссылки или незастейдженный удалённый исходник.
  const content = new Map([...source].map(([file]) => [file, bytes(`${SOURCE}/${file}`)]));
  const actual = new Set(mirrorFiles());
  for (const file of actual) {
    if (!mirror.has(file) && (!source.has(file) || !bytes(`${MIRROR}/${file}`).equals(content.get(file)))) {
      throw new Error(`Неотслеживаемый файл в зеркале: ${file}`);
    }
  }
  for (const [file, meta] of mirror) {
    if (!source.has(file) && actual.has(file)) {
      const current = bytes(`${MIRROR}/${file}`);
      const previous = execFileSync('git', ['cat-file', 'blob', meta.oid], { cwd: ROOT });
      if (!current.equals(previous)) throw new Error(`Устаревший файл зеркала изменён: ${file}`);
    }
  }

  const drift = [];
  for (const [file, { mode, oid }] of source) {
    const target = `${MIRROR}/${file}`;
    const stat = inspect(target);
    if (!stat || !bytes(target).equals(content.get(file)) || !sameMode(stat, mode)) drift.push(file);
    if (!write && (mirror.get(file)?.mode !== mode || mirror.get(file)?.oid !== oid)) {
      drift.push(`${file} (Git index)`);
    }
  }
  for (const file of new Set([...actual, ...mirror.keys()])) {
    if (!source.has(file)) drift.push(`${file} (лишний)`);
  }
  if (!write && drift.length) throw new Error(`Зеркало skills не синхронизировано:\n${drift.join('\n')}`);

  if (write) {
    for (const [file, { mode }] of source) {
      const target = `${MIRROR}/${file}`;
      if (inspect(target) && bytes(target).equals(content.get(file)) && sameMode(inspect(target), mode)) continue;
      fs.mkdirSync(path.dirname(path.join(ROOT, target)), { recursive: true });
      inspect(path.posix.dirname(target), true);
      fs.writeFileSync(path.join(ROOT, target), content.get(file), { flag: 'w' });
      if (process.platform !== 'win32') fs.chmodSync(path.join(ROOT, target), mode === '100755' ? 0o755 : 0o644);
    }
    for (const file of actual) {
      if (!source.has(file)) fs.unlinkSync(path.join(ROOT, MIRROR, file));
    }
  }
  console.log(
    `skills: ${source.size} ${write ? 'синхронизировано (git add .claude/skills .agents/skills)' : 'совпадает'}`,
  );
}

try {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !['--check', '--write'].includes(args[0])) throw new Error('Ожидалось --check или --write');
  sync(args[0] === '--write');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
