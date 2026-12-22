// Проверяем настоящий HTTP-сервер Pack на временной БД. Старый relay заменён локальным счётчиком.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { buildPanel } from './ocw-browser-fixture.mjs';
const server = resolve(process.argv[2], 'pack-server/server.mjs');
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const host = '127.0.0.1';
async function listen(server) {
  server.listen(0, host);
  await once(server, 'listening');
  return String(server.address().port);
}
const dir = mkdtempSync('/tmp/ocw-rollback-');
const publisher = randomUUID(),
  admin = randomUUID(),
  browserToken = randomUUID();
const key = randomUUID();
const writes = [],
  effects = [],
  violations = [];
let pack, browser, panel, hold;
let url, relayPort;
async function stopPack() {
  if (!pack || pack.exitCode !== null || pack.signalCode) return;
  const exited = once(pack, 'exit');
  pack.kill();
  await exited;
}
async function mode(value) {
  await stopPack();
  pack = spawn(process.execPath, [server], {
    cwd: dir,
    env: {
      PATH: process.env.PATH,
      HOST: host,
      PORT: '0',
      DATA_DIR: dir,
      REPO_DIR: dir,
      REPO_MANAGED: '0',
      AUTO_BUILD: 'off',
      WORKER_CONTROL_HOST: host,
      WORKER_CONTROL_PORT: relayPort,
      WORKER_CONTROL_TOKEN: key,
      PACK_OCW_LEGACY_MODE: value,
      PACK_OCW_ROLLBACK_KEY_ID: 'sender',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let output = '';
  const timer = setTimeout(() => pack.kill(), 10000);
  try {
    for await (const chunk of pack.stdout.iterator({ destroyOnReturn: false })) {
      output += chunk;
      url = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (url) {
        pack.stdout.resume();
        return;
      }
    }
    throw new Error('Pack не запустился');
  } finally {
    clearTimeout(timer);
  }
}
async function request(method, path, body, token = admin) {
  const res = await fetch(url + path, {
    method,
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(4000),
  });
  return [res.status, await res.json()];
}
async function publish(paused) {
  const [status, data] = await request(
    'PUT',
    '/dev/worker',
    {
      updatedAt: Date.now(),
      paused,
      waiting: [],
      history: [],
      instances: [],
      currentByExecutor: { main: null, freellmapi: null },
    },
    publisher,
  );
  assert.equal(status, 200, JSON.stringify(data));
}
const relay = createServer(async (req, res) => {
  assert.equal(req.headers.authorization, 'Bearer ' + key);
  effects.push(req.url);
  await publish(req.url === '/pause');
  const [, result] = await request('GET', '/dev/worker');
  res.end(JSON.stringify(result));
});
const ui = createServer(async (req, res) => {
  if (req.url === '/') {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    return res.end('<style>' + panel.css + '</style><div id="root"></div><script src="/app.js"></script>');
  }
  if (req.url === '/app.js') {
    res.setHeader('content-type', 'application/javascript');
    return res.end(panel.bundle);
  }
  if (req.url === '/favicon.ico') return res.writeHead(204).end();
  if (
    req.headers['x-fixture'] !== browserToken ||
    req.headers.authorization !== 'Bearer local' ||
    !/^\/dev\/worker(?:\/(pause|resume))?$/.test(req.url)
  ) {
    violations.push(req.url);
    return res.writeHead(403).end();
  }
  if (req.method !== 'GET') writes.push(req.url);
  try {
    const [status, data] = await request(req.method, req.url, req.method === 'POST' ? {} : undefined);
    if (hold && req.method === 'GET') {
      const delay = hold;
      hold = null;
      delay.started.resolve();
      await delay.release.promise;
    }
    res.writeHead(status).end(JSON.stringify(data));
  } catch (e) {
    res.writeHead(e.status || 500).end(JSON.stringify({ error: e.message, ...e.extra }));
  }
});
try {
  writeFileSync(
    dir + '/keys.json',
    JSON.stringify(
      [admin, publisher].map((token, i) => ({
        name: 'fixture',
        id: i ? 'sender' : 'admin',
        role: 'admin',
        hash: createHash('sha256').update(token).digest('hex'),
      })),
    ),
  );
  relayPort = await listen(relay);
  await mode('legacy');
  await publish(false);
  const origin = 'http://' + host + ':' + (await listen(ui));
  panel = await buildPanel(origin, false);
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, headless: true });
  const context = await browser.newContext({ extraHTTPHeaders: { 'x-fixture': browserToken } });
  context.setDefaultTimeout(4000);
  await context.route('**/*', (r) => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort()));
  const pages = await Promise.all([context.newPage(), context.newPage()]);
  const [a, b] = pages;
  const refresh = (p) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const button = (p) => p.locator('button[aria-pressed]');
  const ready = async (paused) =>
    Promise.all(pages.map((p) => p.locator('button[aria-pressed="' + paused + '"]:enabled').waitFor()));
  const blocked = async (text) => {
    for (const p of pages) {
      await p.getByText(text).waitFor();
      assert.equal(await button(p).count(), 0);
    }
  };
  for (const p of pages) {
    p.on('pageerror', (e) => violations.push(e.message));
    await p.goto(origin);
  }
  await ready(false);
  const delay = (hold = { started: Promise.withResolvers(), release: Promise.withResolvers() });
  await refresh(b);
  await Promise.race([
    delay.started.promise,
    once(AbortSignal.timeout(3000), 'abort').then(() => {
      throw Error('Нет чтения снимка');
    }),
  ]);
  await mode('closed');
  await button(a).click();
  await blocked(/Прежнее управление/);
  const late = b.waitForResponse(origin + '/dev/worker');
  delay.release.resolve();
  await (await late).finished();
  await b.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await blocked(/Прежнее управление/);
  assert.deepEqual(writes, ['/dev/worker/pause']);
  assert.deepEqual(effects, []);
  // Запрос старого JS в обход новых проверок панели обязан отвергнуть сам сервер.
  const oldPost = () =>
    a.evaluate(async () => {
      const r = await fetch('/dev/worker/pause', { method: 'POST', headers: { authorization: 'Bearer local' } });
      return [r.status, (await r.json()).code];
    });
  assert.deepEqual(await oldPost(), [409, 'OCW_LEGACY_CLOSED']);
  await a.reload();
  await blocked(/Прежнее управление/);
  await mode('rollback');
  await refresh(a);
  await blocked(/Ждём новый снимок/);
  assert.deepEqual(await oldPost(), [409, 'OCW_LEGACY_NOT_READY']);
  assert.deepEqual(effects, []);
  await publish(false);
  await refresh(a);
  await button(a).waitFor();
  assert.equal(await button(b).count(), 0);
  await refresh(b);
  await ready(false);
  assert.equal(writes.length, 3);
  await button(a).click();
  await a.locator('button[aria-pressed=true]:enabled').waitFor();
  await refresh(b);
  await ready(true);
  await button(b).click();
  await b.locator('button[aria-pressed=false]:enabled').waitFor();
  await refresh(a);
  await ready(false);
  assert.deepEqual(effects, ['/pause', '/resume']);
  assert.equal(writes.length, 5);
  assert.deepEqual(violations, []);
  console.log(
    'Две вкладки: закрытие, старый GET, отказ старому клиенту, ожидание нового снимка, пауза и возобновление без повтора — OK',
  );
} finally {
  await browser?.close();
  for (const s of [ui, relay]) {
    s.close();
    s.closeAllConnections();
  }
  await stopPack();
  rmSync(dir, { recursive: true, force: true });
}
