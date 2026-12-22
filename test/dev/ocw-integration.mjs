// Транспорт из архивов в ocw-integration.sh. Никаких внешних адресов и постоянных токенов.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { randomUUID } from 'node:crypto';
import { buildPanel, command } from './ocw-browser-fixture.mjs';
const closed = process.env.TEST_PANEL_CLOSED === '1';
const dir = process.argv[2];
assert.match(dir, /^\/tmp\/ocw-panel\.[a-zA-Z0-9]+$/);
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { openAuth } = await import(dir + '/api/ocw-server/lib/auth.mjs');
const { Store } = await import(dir + '/worker/store.mjs');
const { createControl, controlServer } = await import(dir + '/worker/worker-control.mjs');
const { DirectChannel } = await import(dir + '/worker/direct-channel.mjs');
const data = dir + '/data';
mkdirSync(data);
const admin = (await openAuth(data).add('browser', 'admin', 'fixture')).key;
const site = (await openAuth(data).add('queue-reader', 'site', 'fixture')).key;
const { openTaskStore } = await import(dir + '/api/ocw-server/lib/task-store.mjs');
const tasks = openTaskStore(data);
const ref = 'tfc:demo/project:7';
tasks.insertTask({
  id: ref,
  title: 'Проверить назначение',
  author: 'test',
  state: 'queued',
  project: 'demo',
  executor: 'example',
  queuedAt: 123,
  body: 'Текст задачи из TaskService',
});
tasks.insertTask({
  id: 'local-other',
  title: 'Без исполнителя',
  author: 'test',
  state: 'queued',
  project: 'other',
  queuedAt: 124,
});
tasks.insertTask({ id: 'outside', title: 'Вне очереди', author: 'test', state: 'open' });
tasks.close();
const token = randomUUID(),
  browserToken = randomUUID();
const cert = dir + '/cert.pem',
  key = dir + '/key.pem';
const host = '127.0.0.1';
async function listen(s, addr = host) {
  s.listen(0, addr);
  await once(s, 'listening');
  return String(s.address().port);
}
async function free() {
  const s = createServer();
  const port = await listen(s);
  s.close();
  return port;
}
const store = new Store(dir + '/worker.db');
store.recordModelStats({ model: 'fixture', outcome: 'completed', durationMs: 345 });
const opened = Promise.withResolvers();
const channel = new DirectChannel({ url: 'wss://' + host + ':' + (await free()) + '/ocw/events', token });
const worker = {
  config: { strictDirectPanel: true },
  store,
  model: {},
  async publishSnapshot() {
    await channel.publish({
      statisticsProtocol: channel.statisticsProtocol,
      stateVersion: control.version(),
      manualPaused: store.paused(),
      paused: store.paused(),
      publishedAt: Date.now(),
      instances: [],
    });
    opened.resolve();
  },
};
const control = createControl(worker, 'main');
channel.worker = worker;
channel.control = control;
const grpc = controlServer(control, { cert: readFileSync(cert), key: readFileSync(key), ca: readFileSync(cert) });
const methods = [];
grpc.on('secureConnection', (socket) => assert.ok(socket.authorized));
grpc.on('stream', (_, h) => methods.push(h[':path']));
const violations = [],
  calls = [];
const trap = createServer((req, res) => {
  violations.push(req.url);
  res.writeHead(500).end();
});
const port = await free();
const child = spawn(process.execPath, ['server.mjs'], {
  cwd: dir + '/api/ocw-server',
  env: {
    OCW_PANEL_WRITES: closed ? 'closed' : 'open',
    OCW_PORT: port,
    OCW_HOST: host,
    OCW_DATA_DIR: data,
    OCW_TASKS_ADAPTER: 'builtin',
    OCW_TASKS_STORAGE: 'sqlite',
    OCW_PACK_BASE: 'http://' + host + ':' + (await listen(trap)),
    WORKER_GRPC_HOST: 'localhost',
    WORKER_GRPC_PORT: await listen(grpc, 'localhost'),
    WORKER_GRPC_CA: cert,
    WORKER_GRPC_KEY: key,
    WORKER_GRPC_CERT: cert,
    OCW_WS_HOST: host,
    OCW_WS_PORT: new URL(channel.url).port,
    OCW_WS_WORKER_KEY: token,
    OCW_WS_CERT: cert,
    OCW_WS_KEY: key,
  },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const abort = new AbortController();
let browser, panel;
const ui = createServer((req, res) => {
  if (req.url === '/') {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    return res.end('<style>' + panel.css + '</style><div id="root"></div><script src="/app.js"></script>');
  }
  if (req.url === '/app.js') {
    res.setHeader('content-type', 'application/javascript');
    return res.end(panel.bundle);
  }
  if (req.url === '/favicon.ico') return res.writeHead(204).end();
  const path = req.method + ' ' + req.url;
  const taskRead =
    path === 'GET /tasks?state=queued&sort=queued_at' || path === 'GET /tasks/' + encodeURIComponent(ref);
  if (
    req.headers['x-fixture'] !== browserToken ||
    req.headers.authorization !== 'Bearer local' ||
    req.headers.host !== ui.address().address + ':' + ui.address().port ||
    (!taskRead &&
      !/^GET \/dev\/worker(?:\/events|\/statistics\?workerEpoch=\d+|\/commands\/[\w-]+)?$|^POST \/dev\/worker\/(pause|resume)$/.test(
        path,
      ))
  ) {
    violations.push(path);
    return res.writeHead(403).end();
  }
  const upstream = request(
    {
      host,
      port,
      path: req.url,
      method: req.method,
      headers: { authorization: 'Bearer ' + (taskRead ? site : admin), 'content-type': 'application/json' },
    },
    (response) => {
      calls.push([path, response.statusCode]);
      res.writeHead(response.statusCode, { 'content-type': response.headers['content-type'] || 'application/json' });
      res.flushHeaders();
      response.pipe(res);
    },
  );
  upstream.on('error', () => res.destroy());
  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
});
try {
  const startup = AbortSignal.timeout(12000);
  await once(child.stdout, 'data', { signal: startup });
  // Вне браузера проверяем запрет записи ключом только для чтения. Тело не содержит изменений.
  const denied = await fetch('http://' + host + ':' + port + '/tasks/outside', {
    method: 'PATCH',
    headers: { authorization: 'Bearer ' + site, 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(denied.status, 403);
  const done = channel.stream('', () => {}, abort.signal);
  await Promise.race([
    opened.promise,
    done,
    once(startup, 'abort').then(() => {
      throw Error('Нет снимка WSS');
    }),
  ]);
  assert.equal(channel.statisticsProtocol, 'statistics-v1');
  const origin = 'http://' + host + ':' + (await listen(ui));
  panel = await buildPanel(origin, true, true);
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, headless: true });
  const context = await browser.newContext({ extraHTTPHeaders: { 'x-fixture': browserToken } });
  context.setDefaultTimeout(5000);
  await context.route('**/*', (r) => {
    if (new URL(r.request().url()).origin === origin) return r.continue();
    violations.push('Внешний запрос');
    return r.abort();
  });
  const pages = await Promise.all([context.newPage(), context.newPage()]);
  for (const page of pages) {
    page.on('pageerror', (e) => violations.push(e.message));
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
  }
  const sync = async () =>
    Promise.all(
      pages.map((page) =>
        page
          .locator(
            'main[data-id="' +
              control.workerEpoch +
              '-' +
              control.version() +
              '"] button[aria-pressed="' +
              store.paused() +
              '"]:enabled',
          )
          .waitFor(),
      ),
    );
  await sync();
  await Promise.all(pages.map((p) => p.locator('main[data-stat="fixture"]').waitFor({ timeout: 14000 })));
  await Promise.all(pages.map((page) => page.getByText(/^Статистика на /).waitFor()));
  for (const [i, page] of pages.entries()) {
    await page.setViewportSize({ width: i ? 390 : 1280, height: 840 });
    const queue = page.getByRole('region', { name: 'Очередь TaskService' });
    await queue.getByText('Показано 2 из 2.', { exact: false }).waitFor();
    assert.deepEqual(await queue.getByRole('listitem').locator('button').allTextContents(), [
      'Проверить назначение',
      'Без исполнителя',
    ]);
    const route = origin + '/tasks?state=queued&sort=queued_at';
    const refresh = queue.getByRole('button', { name: 'Обновить очередь' });
    await page.route(route, (r) => r.fulfill({ status: 503, json: { error: 'Временный отказ' } }));
    await refresh.click();
    await queue.getByText(/Не удалось прочитать очередь/).waitFor();
    assert.equal(await queue.getByText(/Очередь пуста/).count(), 0);
    assert.ok(await page.locator('button[aria-pressed]').isEnabled());
    await page.unroute(route);
    await refresh.click();
    await queue.getByText('Показано 2 из 2.', { exact: false }).waitFor();
    await queue.getByRole('combobox', { name: 'Назначение' }).selectOption('-');
    assert.equal(await queue.getByRole('listitem').getAttribute('value'), '2');
    await queue.getByRole('combobox', { name: 'Проект' }).selectOption('demo');
    await queue.getByText(/Нет задач с выбранными фильтрами/).waitFor();
    await queue.getByRole('combobox', { name: 'Назначение' }).selectOption({ label: 'example' });
    assert.equal(await queue.getByRole('listitem').count(), 1);
    await queue.getByRole('button', { name: 'Проверить назначение' }).press('Enter');
    await page.getByText('Текст задачи из TaskService').waitFor();
    assert.ok(await queue.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await page.getByRole('button', { name: 'Обновить задачу' }).click();
    await page.getByText('Текст задачи из TaskService').waitFor();
  }
  assert.equal(
    calls.filter(([path, status]) => path === 'GET /tasks/' + encodeURIComponent(ref) && status === 200).length,
    4,
  );
  console.log('TaskService: порядок, фильтры, полный ID и обновление с правом чтения — OK');
  if (closed) {
    await pages[0].locator('button[aria-pressed]').click();
    for (const page of pages) {
      await page.getByText(/Прямое управление отключено/).waitFor();
      await page.locator('button[aria-pressed]:disabled').waitFor();
    }
    assert.deepEqual(
      calls.filter(([p]) => p.startsWith('POST')),
      [['POST /dev/worker/pause', 409]],
    );
    assert.equal(store.paused(), false);
    assert.ok(!methods.some((m) => /Pause|Resume/.test(m)));
    assert.deepEqual(violations, []);
    console.log('Прямой вход закрыт: две вкладки, один отказ, без gRPC-команд и Pack — OK');
  } else {
    const samples = [];
    for (let i = 0; i < 30; i++) {
      samples.push(await command(pages[i % 2]));
      assert.equal(store.paused(), i % 2 === 0);
      await sync();
    }
    const sorted = [...samples].sort((a, b) => a - b);
    console.log(browser.version(), { p50: sorted[14], p95: sorted[28], samples });
    assert.equal(calls.filter(([p, status]) => p.startsWith('POST') && status === 200).length, 30);
    assert.equal(calls.filter(([p, status]) => p.endsWith('/events') && status === 200).length, 2);
    assert.equal(calls.filter(([p, status]) => p.includes('/statistics?') && status === 200).length, 2);
    assert.deepEqual(violations, []);
    console.log(
      'gRPC',
      Object.fromEntries([...new Set(methods)].map((m) => [m, methods.filter((x) => x === m).length])),
    );
    for (const m of ['PauseExecutor', 'ResumeExecutor'])
      assert.equal(methods.filter((path) => path.endsWith('/' + m)).length, 15);
    console.log('Две вкладки, WSS, статистика, gRPC mTLS, без Pack: OK');
  }
} catch (e) {
  console.error('HTTP', calls.slice(-8), 'gRPC', methods.slice(-4), 'нарушения', violations);
  if (browser)
    for (const page of browser.contexts()[0]?.pages() ?? [])
      console.error(
        await page
          .locator('body')
          .innerText({ timeout: 500 })
          .catch(() => ''),
      );
  throw e;
} finally {
  abort.abort();
  child.kill();
  grpc.stop();
  for (const s of [ui, trap]) {
    s.close();
    s.closeAllConnections();
  }
  await browser?.close();
  if (child.exitCode === null && child.signalCode === null) await once(child, 'exit');
  store.db.close();
}
