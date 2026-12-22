#!/usr/bin/env node
// Стабильная точка входа для старого абсолютного пути core.hooksPath.
import { runScript } from './run.mjs';
runScript('git-hooks.mjs', process.argv.slice(2));
