import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'vite';

// Значение исходного namespace передаёт доверенный launcher до unshare, без чтения root PID 1.
assert.equal(process.platform, 'linux', 'Полная приёмка требует изолированный Linux runner');
assert.notEqual(process.getuid(), 0, 'Chromium должен работать от обычного пользователя');
const hostNamespace = process.env.TFC_ACCEPTANCE_HOST_NETNS;
assert.match(hostNamespace ?? '', /^net:\[\d+\]$/, 'Launcher не передал исходный network namespace');
const networkNamespace = await fs.readlink('/proc/self/ns/net');
assert.notEqual(networkNamespace, hostNamespace, 'Network namespace не изолирован');
const interfaces = JSON.parse(execFileSync('ip', ['-j', 'address'], { encoding: 'utf8' }));
assert.ok(interfaces.length === 1 && interfaces[0].ifname === 'lo', 'Нужен network namespace только с loopback');
for (const family of ['-4', '-6']) {
  const routes = JSON.parse(execFileSync('ip', [family, '-j', 'route', 'show', 'table', 'all'], { encoding: 'utf8' }));
  assert.ok(
    routes.every((route) => route.dev === 'lo' && !route.gateway && route.dst !== 'default'),
    'В изолированном namespace есть внешний маршрут',
  );
}
const project = 'demo-tfc-screenshots';
const chrome = process.env.CHROME_PATH;
assert.ok(chrome && path.isAbsolute(chrome), 'CHROME_PATH должен указывать на Chromium с sandbox');
let server;
let profile;
let child;
try {
  await import('./seed.mjs');
  server = await createServer({ mode: 'acceptance' });
  await server.listen();
  const output = await fs.mkdtemp(path.join(os.tmpdir(), 'tfc-auth-evidence-'));
  profile = await fs.mkdtemp(path.join(os.tmpdir(), 'tfc-auth-profile-'));
  child = spawn(
    chrome,
    [
      '--headless=new',
      '--remote-debugging-pipe',
      '--no-first-run',
      '--disable-background-networking',
      '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--user-data-dir=' + profile,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] },
  );
  let browserError = '';
  child.stderr.on('data', (data) => {
    browserError = (browserError + data).slice(-4096);
  });
  child.stdio[4].setEncoding('utf8');
  let events = () => {};
  let buffer = '',
    seq = 0;
  const pending = new Map();
  child.stdio[4].on('data', (t) => {
    buffer += t;
    for (let i; (i = buffer.indexOf('\0')) >= 0;) {
      const msg = JSON.parse(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
      if (msg.method) void events(msg);
      const cb = pending.get(msg.id);
      if (cb) {
        pending.delete(msg.id);
        msg.error ? cb.reject(msg.error) : cb.resolve(msg.result);
      }
    }
  });
  const launchFailure = (message) => {
    browserError = message;
    for (const waiter of pending.values()) waiter.reject(new Error(message));
    pending.clear();
  };
  child.once('error', () => launchFailure('Не удалось запустить Chromium'));
  child.once('close', () => launchFailure('Chromium завершился: ' + browserError));
  function cdp(method, params, sessionId) {
    const id = ++seq;
    const promise = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    return Promise.race([
      promise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(method + ' timeout: ' + browserError)), 12_000).unref(),
      ),
    ]);
  }
  const denied = [];
  const requests = [];
  const allowed = new Set(['http://127.0.0.1:5176', 'http://127.0.0.1:19099', 'http://127.0.0.1:18080']);
  assert.ok((await cdp('Browser.getVersion')).product.includes('Chrome'));
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const call = (method, params) => cdp(method, params, sessionId);
  // Fetch перехватывает все запросы страницы до отправки, включая переходы и подресурсы.
  const intercept = async (msg) => {
    if (msg.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = msg.params;
    const origin = new URL(request.url).origin;
    requests.push(request.url);
    if (!allowed.has(origin)) {
      denied.push(request.url);
      await call('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    } else await call('Fetch.continueRequest', { requestId });
  };
  events = intercept;
  await call('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });
  await call('Network.enable');
  await call('Network.setCookie', { name: 'tfc_nick', value: 'ClaudeTest', url: 'http://127.0.0.1:5176' });
  await call('Page.navigate', { url: 'http://127.0.0.1:5176/dev/freellmapi' });
  async function evaluate(expression) {
    const value = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    assert.ok(!value.exceptionDetails, JSON.stringify(value.exceptionDetails));
    return value.result.value;
  }
  async function waitFor(expression) {
    for (let i = 0; i < 150; i++) {
      if (await evaluate(expression)) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('Состояние не наступило: ' + expression + '\n' + (await evaluate('document.body.innerText')));
  }
  const gate = `document.body.innerText.includes('Разработка — только для игроков')`;
  const link = `!!document.querySelector('a[href="https://127.0.0.1:19999/synthetic-admin"]')`;
  async function capture(name) {
    const { data } = await call('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(output, name + '.png'), Buffer.from(data, 'base64'));
  }
  async function login(role) {
    await waitFor(`!!document.querySelector('aside[aria-label="Локальная приёмка"] select')`);
    await evaluate(`(() => {
      const select = document.querySelector('aside[aria-label="Локальная приёмка"] select');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ${JSON.stringify(role)});
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await evaluate(`document.querySelector('aside[aria-label="Локальная приёмка"] button').click()`);
    await waitFor(`document.body.innerText.includes('Выполнен локальный вход: ${role}')`);
    return evaluate(`import('/src/shared/api/firebase.ts').then(async ({auth, appCheck, app}) => ({
      claims: (await auth.currentUser.getIdTokenResult(true)).claims,
      project: app.options.projectId, appCheck: appCheck === null
    }))`);
  }
  await waitFor(gate);
  assert.equal(
    await evaluate(`import('/src/shared/api/firebase.ts').then(({auth}) => auth.currentUser === null)`),
    true,
  );
  assert.equal(await evaluate(link), false);
  await capture('signed-out');
  await login('guest');
  await waitFor(gate);
  await waitFor(
    `!![...document.querySelectorAll('button')].find((button) => button.textContent.includes('Больше не показывать подсказки'))`,
  );
  await evaluate(
    `[...document.querySelectorAll('button')].find((button) => button.textContent.includes('Больше не показывать подсказки')).click()`,
  );
  assert.equal(await evaluate(link), false);
  await capture('guest');
  const player = await login('player');
  assert.equal(player.claims.player, true);
  assert.equal(player.claims.role, 'player');
  await waitFor(`!!document.querySelector('main h1')`);
  assert.equal(await evaluate(link), false);
  await capture('player');
  const admin = await login('admin');
  assert.equal(admin.project, project);
  assert.equal(admin.appCheck, true);
  assert.equal(admin.claims.player, true);
  assert.equal(admin.claims.role, 'admin');
  await waitFor(link);
  await waitFor(`(() => {
    const h1 = document.querySelector('main h1');
    const bounds = h1?.getBoundingClientRect();
    return bounds && bounds.top >= 0 && bounds.bottom < innerHeight && getComputedStyle(h1).visibility === 'visible'
      && h1.contains(document.elementFromPoint(bounds.left + 5, bounds.top + 5));
  })()`);
  assert.equal(await evaluate(`document.querySelector('main h1').textContent`), 'FreeLLMAPI');
  await capture('admin');
  await evaluate(`document.querySelectorAll('aside[aria-label="Локальная приёмка"] button')[1].click()`);
  await waitFor(gate);
  assert.equal(await evaluate(link), false);
  assert.deepEqual(denied, []);
  assert.ok(requests.some((url) => url.startsWith('http://127.0.0.1:19099/')));
  assert.ok(requests.some((url) => url.startsWith('http://127.0.0.1:18080/')));
  const report = {
    project,
    sandbox: true,
    networkIsolation: 'Linux network namespace: только lo, без внешних маршрутов',
    hostNamespace,
    networkNamespace,
    profile: 'одноразовый, удалён после проверки',
    checks: [
      'без сессии: закрыто',
      'guest: закрыто',
      'player: main/H1 без админки',
      'admin: main/H1 и защищённая ссылка',
      'выход: закрыто',
    ],
    origins: [...new Set(requests.map((url) => new URL(url).origin))],
    denied,
  };
  await fs.writeFile(path.join(output, 'verdict.json'), JSON.stringify(report, null, 2));
  console.log('Браузерная приёмка пройдена:', output);
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM');
    await new Promise((resolve) => child.once('close', resolve));
  }
  await server?.close();
  if (profile) await fs.rm(profile, { recursive: true, force: true });
}
