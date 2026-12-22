#!/usr/bin/env node
// Сигнатура native weekly job OCW сохраняется. Старый scheduler не должен выполнять очистку при rollback.
import { runScript } from './run.mjs';
if (process.argv.slice(2).join(' ') !== '--json') {
  console.error('Устаревший вызов workspaces: разрешён только сухой аудит --json.');
  process.exitCode = 2;
} else {
  runScript('workspaces.mjs', ['--json']);
}
