/** Optional private legacy SSH route on the existing SDK sender target; never changes the SDK target itself. */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const ROUTE_VARS = ['TFC_QUEUE_REPO', 'TFC_QUEUE_ENV', 'TFC_QUEUE_SCRIPT'];
const ROUTED_SCRIPTS = new Set([
  'mcp/server.mjs',
  'mcp/server-read.mjs',
  'mcp/server-write.mjs',
  'mcp-ocw/server.mjs',
  'stand-queue-remote.mjs',
  'addon-stand.mjs',
]);
const ROUTED_MCPS = new Set(['tfc-pack', 'tfc-pack-read', 'tfc-pack-write', 'tfc-plans-ocw']);
const allowedEntries = new Set(['stand-queue.mjs', 'node_modules/@tfc/scripts/stand-queue.mjs']);

function mcpServer(args) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--timeout' || args[i] === '--out') i++;
    else if (!args[i].startsWith('--')) return args[i];
  }
  return undefined;
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const safeAbsolute = (value) =>
  typeof value === 'string' &&
  /^\/(?:[A-Za-z0-9._@-]+\/)*[A-Za-z0-9._@-]+$/.test(value) &&
  value
    .split('/')
    .slice(1)
    .every((part) => part !== '.' && part !== '..');

/** Add only missing queue path environment values for commands that use the legacy SSH frontend. */
export function standRouteEnvironment(name, args, env = process.env, home = homedir()) {
  if (!ROUTED_SCRIPTS.has(name) && !(name === 'mcp-call.mjs' && ROUTED_MCPS.has(mcpServer(args)))) return env;
  if (ROUTE_VARS.every((key) => env[key] !== undefined)) return env;

  const file = env.TFC_STAND_TARGET ?? join(home, '.config', 'tfc', 'minecraft-stand-target.json');
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return env;
    // Never echo the target JSON, which may contain a private SDK token.
    throw new Error('Не удалось прочитать конфигурацию цели стенда для legacyQueue');
  }
  if (!isObject(parsed)) throw new Error('Конфигурация цели стенда должна быть JSON-объектом');
  if (!Object.hasOwn(parsed, 'legacyQueue')) return env;

  const route = parsed.legacyQueue;
  if (
    parsed.kind !== 'ssh' ||
    typeof parsed.host !== 'string' ||
    !parsed.host ||
    !isObject(route) ||
    Object.keys(route).sort().join(',') !== 'env,repo,script' ||
    !safeAbsolute(route.repo) ||
    !safeAbsolute(route.env) ||
    !allowedEntries.has(route.script)
  ) {
    throw new Error('Некорректный legacyQueue: для SSH нужны repo/env (абсолютные безопасные пути) и штатный script');
  }
  if (env.TFC_CLIENT_HOST !== undefined && env.TFC_CLIENT_HOST !== parsed.host) {
    throw new Error('Для другого TFC_CLIENT_HOST требуется явно задать все три TFC_QUEUE_* пути');
  }
  return {
    ...env,
    TFC_QUEUE_REPO: env.TFC_QUEUE_REPO ?? route.repo,
    TFC_QUEUE_ENV: env.TFC_QUEUE_ENV ?? route.env,
    TFC_QUEUE_SCRIPT: env.TFC_QUEUE_SCRIPT ?? route.script,
  };
}
