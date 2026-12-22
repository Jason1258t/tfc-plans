#!/usr/bin/env node
/** Запускает точный установленный выпуск @tfc/scripts, сохраняя cwd и stdio вызывающей стороны. */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

export function scriptEntry(name) {
  if (!/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.mjs$/.test(name ?? '')) {
    throw new Error('Нужен относительный путь к .mjs внутри @tfc/scripts');
  }
  return require.resolve(`@tfc/scripts/${name.slice(0, -4)}`);
}

export function runScript(name, args) {
  const child = spawn(process.execPath, [scriptEntry(name), ...args], { stdio: 'inherit' });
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runScript(process.argv[2], process.argv.slice(3));
}
