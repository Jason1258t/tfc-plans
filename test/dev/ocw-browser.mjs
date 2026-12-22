// Проверяем настоящую карточку и транспорт на изолированном сервере без Firebase.
import { build } from 'esbuild';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { once } from 'node:events';
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const metrics = [],
  unexpected = [];
let worker = {
  statisticsProtocol: 'statistics-v1',
  workerEpoch: 1,
  stateVersion: 1,
  paused: false,
  manualPaused: false,
  publishedAt: Date.now(),
};
const streams = new Set(),
  receipts = new Map();
let posts = 0,
  reads = 0,
  mode = '',
  bundle,
  css;
function emit(value = worker) {
  for (const res of streams) res.write('event: snapshot\ndata: ' + JSON.stringify({ worker: value }) + '\n\n');
}
const server = createServer(async (req, res) => {
  const path = req.url;
  if (path === '/') {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    return res.end('<style>' + css + '</style><div id="root"></div><script src="/app.js"></script>');
  }
  if (path === '/app.js') {
    res.setHeader('content-type', 'application/javascript');
    return res.end(bundle);
  }
  if (path === '/dev/worker/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.flushHeaders();
    streams.add(res);
    res.on('close', () => streams.delete(res));
    emit();
    return;
  }
  const json = (value) => res.end(JSON.stringify(value));
  if (path.startsWith('/dev/worker/statistics?workerEpoch=')) {
    if (req.headers.authorization !== 'Bearer local' || req.method !== 'GET')
      unexpected.push('Нет авторизации статистики');
    const workerEpoch = Number(path.split('=')[1]);
    if (workerEpoch === 4 || workerEpoch === 5) {
      res.writeHead(workerEpoch === 4 ? 204 : 409);
      return res.end();
    }
    metrics.push({
      workerEpoch,
      res,
      send: () =>
        json({
          workerEpoch,
          cursor: { streamId: crypto.randomUUID(), seq: 1, eventId: crypto.randomUUID() },
          occurredAt: 1700000000000,
          stats: [{ model: 'epoch-' + workerEpoch }],
          qualityCases: [],
        }),
    });
    return;
  }
  if (path === '/dev/worker') return json({ worker });
  if (path.startsWith('/dev/worker/commands/')) {
    reads++;
    return json(receipts.get(path.split('/').pop()));
  }
  if (req.method !== 'POST' || !['/dev/worker/pause', '/dev/worker/resume'].includes(path)) {
    if (path !== '/favicon.ico') unexpected.push(path);
    res.writeHead(404);
    return res.end();
  }
  posts++;
  let data = '';
  for await (const chunk of req) data += chunk;
  const { commandId, expectedWorkerEpoch, expectedStateVersion } = JSON.parse(data);
  if (receipts.has(commandId)) return json(receipts.get(commandId));
  if (expectedWorkerEpoch !== worker.workerEpoch || expectedStateVersion !== worker.stateVersion) {
    res.writeHead(409);
    return json({ error: expectedWorkerEpoch !== worker.workerEpoch ? 'stale_epoch' : 'stale_version' });
  }
  const paused = path.endsWith('/pause');
  worker = { ...worker, paused, manualPaused: paused, stateVersion: worker.stateVersion + 1, publishedAt: Date.now() };
  const receipt = {
    commandId,
    state: 'applied',
    stateVersion: worker.stateVersion,
    result: { executorId: '', paused, manualPaused: paused, workerEpoch: worker.workerEpoch },
  };
  receipts.set(commandId, receipt);
  if (mode === 'disconnect') {
    res.destroy();
    return;
  }
  if (mode === 'lost') {
    res.writeHead(200, { 'Content-Length': 1000 });
    res.write('{');
    setTimeout(() => res.destroy(), 20);
    return;
  }
  if (mode === 'restart') {
    worker = { ...worker, workerEpoch: worker.workerEpoch + 1, paused: false, manualPaused: false };
    emit();
    await new Promise((r) => setTimeout(r, 200));
  }
  json(receipt);
  emit();
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, headless: true });
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const mocks = {
    '@/shared/api': `export {subscribeEvents} from './src/shared/api/eventStream'; export const PACK_SERVER_URL='/forbidden',appCheck=null,authReady=Promise.resolve(),auth={currentUser:{getIdToken:async()=>'local',getIdTokenResult:async()=>({claims:{role:'admin'}})}}`,
    'firebase/app-check': 'export const getToken=()=>{}',
    '@/shared/lib': "export const timeAgo=()=>'',cx=(...s)=>s.filter(Boolean).join(' ')",
    '@/shared/ui':
      "export {Button} from './src/shared/ui/Button/Button'; export const ErrorBox='aside',Modal=()=>null,WorkerErrorDetail=()=>null",
    '@/shared/ui/DotMatrix': 'export const DotMatrix=()=>null',
    './QueueSync': 'export const QueueSync=()=>null',
    './WorkerSettings': 'export const WorkerSettings=()=>null',
  };
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: 'tsx',
      contents: `
import {createRoot} from 'react-dom/client';
import {WorkerStatus} from './src/pages/dev/ui/WorkerActivity/WorkerStatus';
import {useWorkerSnapshot} from './src/pages/dev/model/useWorkerSnapshot';
function App(){const {snapshot:s}=useWorkerSnapshot();return s?<main data-stat={s.stats?.[0]?.model??'empty'} data-published={s.publishedAt} data-id={s.workerEpoch+'-'+s.stateVersion}><WorkerStatus snapshot={s} queue={null}/></main>:null}
createRoot(document.querySelector('#root')).render(<App/>);`,
    },
    bundle: true,
    write: false,
    outfile: 'app.js',
    jsx: 'automatic',
    alias: { '@': process.cwd() + '/src' },
    define: { 'import.meta.env.VITE_OCW_API_URL': JSON.stringify(origin), 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'local',
        setup(b) {
          b.onResolve({ filter: /.*/ }, ({ path }) =>
            Object.hasOwn(mocks, path) ? { path, namespace: 'mock' } : undefined,
          );
          b.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({
            contents: mocks[path],
            resolveDir: process.cwd(),
          }));
        },
      },
    ],
  });
  css = result.outputFiles.find((f) => f.path.endsWith('.css')).text;
  bundle = result.outputFiles.find((f) => f.path.endsWith('.js')).contents;
  const context = await browser.newContext();
  context.setDefaultTimeout(4000);
  await context.route('**/*', (r) => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort()));
  const pages = await Promise.all([context.newPage(), context.newPage()]);
  const button = (p) => p.locator('button[aria-pressed]');
  const sync = async () =>
    Promise.all(
      pages.map((p) =>
        p
          .locator(
            'main[data-id="' +
              worker.workerEpoch +
              '-' +
              worker.stateVersion +
              '"] button[aria-pressed="' +
              worker.paused +
              '"]:enabled',
          )
          .waitFor(),
      ),
    );
  for (const p of pages) {
    p.on('pageerror', console.error);
    await p.goto(origin, { waitUntil: 'domcontentloaded' });
  }
  await sync();
  assert.equal(streams.size, 2);
  async function command(p) {
    await p.bringToFront();
    await p.evaluate(() => {
      const button = document.querySelector('button[aria-pressed]');
      const expected = button.ariaPressed === 'true' ? 'Возобновление подтверждено.' : 'Пауза подтверждена.';
      button.addEventListener(
        'click',
        () => {
          const start = performance.now();
          window.elapsed = null;
          function frame() {
            const status = [...document.querySelectorAll('[role=status]')].find((e) => e.innerText === expected);
            if (status?.innerText === expected && status.getClientRects().length)
              window.elapsed = performance.now() - start;
            else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        },
        { once: true, capture: true },
      );
    });
    await button(p).click();
    return (await p.waitForFunction(() => window.elapsed)).jsonValue();
  }
  const samples = [];
  for (let i = 0; i < 30; i++) {
    samples.push(await command(pages[i % 2]));
    await sync();
    assert.equal(await pages[1 - (i % 2)].getByText(/подтвержден[ао]\./).count(), 0);
  }
  assert.equal(posts, 30);
  assert.deepEqual(
    metrics.map((m) => m.workerEpoch),
    [1, 1],
  );
  assert.ok(metrics.every((m) => !m.res.destroyed));
  for (const m of metrics) m.send();
  const checkStat = async (model) =>
    Promise.all(
      pages.map((p) =>
        p.locator('main[data-stat="' + model + '"][data-published="' + worker.publishedAt + '"]').waitFor(),
      ),
    );
  await checkStat('epoch-1');
  console.log('30 команд при двух зависших запросах метрик, свежесть управления сохранена');
  const sorted = [...samples].sort((a, b) => a - b);
  console.log(browser.version(), { samples, p50: sorted[14], p95: sorted[28] });
  mode = 'lost';
  console.log('Потеря ответа, мс', await command(pages[0]));
  assert.equal(posts, 31);
  assert.equal(reads, 1);
  emit();
  await sync();
  const old = worker;
  worker = { ...worker, workerEpoch: 2, paused: false, manualPaused: false };
  await button(pages[1]).click();
  await pages[1].locator('aside').waitFor();
  assert.equal(receipts.size, 31);
  emit();
  await sync();
  await checkStat('empty');
  emit({ ...old, stateVersion: 999, publishedAt: Date.now() + 10000 });
  await pages[0].waitForTimeout(100);
  await sync();
  mode = 'restart';
  await button(pages[0]).click();
  await pages[0].getByText(/Воркер уже изменил состояние/).waitFor();
  await sync();
  assert.equal(worker.workerEpoch, 3);
  assert.equal(await pages[0].getByText(/подтвержден[ао]\./).count(), 0);
  mode = 'disconnect';
  const before = receipts.size;
  console.log('Обрыв до заголовков, мс', await command(pages[1]));
  assert.equal(receipts.size, before + 1);
  emit();
  await sync();
  await checkStat('empty');
  assert.deepEqual(
    metrics.map((m) => m.workerEpoch),
    [1, 1, 2, 2, 3, 3],
  );
  for (const m of metrics.slice(2)) m.send();
  await checkStat('epoch-3');
  for (const workerEpoch of [4, 5]) {
    worker = { ...worker, workerEpoch };
    const responses = pages.map((p) =>
      p.waitForResponse((r) => r.url().endsWith('statistics?workerEpoch=' + workerEpoch)),
    );
    emit();
    await Promise.all(responses);
    await sync();
    await checkStat('empty');
    if (workerEpoch === 5) await Promise.all(pages.map((p) => p.getByText(/Не удалось обновить/).waitFor()));
  }
  worker = { ...worker, workerEpoch: 6, statisticsProtocol: undefined, stats: [{ model: 'inline' }] };
  emit();
  await sync();
  await checkStat('inline');
  assert.equal(metrics.length, 6);
  assert.deepEqual(unexpected, []);
  console.log('Две вкладки, устаревшая команда, SSE и квитанция после рестарта: OK');
} finally {
  await browser.close();
  server.close();
  server.closeAllConnections();
}
