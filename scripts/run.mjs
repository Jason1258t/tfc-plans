#!/usr/bin/env node
/** Запускает точный установленный выпуск @tfc/scripts, сохраняя cwd и stdio вызывающей стороны. */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { standRouteEnvironment } from './stand-route.mjs';

const require = createRequire(import.meta.url);
const ROOT = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const PACKAGE = join(ROOT, 'node_modules', '@tfc', 'scripts');

export function scriptEntry(name) {
  if (!/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.mjs$/.test(name ?? '')) {
    throw new Error('Нужен относительный путь к .mjs внутри @tfc/scripts');
  }
  let entry;
  try {
    // Node normally climbs parent directories. Never permit another worktree's install or a local workspace symlink.
    if (realpathSync(PACKAGE) !== PACKAGE) throw new Error('Внешняя ссылка node_modules/@tfc/scripts');
    const manifest = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8'));
    const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8'));
    const pinned = lock.packages?.['node_modules/@tfc/scripts'];
    if (manifest.name !== '@tfc/scripts' || !pinned?.version || pinned.link || manifest.version !== pinned.version) {
      throw new Error('Установленная версия не совпадает с lockfile');
    }
    entry = realpathSync(require.resolve(`@tfc/scripts/${name.slice(0, -4)}`));
    if (!entry.startsWith(PACKAGE + sep)) throw new Error('Команда разрешена вне текущего клона');
  } catch (error) {
    throw new Error(`В текущем клоне нужен закреплённый @tfc/scripts (npm ci): ${error.message}`);
  }
  return entry;
}

export function runScript(name, args) {
  const child = spawn(process.execPath, [scriptEntry(name), ...args], {
    stdio: 'inherit',
    env: standRouteEnvironment(name, args),
  });
  const handlers = new Map(['SIGINT', 'SIGTERM'].map((signal) => [signal, () => child.kill(signal)]));
  for (const [signal, handler] of handlers) process.on(signal, handler);
  child.once('error', (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  child.once('close', (code, signal) => {
    for (const [name, handler] of handlers) process.off(name, handler);
    process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 143);
  });
}

if (
  process.argv[1] &&
  existsSync(resolve(process.argv[1])) &&
  realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
) {
  runScript(process.argv[2], process.argv.slice(3));
}
