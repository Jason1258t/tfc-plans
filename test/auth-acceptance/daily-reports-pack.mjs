import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import https from 'node:https';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { getCACertificates, setDefaultCACertificates } from 'node:tls';
import { setTimeout as sleep } from 'node:timers/promises';
import { assertLoopbackOnly } from './loopback-only.mjs';

export const PACK_ORIGIN = 'http://127.0.0.1:19999';
const PACK_SHA = '7bd02c4547e2a7803ba6ad70fdd88da5fe447816';
const WORKER_SHA = '0c6e87d4326502fda6f899adbb90c445746e2384';
const AUTH = 'x-tfc-daily-report-authorization';
const REPORT_ROUTE = '/dev/daily-reports';
const DATE = '2026-03-29';
const DEV_ID = 1046;

function readSource(variable, expected) {
  const root = process.env[variable];
  assert.ok(path.isAbsolute(root ?? ''));
  assert.equal(execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), expected);
  assert.equal(execFileSync('git', ['-C', root, 'status', '--porcelain'], { encoding: 'utf8' }), '');
  return root;
}

export async function startRealPack() {
  await assertLoopbackOnly();
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:19099');
  const pack = readSource('TFC_TEST_PACK_SOURCE', PACK_SHA);
  const worker = readSource('TFC_TEST_OCW_SOURCE', WORKER_SHA);
  const loadWorker = (name) => import(pathToFileURL(path.join(worker, name)).href);
  const [input, publisher, service] = await Promise.all([
    loadWorker('daily-report-input.mjs'),
    loadWorker('daily-report-publisher.mjs'),
    loadWorker('daily-report-service.mjs'),
  ]);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'daily-portal-real-pack-'));
  let child;
  let childDone;
  let relay;
  let restoreCA;
  const close = async () => {
    if (relay) {
      relay.closeAllConnections();
      await new Promise((resolve) => relay.close(resolve));
    }
    restoreCA?.();
    if (child) {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      await childDone;
    }
    await fs.rm(dir, { force: true, recursive: true });
  };
  try {
    const data = path.join(dir, 'pack');
    await fs.mkdir(data, { mode: 0o700 });
    const credPath = path.join(dir, 'publisher-key');
    const childEnv = {
      PATH: process.env.PATH,
      HOME: dir,
      DATA_DIR: data,
      REPO_DIR: dir,
      REPO_MANAGED: '0',
      AUTO_BUILD: 'off',
    };
    execFileSync(
      process.execPath,
      [
        path.join(pack, 'pack-server/cli.mjs'),
        'daily-report-key',
        'add',
        'Synthetic portal publisher',
        '--out',
        credPath,
        '--ttl-days',
        '1',
      ],
      { env: childEnv, stdio: 'ignore' },
    );
    const credential = (await fs.readFile(credPath, 'utf8')).trim();
    assert.match(credential, /^tfc_daily_[a-f0-9]{12}_[A-Za-z0-9_-]{43}$/);
    await fs.rm(credPath);
    child = spawn(
      process.execPath,
      [
        '--import',
        fileURLToPath(new URL('./pack-auth-preload.mjs', import.meta.url)),
        path.join(pack, 'pack-server/server.mjs'),
      ],
      {
        env: {
          ...childEnv,
          PORT: '19999',
          HOST: '127.0.0.1',
          FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:19099',
          FIREBASE_PROJECT_ID: 'demo-tfc-screenshots',
          TFC_TEST_PACK_SOURCE: pack,
          TFC_ACCEPTANCE_HOST_NETNS: process.env.TFC_ACCEPTANCE_HOST_NETNS,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let log = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data', (text) => {
        log = (log + text).slice(-4096);
      });
    }
    childDone = new Promise((resolve) => child.once('close', resolve));
    for (let n = 0; ; n++) {
      if (child.exitCode !== null || child.signalCode !== null || n === 100)
        throw new Error('Actual Pack did not start: ' + log);
      if (
        await fetch(PACK_ORIGIN + '/health', { signal: AbortSignal.timeout(200) }).then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
      await sleep(50);
    }
    // Real TLS to a loopback-only reverse proxy. No HTTP responses or authorization are synthesized.
    const keyPath = path.join(dir, 'tls.key');
    const certPath = path.join(dir, 'tls.crt');
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=127.0.0.1',
        '-addext',
        'subjectAltName=IP:127.0.0.1',
        '-keyout',
        keyPath,
        '-out',
        certPath,
      ],
      { stdio: 'pipe' },
    );
    const key = await fs.readFile(keyPath);
    const cert = await fs.readFile(certPath, 'utf8');
    const savedCA = getCACertificates('default');
    setDefaultCACertificates([...savedCA, cert]);
    restoreCA = () => setDefaultCACertificates(savedCA);
    const deliveryStatuses = [];
    relay = https.createServer({ key, cert }, (req, res) => {
      if (req.method !== 'POST' || req.url !== REPORT_ROUTE) {
        res.writeHead(404).end();
        return;
      }
      const upstream = http.request(
        PACK_ORIGIN + REPORT_ROUTE,
        { method: req.method, headers: req.headers },
        (reply) => {
          deliveryStatuses.push(reply.statusCode);
          res.writeHead(reply.statusCode, reply.headers);
          reply.pipe(res);
        },
      );
      upstream.on('error', () => res.destroy());
      req.pipe(upstream);
    });
    await new Promise((resolve, reject) => {
      relay.once('error', reject);
      relay.listen(0, '127.0.0.1', resolve);
    });
    const file = path.join(dir, 'typed-input.json');
    const db = new DatabaseSync(':memory:');
    const now = Date.parse('2026-03-30T12:00Z');
    try {
      db.exec(`CREATE TABLE tasks(id text,dev_id integer,data text);
        CREATE TABLE attempt_results(task_id text,number integer,outcome text,reason text,result text);
        CREATE TABLE attempt_release(task_id text,number integer,receipt text);`);
      db.prepare('INSERT INTO tasks VALUES (?,?,?)').run(
        'synthetic-portal-source',
        DEV_ID,
        JSON.stringify({
          attempts: [{ number: 1, finishedAt: Date.parse('2026-03-29T21:59Z'), outcome: 'completed' }],
        }),
      );
      input.exportDailyInput(db, { file, timeZone: 'Europe/Berlin', now, version: '0.13.2' });
    } finally {
      db.close();
    }
    const send = service.createDailyReportTransport({
      origin: 'https://127.0.0.1:' + relay.address().port,
      credential,
    });
    let receipt;
    for (const index of [1, 2]) {
      const report = new publisher.DailyReportPublisher({
        enabled: true,
        dbPath: path.join(dir, 'outbox-' + index + '.sqlite'),
        timeZone: 'Europe/Berlin',
        now: () => now,
        send,
        readMetadata: (request) => input.readDailyInput(file, request, process.getuid()),
      });
      try {
        const result = await report.tick();
        assert.equal(result.state, 'delivered');
        if (index === 1) receipt = result.receipt;
        else assert.equal(result.receipt, receipt);
      } finally {
        report.close();
      }
    }
    assert.match(receipt, /^[A-Za-z0-9]{20}$/);
    assert.deepEqual(deliveryStatuses, [201, 200]);
    const denial = [];
    for (const suffix of ['', '/' + receipt]) {
      const response = await fetch(PACK_ORIGIN + REPORT_ROUTE + suffix, {
        headers: { [AUTH]: 'Bearer ' + credential },
        signal: AbortSignal.timeout(3000),
      });
      assert.equal(response.status, 403);
      await response.body?.cancel();
      denial.push(response.status);
    }
    return {
      close,
      receipt,
      date: DATE,
      devId: DEV_ID,
      evidence: { packSha: PACK_SHA, workerSha: WORKER_SHA, deliveryStatuses, publisherReadStatuses: denial },
    };
  } catch (error) {
    await close();
    throw error;
  }
}
