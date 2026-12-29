import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { createServer } from 'vite';

import { commandTimeout, documentReady } from './startup.mjs';
import { assertLoopbackOnly } from './loopback-only.mjs';

const { hostNamespace, networkNamespace } = await assertLoopbackOnly();
const dailyReportsMode = process.argv[2] === '--daily-reports';
const project = 'demo-tfc-screenshots';
const chrome = process.env.CHROME_PATH;
assert.ok(chrome && path.isAbsolute(chrome), 'CHROME_PATH должен указывать на Chromium с sandbox');
let server;
let profile;
let child;
let pack;
let packOrigin;
try {
  await import('./seed.mjs');
  if (dailyReportsMode) {
    const { startRealPack, PACK_ORIGIN } = await import('./daily-reports-pack.mjs');
    pack = await startRealPack();
    packOrigin = PACK_ORIGIN;
  }
  server = await createServer({
    mode: 'acceptance',
    plugins: pack
      ? [
          {
            name: 'loopback-real-pack-acceptance',
            configResolved(config) {
              assert.equal(config.mode, 'acceptance');
              const entry = 'Content-Security-Policy';
              const policy = config.server.headers[entry];
              assert.match(policy, /connect-src [^;]+;/);
              config.server.headers[entry] = policy.replace(/(connect-src [^;]+);/, `$1 ${packOrigin};`);
            },
          },
        ]
      : [],
  });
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
  const page = documentReady();
  let events = () => {};
  let buffer = '',
    seq = 0;
  const pending = new Map();
  child.stdio[4].on('data', (t) => {
    buffer += t;
    for (let i; (i = buffer.indexOf('\0')) >= 0;) {
      const msg = JSON.parse(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
      page.observe(msg);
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
  async function cdp(method, params, sessionId) {
    const id = ++seq;
    const promise = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    const timer = setTimeout(() => {
      pending.get(id)?.reject(new Error(method + ' timeout: ' + browserError));
    }, commandTimeout(method)).unref();
    try {
      child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
      return await promise;
    } finally {
      clearTimeout(timer);
      pending.delete(id);
    }
  }
  const denied = [];
  const requests = [];
  const allowed = new Set(['http://127.0.0.1:5176', 'http://127.0.0.1:19099', 'http://127.0.0.1:18080']);
  if (pack) allowed.add(packOrigin);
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
  const portalResponses = [];
  if (pack) {
    // Pack traffic stays entirely on the normal Chromium HTTP path. OS netns prevents egress.
    // CDP observes request/response metadata without intercepting either.
    events = (message) => {
      if (message.method === 'Network.requestWillBeSent') {
        const { url } = message.params.request;
        if (/^https?:/i.test(url)) {
          requests.push(url);
          if (!allowed.has(new URL(url).origin)) denied.push(url);
        }
      }
      if (message.method === 'Network.responseReceived' && message.params.type === 'Fetch') {
        const { url, status } = message.params.response;
        if (url.startsWith(packOrigin + '/dev/daily-reports')) portalResponses.push({ url, status });
      }
    };
  } else {
    events = intercept;
    await call('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  }
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });
  await call('Network.enable');
  await call('Network.setCookie', { name: 'tfc_nick', value: 'ClaudeTest', url: 'http://127.0.0.1:5176' });
  const site = 'http://127.0.0.1:5176';
  const listPath = '/dev?section=daily-reports';
  await page.navigate(call, site + (pack ? listPath : '/dev?section=queue'));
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
    throw new Error(
      'Состояние не наступило: ' +
        expression +
        '\n' +
        (await evaluate('document.body?.innerText ?? "Нет тела документа"')),
    );
  }
  const gate = `document.body.innerText.includes('Разработка — только для игроков')`;
  const link = `!!document.querySelector('a[href="https://forge-spirits.duckdns.org:28789/"][target="_blank"][rel~="noopener"][rel~="noreferrer"]')`;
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
  let portal;
  if (!pack) {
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
    await waitFor(link);
    assert.equal(await evaluate(`document.querySelector('main').dataset.section`), 'tasks');
    assert.equal(
      await evaluate(`[...document.querySelectorAll('main [role="tab"]')].some(tab => tab.textContent === 'Воркер')`),
      false,
    );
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
    assert.equal(await evaluate(`document.querySelector('main h1').textContent`), 'Разработка');
    await capture('admin');
    await evaluate(`document.querySelectorAll('aside[aria-label="Локальная приёмка"] button')[1].click()`);
    await waitFor(gate);
    assert.equal(await evaluate(link), false);
  } else {
    const detailPath = '/dev/daily-reports/' + pack.receipt;
    const dailyStatus = (suffix = '') =>
      evaluate(`(async () => {
      const { auth } = await import('/src/shared/api/firebase.ts');
      const header = 'Bearer ' + await auth.currentUser.getIdToken();
      const res = await fetch(${JSON.stringify(packOrigin + '/dev/daily-reports' + suffix)}, {
        headers: { authorization: header, 'content-type': 'application/json' }
      });
      return { status: res.status, data: await res.json() };
    })()`);
    await waitFor(gate);
    assert.equal(
      await evaluate(`import('/src/shared/api/firebase.ts').then(({auth}) => auth.currentUser === null)`),
      true,
    );
    await login('guest');
    await waitFor(gate);
    const guestStatuses = [(await dailyStatus()).status, (await dailyStatus('/' + pack.receipt)).status];
    assert.deepEqual(guestStatuses, [403, 403]);
    await capture('daily-guest');
    await login('admin');
    const exactRow = `[...document.querySelectorAll('main ul li')].filter(row => row.textContent.includes(${JSON.stringify(pack.date)}))`;
    await waitFor(`${exactRow}.length === 1`);
    assert.ok(portalResponses.some(({ url, status }) => url === packOrigin + '/dev/daily-reports' && status === 200));
    const exact = await dailyStatus();
    assert.equal(exact.status, 200);
    assert.deepEqual(
      exact.data.reports.map(({ id }) => id),
      [pack.receipt],
    );
    assert.match(await evaluate(`${exactRow}[0].textContent`), new RegExp('#' + pack.devId));
    await capture('daily-list');
    await evaluate(`${exactRow}[0].click()`);
    await waitFor(`location.pathname === ${JSON.stringify(detailPath)}`);
    const heading = 'Ежедневная сводка · ' + pack.date;
    await waitFor(`[...document.querySelectorAll('h1')].some(h => h.textContent === ${JSON.stringify(heading)})`);
    assert.ok(portalResponses.some(({ url, status }) => url === packOrigin + detailPath && status === 200));
    const detail = await dailyStatus('/' + pack.receipt);
    assert.equal(detail.status, 200);
    assert.equal(detail.data.report.id, pack.receipt);
    assert.equal(detail.data.report.attempts.length, 1);
    assert.equal(detail.data.report.attempts[0].taskId, pack.devId);
    await capture('daily-detail');
    assert.ok(requests.includes(packOrigin + '/dev/daily-reports'));
    assert.ok(requests.includes(packOrigin + '/dev/daily-reports/' + pack.receipt));
    portal = {
      ...pack.evidence,
      guestStatuses,
      ordinaryBrowserReportCount: 1,
      ordinaryBrowserReceipt: pack.receipt,
      detailAttemptCount: 1,
      browserHTTPPassivelyObserved: true,
      productionFirebaseVerificationCovered: false,
    };
  }
  assert.deepEqual(denied, []);
  assert.ok(requests.some((url) => url.startsWith('http://127.0.0.1:19099/')));
  assert.ok(!requests.some((url) => /^\/dev\/(worker|sessions|queue)(\/|$)/.test(new URL(url).pathname)));
  const report = {
    project,
    sandbox: true,
    networkIsolation: 'Linux network namespace: только lo, без внешних маршрутов',
    hostNamespace,
    networkNamespace,
    profile: 'одноразовый, удалён после проверки',
    checks: pack
      ? [
          'без сессии: закрыто',
          'guest: UI закрыт, Pack отклонил список и детали',
          'admin: список и детали одной сводки, одна попытка',
          'publisher: только POST, повтор сохранил тот же ID',
        ]
      : [
          'без сессии: закрыто',
          'guest: закрыто',
          'player: задачи и внешняя ссылка Forge Spirits',
          'admin: раздел разработки и Forge Spirits',
          'выход: закрыто',
        ],
    origins: [...new Set(requests.map((url) => new URL(url).origin))],
    denied,
    ...(portal && { portal }),
  };
  await fs.writeFile(path.join(output, 'verdict.json'), JSON.stringify(report, null, 2));
  console.log('Браузерная приёмка пройдена:', output);
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM');
    await new Promise((resolve) => child.once('close', resolve));
  }
  await server?.close();
  await pack?.close();
  if (profile) await fs.rm(profile, { recursive: true, force: true });
}
