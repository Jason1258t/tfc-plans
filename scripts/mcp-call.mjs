#!/usr/bin/env node
// Стабильная команда для агентов; реализация MCP — только в установленном @tfc/scripts.
import { runScript } from './run.mjs';
runScript('mcp-call.mjs', process.argv.slice(2));
