import http from 'node:http';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
const [bundle, chrome, pngDir] = process.argv.slice(2);
if (process.argv.length !== 5 || ![bundle, chrome, pngDir].every(path.isAbsolute))
  throw new Error('Ожидаются абсолютные пути: сборка, Chrome, новый каталог PNG.');
await fs.mkdir(pngDir, { mode: 0o700 });
const manifest = JSON.parse(await fs.readFile(path.join(bundle, 'fixture-manifest.json'), 'utf8'));
const fixedRoutes = [
  { id: 'freellmapi-mobile', path: '/dev/freellmapi', page: 'dev/freellmapi/index.html', width: 390, height: 844 },
  {
    id: 'freellmapi-mobile-loading',
    path: '/dev/freellmapi/loading',
    page: 'dev/freellmapi/loading/index.html',
    width: 390,
    height: 844,
  },
  { id: 'worker-dashboard', path: '/dev', page: 'dev/index.html', width: 1440, height: 900 },
];
assert.equal(manifest.schema, 1);
assert.deepEqual(manifest.routes, fixedRoutes);
const files = new Map();
for (const f of manifest.files) {
  assert.match(f.path, /^(?:assets\/[A-Za-z0-9._-]+|dev\/(?:freellmapi\/(?:loading\/)?)?index\.html)$/);
  assert.ok(!files.has(f.path));
  const filename = path.join(bundle, f.path);
  assert.equal(await fs.realpath(filename), path.join(await fs.realpath(bundle), f.path));
  assert.ok((await fs.lstat(filename)).isFile());
  const bytes = await fs.readFile(filename);
  assert.equal(bytes.length, f.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), f.sha256);
  files.set(f.path, bytes);
}
const fileMap = new Map([...files.keys()].filter((f) => f.startsWith('assets/')).map((f) => ['/' + f, f]));
const targets = new Map(fixedRoutes.map((r) => [r.path, r.page]));
for (const page of targets.values()) assert.ok(files.has(page));
const served = [];
const server = http.createServer((req, res) => {
  const route = req.method === 'GET' && (targets.get(req.url) ?? fileMap.get(req.url));
  served.push(req.url);
  if (!route) {
    res.writeHead(404);
    res.end('Not allowed');
    return;
  }
  const headers = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
  res.writeHead(200, { 'content-type': headers[path.extname(route)] || 'application/octet-stream' });
  res.end(files.get(route));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'tfc-971-profile-'));
const child = spawn(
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
child.stderr.resume();
child.stdio[4].setEncoding('utf8');
let buffer = '',
  seq = 0;
const pending = new Map();
child.stdio[4].on('data', (t) => {
  buffer += t;
  for (let i; (i = buffer.indexOf('\0')) >= 0;) {
    const msg = JSON.parse(buffer.slice(0, i));
    buffer = buffer.slice(i + 1);
    const cb = pending.get(msg.id);
    if (cb) {
      pending.delete(msg.id);
      msg.error ? cb.reject(msg.error) : cb.resolve(msg.result);
    }
  }
});
function cdp(method, params, sessionId) {
  const id = ++seq;
  const promise = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(method + ' timeout')), 12_000).unref()),
  ]);
}
try {
  assert.ok((await cdp('Browser.getVersion')).product.includes('Chrome'));
  for (const r of manifest.routes) {
    const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
    const call = (m, p) => cdp(m, p, sessionId);
    await call('Emulation.setDeviceMetricsOverride', {
      width: r.width,
      height: r.height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await call('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + r.path });
    const loading = r.id === 'freellmapi-mobile-loading';
    const expected = loading
      ? 'Загружаю состояние шлюзов'
      : r.id === 'freellmapi-mobile'
        ? 'Состояние и квота'
        : 'Состояние и управление';
    let v;
    for (let i = 0; i < 60; i++) {
      v =
        (await call('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true })).result.value ??
        '';
      if (v.includes(expected)) break;
      await new Promise((r) => setTimeout(r, 80));
    }
    assert.ok(v.includes('синтетические данные'), v);
    assert.ok(v.includes(expected), v);
    assert.ok(!v.includes('Панель администратора'));
    assert.equal(v.includes('Загружаю состояние шлюзов'), loading);
    if (loading) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      const { result } = await call('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true });
      assert.ok(result.value.includes(expected) && !result.value.includes('Состояние и квота'));
    }
    const layout = (
      await call('Runtime.evaluate', {
        expression: '[innerWidth,innerHeight,document.documentElement.scrollWidth]',
        returnByValue: true,
      })
    ).result.value;
    assert.deepEqual(layout, [r.width, r.height, r.width]);
    const png = Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64');
    assert.equal(png.readUInt32BE(16), r.width);
    assert.equal(png.readUInt32BE(20), r.height);
    assert.ok(png.length > 10000);
    await fs.writeFile(path.join(pngDir, r.id + '.png'), png);
    console.log(r.id, r.width, r.height, png.length, 'PNG + real markup + no overflow');
    await cdp('Target.closeTarget', { targetId });
  }
  assert.ok(
    served.every((p) => targets.has(p) || fileMap.has(p) || p === '/favicon.ico'),
    served,
  );
  console.log('requests', served.length, 'only trusted local routes/assets');
} finally {
  child.kill('SIGTERM');
  await new Promise((r) => child.once('close', r));
  server.close();
  await fs.rm(profile, { recursive: true, force: true });
}
