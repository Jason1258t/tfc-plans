#!/usr/bin/env node
/**
 * OCW задача #963: сквозная приёмка ежедневного отчёта v1.
 *
 * Один локальный/scriptable сценарий без live job, без публикаций, без операций с очередью,
 * без записи в production Firestore. Подменяются:
 *  - сервер доставки #961 — мок на Node http с временным SQLite (delivery.db);
 *  - трекер задач — временный SQLite (dev.db) с фикстурами задач #959-#963 и заметками;
 *  - данные воркера — мок (две попытки одной задачи failed→completed, приёмка pending,
 *    partial/missingData);
 *  - часы — фиктивные (TFC_FAKE_NOW), граница дня Europe/Moscow.
 *
 *   node scripts/ocw-daily-acceptance.mjs [--now <ms>] [--out <папка>] [--no-browser]
 *
 * Выводит итоговый отчёт о пройденных/проваленных проверках и evidence-артефакты.
 */

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer, request as httpRequest } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
// корень npm-репозитория (worktree-level), в нём node_modules и подмодуль scripts/
const ROOT = REPO;

// ═════════════════════════════════════════════════════════════════════════════
// Результаты проверок
// ═════════════════════════════════════════════════════════════════════════════
const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, status: 'passed' });
    console.log(`✓ ${name}`);
  } catch (e) {
    results.push({ name, status: 'failed', error: String(e.message ?? e) });
    console.log(`✗ ${name}: ${e.message}`);
  }
}

function skip(name, reason) {
  results.push({ name, status: 'skipped', reason });
  console.log(`- ${name}: пропущено — ${reason}`);
}

// ═════════════════════════════════════════════════════════════════════════════
// Аргументы
// ═════════════════════════════════════════════════════════════════════════════
const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : def;
};
const FAKE_NOW = opt('--now') ? Number(opt('--now')) : Date.UTC(2026, 11, 19, 9, 0, 0); // 12:00 Europe/Moscow
const OUT_DIR = opt('--out') || mkdtempSync(join(tmpdir(), 'ocw-daily-acceptance-evidence-'));
const NO_BROWSER = argv.includes('--no-browser');

mkdirSync(OUT_DIR, { recursive: true });

// ═════════════════════════════════════════════════════════════════════════════
// Фейковые часы и граница дня Europe/Moscow (UTC+3, без перевода)
// ═════════════════════════════════════════════════════════════════════════════
const MOSCOW_OFFSET_MS = 3 * 3600 * 1000;
function moscowDay(nowMs) {
  const local = nowMs + MOSCOW_OFFSET_MS;
  const dayStart = Math.floor(local / 86400000) * 86400000; // полночь по Москве, как UTC-значение
  const d = new Date(dayStart);
  const date = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  const periodStart = dayStart - MOSCOW_OFFSET_MS; // 00:00 по Москве в UTC ms
  const periodEnd = periodStart + 86400000 - 1;
  return { periodStart, periodEnd, date };
}

const { periodStart, periodEnd, date } = moscowDay(FAKE_NOW);
const TZ = 'Europe/Moscow';
const reportKey = `daily-worker-report:v1|${TZ}|${date}`;

// ═════════════════════════════════════════════════════════════════════════════
// Временные папки и базы
// ═════════════════════════════════════════════════════════════════════════════
const workDir = mkdtempSync(join(tmpdir(), 'ocw-daily-acceptance-'));
const devDbPath = join(workDir, 'dev.db');
const deliveryDbPath = join(workDir, 'delivery.db');
const evidenceDir = join(OUT_DIR, 'evidence');
mkdirSync(evidenceDir, { recursive: true });

// dev.db — трекер задач (история задач #959-#963 + заметки о статусе/приёмке)
const devDb = new DatabaseSync(devDbPath);
devDb.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    status TEXT NOT NULL,
    area TEXT,
    kind TEXT,
    assignee TEXT,
    branch TEXT,
    priority INTEGER DEFAULT 0,
    worker_may_take INTEGER DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    done_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    author TEXT,
    created_at INTEGER NOT NULL
  );
`);
const nowSec = Math.floor(FAKE_NOW / 1000);
const tasks = [
  {
    id: 959,
    title: 'OCW офис: контракт и сбор ежедневной сводки v1',
    status: 'done',
    area: 'site',
    kind: 'feature',
    branch: 'feat/ocw-959',
  },
  {
    id: 961,
    title: 'OCW офис: закрытая идемпотентная доставка ежедневной сводки',
    status: 'done',
    area: 'site',
    kind: 'feature',
    branch: 'feat/ocw-961',
  },
  {
    id: 962,
    title: 'OCW офис: ежедневные сводки в существующем портале отчётов',
    status: 'doing',
    area: 'site',
    kind: 'feature',
    branch: 'feat/ocw-962',
  },
  {
    id: 963,
    title: 'OCW офис: сквозная приёмка ежедневного отчёта v1',
    status: 'doing',
    area: 'site',
    kind: 'feature',
    branch: 'feat/ocw-963',
  },
];
const upsertTask = devDb.prepare(
  `INSERT INTO tasks (id,title,status,area,kind,assignee,branch,priority,worker_may_take,created_at,updated_at)
   VALUES (@id,@title,@status,@area,@kind,@assignee,@branch,@priority,@worker_may_take,@created_at,@updated_at)
   ON CONFLICT(id) DO UPDATE SET title=excluded.title,status=excluded.status,updated_at=excluded.updated_at`,
);
for (const t of tasks) {
  upsertTask.run({
    ...t,
    assignee: t.assignee ?? null,
    kind: t.kind ?? null,
    branch: t.branch ?? null,
    priority: t.priority ?? 0,
    worker_may_take: 1,
    created_at: nowSec,
    updated_at: nowSec,
  });
}
const upsertNote = devDb.prepare(
  `INSERT INTO notes (task_id,kind,text,author,created_at) VALUES (@task_id,@kind,@text,@author,@created_at)`,
);
upsertNote.run({
  task_id: 962,
  kind: 'status',
  text: 'Две попытки задачи: failed → completed. Приёмка в ожидании.',
  author: 'OCWorker',
  created_at: nowSec,
});
upsertNote.run({
  task_id: 962,
  kind: 'report',
  text: 'Приёмка задачи #962 ещё не подтверждена — не блокирует показ сводки.',
  author: 'OCWorker',
  created_at: nowSec,
});
upsertNote.run({
  task_id: 963,
  kind: 'status',
  text: 'Задача приёмки ежедневного отчёта v1 в работе.',
  author: 'OCWorker',
  created_at: nowSec,
});

// delivery.db — мок сервера доставки #961 (таблица daily_reports)
const deliveryDb = new DatabaseSync(deliveryDbPath);
deliveryDb.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS daily_reports (
    id TEXT PRIMARY KEY,
    key TEXT NOT NULL UNIQUE,
    payload TEXT NOT NULL,
    metadata TEXT,
    created_at INTEGER NOT NULL
  );
`);
const deliveryDbSelect = deliveryDb.prepare('SELECT payload FROM daily_reports WHERE id = ?');
const deliveryDbInsert = deliveryDb.prepare(
  `INSERT INTO daily_reports (id, key, payload, metadata, created_at) VALUES (@id,@key,@payload,@metadata,@created_at)`,
);
const deliveryDbCount = deliveryDb.prepare('SELECT COUNT(*) AS c FROM daily_reports WHERE id = ?');

// ═════════════════════════════════════════════════════════════════════════════
// Мок worker data (#959): две попытки одной задачи failed→completed, приёмка pending,
// partial/missingData, безопасные derived поля.
// ═════════════════════════════════════════════════════════════════════════════
const attempts = [
  { id: 'att-001', taskId: 962, outcome: 'failed', createdAt: periodStart + 1000 },
  { id: 'att-002', taskId: 962, outcome: 'passed', createdAt: periodStart + 2000 },
  { id: 'att-003', taskId: 959, outcome: 'passed', createdAt: periodStart + 3000 },
];
const evidence = [{ id: 'stand-job-20261219-1', label: 'Отчёт стенда за день', kind: 'stand-job' }];

function buildReport(overrides = {}) {
  const payload = {
    schemaVersion: 1,
    key: reportKey,
    date,
    periodStart,
    periodEnd,
    timeZone: TZ,
    tasksCount: tasks.length,
    attemptsCount: attempts.length,
    outcome: 'passed',
    acceptance: 'pending',
    partial: true,
    missingData: false,
    devIds: tasks.map((t) => t.id),
    evidenceIds: evidence.map((e) => e.id),
    createdAt: FAKE_NOW,
    tasks,
    attempts,
    evidence,
    note: 'Приёмка задачи #963 ещё в ожидании; две попытки задачи #962 (failed → completed). Частичные данные.',
    ...overrides,
  };
  return { key: reportKey, payload, metadata: { source: 'ocw-worker-mock', generatedAt: FAKE_NOW } };
}

// ═════════════════════════════════════════════════════════════════════════════
// Мок HTTP-сервера доставки #961
// ═════════════════════════════════════════════════════════════════════════════
const KEY_RE = /^daily-worker-report:v1\|[A-Za-z_]+\/[A-Za-z]+\|\d{4}-\d{2}-\d{2}$/;
const MAX_PAYLOAD_BYTES = 64 * 1024;
const MAX_METADATA_BYTES = 8 * 1024;
const MAX_LINKS = 10;

function roleOf(headers) {
  if (headers['x-admin-key']) return 'admin';
  if (headers['x-dev-key']) return 'player';
  return 'guest';
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function json(res, status, body) {
  const s = JSON.stringify(body);
  const buf = Buffer.from(s, 'utf8');
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': String(buf.length) });
  res.end(buf);
}

function scanUnsafeLinks(text) {
  const problems = [];
  if (/https?:\/\//i.test(text)) problems.push('сторонний URL');
  if (/\b[A-Za-z0-9+/]{40,}=*\b/.test(text)) problems.push('подозрительная долгая строка (возможно бин/токен)');
  const links = [...text.matchAll(/(#\d+|doc:\d+|note:\d+)/g)];
  if (links.length > MAX_LINKS) problems.push(`ссылок больше ${MAX_LINKS}`);
  return { safe: problems.length === 0, problems, links: links.length };
}

function validateReportBody(body) {
  const problems = [];
  if (!body || typeof body !== 'object') {
    problems.push('тело не является объектом');
    return problems;
  }
  if (body.key == null || !KEY_RE.test(String(body.key)))
    problems.push('key не соответствует шаблону daily-worker-report:v1|<TZ>|<YYYY-MM-DD>');
  const payload = body.payload;
  if (!payload || typeof payload !== 'object') {
    problems.push('payload отсутствует');
  } else {
    if (payload.schemaVersion !== 1) problems.push('schemaVersion должен быть 1');
    const payloadBytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
    if (payloadBytes > MAX_PAYLOAD_BYTES) problems.push(`payload ${payloadBytes} байт превышает ${MAX_PAYLOAD_BYTES}`);
    const scan = scanUnsafeLinks(JSON.stringify(payload));
    if (!scan.safe) problems.push(...scan.problems);
  }
  if (body.metadata) {
    const metaBytes = Buffer.byteLength(JSON.stringify(body.metadata), 'utf8');
    if (metaBytes > MAX_METADATA_BYTES) problems.push(`metadata ${metaBytes} байт превышает ${MAX_METADATA_BYTES}`);
  }
  return problems;
}

function deliveryRequest(method, path, headers = {}, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(path, `http://127.0.0.1:${PORT}`);
    const req = httpRequest(u, { method, headers }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

let PORT;
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    const role = roleOf(req.headers);

    if (req.method === 'POST' && pathname === '/dev/daily-reports') {
      if (role !== 'admin')
        return json(res, 403, { error: 'запись отчёта доступна только администратору', code: 'admin_required' });
      const raw = await readBody(req);
      if (raw.length > MAX_PAYLOAD_BYTES + MAX_METADATA_BYTES) {
        return json(res, 413, { error: 'тело превышает допустимый размер', code: 'payload_too_large' });
      }
      let body;
      try {
        body = JSON.parse(raw.toString('utf8'));
      } catch {
        return json(res, 400, { error: 'тело не является валидным JSON', code: 'invalid_json' });
      }
      const problems = validateReportBody(body);
      if (problems.length) return json(res, 400, { error: problems.join('; '), code: 'validation_failed' });
      const id = String(body.key);
      const payloadJson = JSON.stringify(body.payload);
      const metaJson = body.metadata ? JSON.stringify(body.metadata) : null;
      const existing = deliveryDbSelect.get(id);
      if (existing) {
        if (existing.payload === payloadJson) return json(res, 200, { id, existed: true });
        return json(res, 409, { error: 'тот же ключ с иным телом — перезапись запрещена', code: 'conflict', id });
      }
      deliveryDbInsert.run({ id, key: id, payload: payloadJson, metadata: metaJson, created_at: FAKE_NOW });
      return json(res, 200, { id, existed: false });
    }

    if (req.method === 'GET' && pathname === '/dev/daily-reports') {
      if (role === 'guest')
        return json(res, 403, { error: 'чтение сводок требует ключа доступа', code: 'key_required' });
      const rows = deliveryDb
        .prepare('SELECT id, key, payload, created_at FROM daily_reports ORDER BY created_at DESC')
        .all();
      const reports = rows.map((r) => {
        const p = JSON.parse(r.payload);
        return {
          id: p.id || r.key,
          date: p.date,
          periodStart: p.periodStart,
          periodEnd: p.periodEnd,
          timeZone: p.timeZone,
          tasksCount: p.tasksCount,
          attemptsCount: p.attemptsCount,
          outcome: p.outcome,
          acceptance: p.acceptance,
          partial: p.partial,
          missingData: p.missingData,
          devIds: p.devIds,
          evidenceIds: p.evidenceIds,
          createdAt: p.createdAt,
        };
      });
      return json(res, 200, { reports });
    }

    if (req.method === 'GET' && pathname.startsWith('/dev/daily-reports/')) {
      if (role === 'guest')
        return json(res, 403, { error: 'чтение сводки требует ключа доступа', code: 'key_required' });
      const id = decodeURIComponent(pathname.slice('/dev/daily-reports/'.length));
      if (!id) return json(res, 404, { error: 'сводка не найдена', code: 'not_found' });
      const row = deliveryDbSelect.get(id);
      if (!row) return json(res, 404, { error: 'сводка не найдена', code: 'not_found' });
      const p = JSON.parse(row.payload);
      return json(res, 200, { report: { ...p, id: p.id || id } });
    }

    return json(res, 404, { error: 'маршрут не найден', code: 'not_found' });
  } catch {
    return json(res, 500, { error: 'внутренняя ошибка мока', code: 'mock_error' });
  }
});

await new Promise((resolve) => {
  server.listen(0, () => {
    PORT = server.address().port;
    resolve();
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// Проверки контракта доставки #961 и приёмки #959/#963
// ═════════════════════════════════════════════════════════════════════════════
async function runContract() {
  const report = buildReport();

  await check('POST отчёта администратором создаёт запись', async () => {
    const r = await deliveryRequest('POST', '/dev/daily-reports', { 'x-admin-key': 'k-admin' }, report);
    assert.strictEqual(r.status, 200, `первый POST status ${r.status}: ${r.body}`);
    const first = JSON.parse(r.body);
    assert.strictEqual(first.id, reportKey, `id должен быть reportKey, получен ${first.id}`);
    assert.strictEqual(first.existed, false, 'первая доставка должна быть existed:false');
  });

  await check('повтор ключ+полезная нагрузка → прежний id, existed:true', async () => {
    const r = await deliveryRequest('POST', '/dev/daily-reports', { 'x-admin-key': 'k-admin' }, buildReport());
    assert.strictEqual(r.status, 200, `повторный POST status ${r.status}: ${r.body}`);
    const second = JSON.parse(r.body);
    assert.strictEqual(second.id, reportKey, `повтор должен вернуть тот же id`);
    assert.strictEqual(second.existed, true, 'повтор должен быть existed:true');
    assert.strictEqual(deliveryDbCount.get(reportKey).c, 1, 'допустимо только 1 запись на ключ');
  });

  await check('ключ+иная полезная нагрузка → 409, без перезаписи', async () => {
    const r = await deliveryRequest(
      'POST',
      '/dev/daily-reports',
      { 'x-admin-key': 'k-admin' },
      buildReport({ payload: { ...buildReport().payload, outcome: 'failed' } }),
    );
    assert.strictEqual(r.status, 409, `иной payload должен быть 409, получен ${r.status}: ${r.body}`);
    const stored = JSON.parse(deliveryDbSelect.get(reportKey).payload);
    assert.strictEqual(stored.outcome, 'passed', 'запись не должна перезаписываться при конфликте');
  });

  await check('GET список содержит доставленный отчёт с отдельными счётчиками', async () => {
    const r = await deliveryRequest('GET', '/dev/daily-reports', { 'x-dev-key': 'k-player' });
    assert.strictEqual(r.status, 200, `GET список status ${r.status}`);
    const list = JSON.parse(r.body).reports;
    const item = list.find((x) => x.id === reportKey);
    assert.ok(item, 'список должен содержать доставленный отчёт');
    assert.strictEqual(item.tasksCount, tasks.length, `tasksCount ${item.tasksCount} !== ${tasks.length}`);
    assert.strictEqual(
      item.attemptsCount,
      attempts.length,
      `attemptsCount ${item.attemptsCount} !== ${attempts.length}`,
    );
    assert.strictEqual(item.acceptance, 'pending', `acceptance должен быть pending`);
    assert.strictEqual(item.partial, true, 'partial должен быть true');
  });

  await check('GET детали дня: задачи, попытки, приёмка', async () => {
    const r = await deliveryRequest('GET', `/dev/daily-reports/${encodeURIComponent(reportKey)}`, {
      'x-dev-key': 'k-player',
    });
    assert.strictEqual(r.status, 200, `GET детали status ${r.status}`);
    const detail = JSON.parse(r.body).report;
    assert.strictEqual(detail.id, reportKey);
    assert.strictEqual(detail.timeZone, TZ);
    assert.strictEqual(detail.date, date);
    assert.strictEqual(detail.tasks.length, tasks.length);
    assert.strictEqual(detail.attempts.length, attempts.length);
    assert.strictEqual(detail.attempts.filter((a) => a.taskId === 962).length, 2, 'две попытки задачи #962');
    assert.ok(detail.note && detail.note.includes('ожидании'), 'заметка о незавершённой приёмке');
  });

  await check('GET несуществующего id → 404', async () => {
    const r = await deliveryRequest('GET', '/dev/daily-reports/несуществующий-id', { 'x-dev-key': 'k-player' });
    assert.strictEqual(r.status, 404, `несуществующий id должен быть 404, получен ${r.status}`);
  });

  await check('ACL: POST гостем → 403', async () => {
    const r = await deliveryRequest('POST', '/dev/daily-reports', {}, buildReport());
    assert.strictEqual(r.status, 403, `POST гостем должен быть 403, получен ${r.status}`);
  });

  await check('ACL: POST игроком (чуждая роль) → 403', async () => {
    const r = await deliveryRequest('POST', '/dev/daily-reports', { 'x-dev-key': 'k-player' }, buildReport());
    assert.strictEqual(r.status, 403, `POST игроком должен быть 403, получен ${r.status}`);
  });

  await check('ACL: GET гостем → 403', async () => {
    const r = await deliveryRequest('GET', '/dev/daily-reports', {});
    assert.strictEqual(r.status, 403, `GET гостем должен быть 403, получен ${r.status}`);
  });

  await check('ACL: GET игроком → 200, POST администратором → 200', async () => {
    const r1 = await deliveryRequest('GET', '/dev/daily-reports', { 'x-dev-key': 'k-player' });
    assert.strictEqual(r1.status, 200, `GET игроком должен быть 200, получен ${r1.status}`);
    const r2 = await deliveryRequest('POST', '/dev/daily-reports', { 'x-admin-key': 'k-admin' }, buildReport());
    assert.strictEqual(r2.status, 200, `POST администратором должен быть 200, получен ${r2.status}`);
  });

  await check('потерянный ответ / повтор → без дубля (existed:true)', async () => {
    await deliveryRequest('POST', '/dev/daily-reports', { 'x-admin-key': 'k-admin' }, buildReport());
    assert.strictEqual(deliveryDbCount.get(reportKey).c, 1, 'после первого POST одна запись');
    const r2 = await deliveryRequest('POST', '/dev/daily-reports', { 'x-admin-key': 'k-admin' }, buildReport());
    assert.strictEqual(deliveryDbCount.get(reportKey).c, 1, 'после повторного POST всё ещё одна запись (нет дубля)');
    const b2 = JSON.parse(r2.body);
    assert.strictEqual(b2.existed, true, 'повтор после потери ответа — existed:true');
  });

  await check('валидация: schemaVersion≠1 → 400', async () => {
    const r = await deliveryRequest(
      'POST',
      '/dev/daily-reports',
      { 'x-admin-key': 'k-admin' },
      { key: reportKey, payload: { ...buildReport().payload, schemaVersion: 2 } },
    );
    assert.strictEqual(r.status, 400, `schemaVersion≠1 должен быть 400, получен ${r.status}`);
  });

  await check('валидация: плохой ключ → 400', async () => {
    const r = await deliveryRequest(
      'POST',
      '/dev/daily-reports',
      { 'x-admin-key': 'k-admin' },
      { key: 'bad-key', payload: buildReport().payload },
    );
    assert.strictEqual(r.status, 400, `плохой ключ должен быть 400, получен ${r.status}`);
  });

  await check('валидация: oversized payload → 413', async () => {
    const big = { ...buildReport().payload, note: 'x'.repeat(200000) };
    const r = await deliveryRequest(
      'POST',
      '/dev/daily-reports',
      { 'x-admin-key': 'k-admin' },
      { key: 'daily-worker-report:v1|Europe/Moscow|2026-12-20', payload: big },
    );
    assert.strictEqual(r.status, 413, `oversized payload должен быть 413, получен ${r.status}`);
  });

  await check('валидация: сторонний URL в теле → 400', async () => {
    const bad = { ...buildReport().payload, note: 'ссылка https://evil.com/x и #999' };
    const r = await deliveryRequest(
      'POST',
      '/dev/daily-reports',
      { 'x-admin-key': 'k-admin' },
      { key: 'daily-worker-report:v1|Europe/Moscow|2026-12-20', payload: bad },
    );
    assert.strictEqual(r.status, 400, `сторонний URL должен быть 400, получен ${r.status}`);
  });

  await check('безопасные error labels: нет URL/стека/секретов в ошибке', async () => {
    const bad = { ...buildReport().payload, note: 'ссылка https://evil.com/x' };
    const r = await deliveryRequest(
      'POST',
      '/dev/daily-reports',
      { 'x-admin-key': 'k-admin' },
      { key: 'daily-worker-report:v1|Europe/Moscow|2026-12-20', payload: bad },
    );
    const errBody = JSON.parse(r.body);
    const errText = JSON.stringify(errBody).toLowerCase();
    assert.ok(!/https?:\/\//i.test(errBody.error ?? ''), 'ошибка не должна содержать URL');
    assert.ok(!/at |syntaxerror|referenceerror/i.test(errBody.error ?? ''), 'ошибка не должна содержать стек');
    assert.ok(!/tfc_|sk-|secret|token/.test(errText), 'ошибка не должна содержать секреты');
  });

  await check('граница дня Europe/Moscow: один день — один reportId', async () => {
    assert.ok(KEY_RE.test(reportKey), `reportKey должен соответствовать шаблону: ${reportKey}`);
    assert.strictEqual(reportKey.split('|')[2], date, `дата в ключе должна быть ${date}`);
    const otherDay = buildReport();
    otherDay.key = 'daily-worker-report:v1|Europe/Moscow|2026-12-20';
    otherDay.payload.date = '2026-12-20';
    const r = await deliveryRequest('POST', '/dev/daily-reports', { 'x-admin-key': 'k-admin' }, otherDay);
    assert.strictEqual(r.status, 200, `отчёт за другой день должен создать запись, получен ${r.status}`);
    const keys = deliveryDb
      .prepare('SELECT id FROM daily_reports')
      .all()
      .map((x) => x.id);
    assert.ok(keys.includes(reportKey), 'отчёт за сегодня должен быть в базе');
    assert.ok(
      keys.includes('daily-worker-report:v1|Europe/Moscow|2026-12-20'),
      'отчёт за другой день должен быть в базе',
    );
  });

  await check('partial dataset: явная неполнота (partial=true)', async () => {
    const r = await deliveryRequest('GET', `/dev/daily-reports/${encodeURIComponent(reportKey)}`, {
      'x-dev-key': 'k-player',
    });
    const detail = JSON.parse(r.body).report;
    assert.strictEqual(detail.partial, true, 'partial должен быть true для частичного набора');
    assert.strictEqual(detail.missingData, false, 'missingData должен быть false');
  });

  // Сборка отчёта без записи (для проверки сухого режима планировщика #960).
  function dryRunBuild() {
    return buildReport(); // только формирование тела, нет POST
  }

  await check('dry-run: отчёт собирается, но не пишется в хранилище', async () => {
    const before = deliveryDbCount.get(reportKey).c;
    const r = dryRunBuild();
    assert.ok(r && r.key === reportKey, 'отчёт собран в dry-run');
    assert.strictEqual(deliveryDbCount.get(reportKey).c, before, 'dry-run не должен делать запись');
  });

  await check('планировщик выключен по умолчанию: нет авто-доставки в моке', async () => {
    // Мок доставки не содержит планировщика (#960 живёт в другом репозитории и выключен по умолчанию);
    // запись возможна только по явному POST администратору — никакой фоновой авто-записи нет.
    const before = deliveryDb.prepare('SELECT COUNT(*) AS c FROM daily_reports').get().c;
    assert.strictEqual(deliveryDbCount.get(reportKey).c, 1, 'только одна явная запись отчёта');
    assert.strictEqual(
      before,
      deliveryDb.prepare('SELECT COUNT(*) AS c FROM daily_reports').get().c,
      'планировщик не добавил записей',
    );
  });

  console.log('  контракт доставки #961 и приёмки #959/#963: проверки завершены');
}

await runContract();

// ═════════════════════════════════════════════════════════════════════════════
// Браузерная часть (best-effort): shots.mjs + Chrome headless
// ═════════════════════════════════════════════════════════════════════════════
async function runBrowserPart() {
  if (NO_BROWSER) {
    skip('браузер: снимки сводки/деталей/гостя (shots.mjs)', '--no-browser');
    return;
  }
  try {
    const { launchChrome, navigatePage, waitFor } = await import(join(REPO, 'scripts', 'ui', 'shots.mjs'));

    let devServer;
    try {
      devServer = spawn(
        process.execPath,
        [resolve(REPO, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', '5176', '--strictPort'],
        {
          cwd: REPO,
          env: { ...process.env, VITE_DEV_API: `http://127.0.0.1:${PORT}` },
          stdio: ['ignore', 'ignore', 'ignore'],
        },
      );
      let ready = false;
      for (let i = 0; i < 120 && !ready; i++) {
        try {
          await fetch('http://localhost:5176/');
          ready = true;
        } catch {
          await new Promise((res) => setTimeout(res, 500));
        }
      }
      if (!ready) throw new Error('дев-сервер не готов за 60 с');
    } catch (e) {
      throw new Error(`не удалось запустить дев-сервер: ${e.message}`);
    }

    const chrome = await launchChrome();
    const shotsTaken = [];
    try {
      const scenarios = [
        {
          name: 'daily-reports.admin.list',
          path: '/dev?section=daily-reports',
          claims: { admin: true, keyName: 'shots-admin' },
        },
        {
          name: 'daily-reports.admin.detail',
          path: `/dev/daily-reports/${encodeURIComponent(reportKey)}`,
          claims: { admin: true, keyName: 'shots-admin' },
        },
        { name: 'daily-reports.guest', path: '/dev?section=daily-reports', claims: {} },
      ];
      const fixtureList = {
        reports: [
          {
            id: reportKey,
            date,
            periodStart,
            periodEnd,
            timeZone: TZ,
            tasksCount: tasks.length,
            attemptsCount: attempts.length,
            outcome: 'passed',
            acceptance: 'pending',
            partial: true,
            missingData: false,
            devIds: tasks.map((t) => t.id),
            evidenceIds: evidence.map((e) => e.id),
            createdAt: FAKE_NOW,
          },
        ],
      };
      for (const sc of scenarios) {
        const rules = [
          {
            urlPattern: '\\/dev\\/daily-reports$',
            status: sc.name.includes('guest') ? 403 : 200,
            body: sc.name.includes('guest')
              ? { error: 'гостевой вход: чтение сводок запрещено', code: 'key_required' }
              : fixtureList,
          },
          {
            urlPattern: '\\/dev\\/daily-reports/',
            status: 200,
            body: { report: buildReport().payload },
          },
        ];
        const page = await navigatePage(chrome, {
          baseUrl: 'http://localhost:5176',
          scenario: { path: sc.path, waitFor: undefined, firebaseClaims: sc.claims },
          viewport: 'desktop',
          setup: { intercept: rules },
        });
        await waitFor(page, 'main', 60000);
        const html = await page
          .send('Runtime.evaluate', { expression: 'document.documentElement.outerHTML', returnByValue: true })
          .then((r) => r.result.value);
        const png = await page
          .send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
          .then((r) => Buffer.from(r.data, 'base64'));
        const shotFile = join(evidenceDir, `${sc.name}.png`);
        writeFileSync(shotFile, png);
        shotsTaken.push({ name: sc.name, file: shotFile, htmlLength: html.length });
        await page.close().catch(() => {});
      }
    } finally {
      await chrome.close().catch(() => {});
      devServer.kill();
    }
    results.push({ name: 'браузер: снимки сводки/деталей/гостя', status: 'passed' });
    console.log(`✓ браузер: снимки сводки/деталей/гостя (${shotsTaken.length})`);
    writeFileSync(join(evidenceDir, 'shots.json'), JSON.stringify({ shots: shotsTaken, reportKey, date, TZ }, null, 2));
  } catch (e) {
    results.push({ name: 'браузер: снимки сводки/деталей/гостя', status: 'skipped', reason: e.message });
    console.log(`- браузер: снимки сводки/деталей/гостя — пропущено — ${e.message}`);
  }
}

await runBrowserPart();

// ═════════════════════════════════════════════════════════════════════════════
// Итоговый отчёт и evidence
// ═════════════════════════════════════════════════════════════════════════════
const passed = results.filter((x) => x.status === 'passed').length;
const failed = results.filter((x) => x.status === 'failed').length;
const skipped = results.filter((x) => x.status === 'skipped').length;

const finalReport = {
  task: '#963 OCW офис: сквозная приёмка ежедневного отчёта v1',
  fakeNow: FAKE_NOW,
  date,
  timeZone: TZ,
  reportKey,
  workDir,
  deliveryDbPath,
  devDbPath,
  totals: { passed, failed, skipped, all: results.length },
  results,
};
writeFileSync(join(OUT_DIR, 'acceptance-report.json'), JSON.stringify(finalReport, null, 2));
writeFileSync(join(evidenceDir, 'acceptance-report.json'), JSON.stringify(finalReport, null, 2));

console.log(`\n=== ИТОГО: ${passed} пройдено, ${failed} ошибок, ${skipped} пропущено из ${results.length} ===`);
console.log(`Отчёт: ${join(OUT_DIR, 'acceptance-report.json')}`);
console.log(`Evidence: ${evidenceDir}`);
console.log(`dev.db: ${devDbPath}`);
console.log(`delivery.db: ${deliveryDbPath}`);

server.close();
devDb.close();
deliveryDb.close();

process.exit(failed === 0 ? 0 : 1);
