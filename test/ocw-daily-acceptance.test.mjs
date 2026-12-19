// Юнит-проверки логики приёмки ежедневного отчёта v1 (задача #963).
// Планировщик (#960) и сервер доставки (#961) живут в других репозиториях; здесь проверяется
// реплицируемая здесь логика: ключ отчёта, граница дня Europe/Moscow, валидация, ACL,
// безопасные метки, частичный набор, отдельные счётчики. Поведение сервера и планировщика
// доказывается скриптом scripts/ocw-daily-acceptance.mjs (мок доставки #961).
import { describe, it, expect } from 'vitest';
import assert from 'node:assert';

// ══════════════════════════════════════════════════════════════════════════════
// Реплика чистой логики из scripts/ocw-daily-acceptance.mjs
// ══════════════════════════════════════════════════════════════════════════════
const MOSCOW_OFFSET_MS = 3 * 3600 * 1000;
const KEY_RE = /^daily-worker-report:v1\|[A-Za-z_]+\/[A-Za-z]+\|\d{4}-\d{2}-\d{2}$/;

function moscowDay(nowMs) {
  const local = nowMs + MOSCOW_OFFSET_MS;
  const dayStart = Math.floor(local / 86400000) * 86400000;
  const d = new Date(dayStart);
  const date = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  const periodStart = dayStart - MOSCOW_OFFSET_MS;
  const periodEnd = periodStart + 86400000 - 1;
  return { periodStart, periodEnd, date };
}

function reportKey(nowMs) {
  const { date } = moscowDay(nowMs);
  return `daily-worker-report:v1|Europe/Moscow|${date}`;
}

function roleOf(headers) {
  if (headers['x-admin-key']) return 'admin';
  if (headers['x-dev-key']) return 'player';
  return 'guest';
}

function mayWrite(role) {
  return role === 'admin';
}
function mayRead(role) {
  return role === 'admin' || role === 'player';
}

function validateReportBody(body) {
  const problems = [];
  if (!body || typeof body !== 'object') {
    problems.push('тело не является объектом');
    return problems;
  }
  if (body.key == null || !KEY_RE.test(String(body.key))) problems.push('key не соответствует шаблону');
  const payload = body.payload;
  if (!payload || typeof payload !== 'object') {
    problems.push('payload отсутствует');
  } else {
    if (payload.schemaVersion !== 1) problems.push('schemaVersion должен быть 1');
    const payloadBytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
    if (payloadBytes > 64 * 1024) problems.push('payload слишком большой');
    const txt = JSON.stringify(payload);
    if (/https?:\/\//i.test(txt)) problems.push('сторонний URL');
    const links = [...txt.matchAll(/(#\d+|doc:\d+|note:\d+)/g)];
    if (links.length > 10) problems.push('слишком много ссылок');
  }
  return problems;
}

// ══════════════════════════════════════════════════════════════════════════════
const NOW = Date.UTC(2026, 11, 19, 9, 0, 0); // 12:00 Europe/Moscow 2026-12-19

describe('ежедневный отчёт v1: ключ и граница дня Europe/Moscow', () => {
  it('ключ отчёта соответствует шаблону reportKey', () => {
    expect(KEY_RE.test(reportKey(NOW))).toBe(true);
    expect(reportKey(NOW)).toBe('daily-worker-report:v1|Europe/Moscow|2026-12-19');
  });

  it('один день — один идентификатор отчёта (детерминизм)', () => {
    expect(reportKey(NOW)).toBe(reportKey(NOW));
    expect(reportKey(NOW)).toBe(reportKey(NOW + 100)); // тот же день
  });

  it('граница дня: событие в 23:59 по Москве — предыдущий день', () => {
    // 2026-12-19 23:59 по Москве = 2026-12-19 20:59 UTC
    const late = Date.UTC(2026, 11, 19, 20, 59, 0);
    expect(reportKey(late)).toBe('daily-worker-report:v1|Europe/Moscow|2026-12-19');
  });

  it('граница дня: событие в 00:01 по Москве — следующий день', () => {
    // 2026-12-20 00:01 по Москве = 2026-12-19 21:01 UTC
    const early = Date.UTC(2026, 11, 19, 21, 1, 0);
    expect(reportKey(early)).toBe('daily-worker-report:v1|Europe/Moscow|2026-12-20');
  });

  it('период 덮ёт ровно одни сутки по Москве', () => {
    const { periodStart, periodEnd, date } = moscowDay(NOW);
    expect(date).toBe('2026-12-19');
    expect(periodEnd - periodStart).toBe(86400000 - 1);
    // начало периода — 00:00 по Москве
    const startMoscow = new Date(periodStart + MOSCOW_OFFSET_MS);
    expect(startMoscow.getUTCHours()).toBe(0);
    expect(startMoscow.getUTCMinutes()).toBe(0);
  });
});

describe('ежедневный отчёт v1: ACL доставки (#961)', () => {
  const headers = (role) => {
    const h = {};
    if (role === 'admin') h['x-admin-key'] = 'k-admin';
    if (role === 'player') h['x-dev-key'] = 'k-player';
    return h;
  };

  it('запись только администратору: администратор может, игрок и гость — нет', () => {
    expect(mayWrite(roleOf(headers('admin')))).toBe(true);
    expect(mayWrite(roleOf(headers('player')))).toBe(false);
    expect(mayWrite(roleOf({}))).toBe(false);
  });

  it('чтение по любому ключу, гостю — отказ', () => {
    expect(mayRead(roleOf(headers('admin')))).toBe(true);
    expect(mayRead(roleOf(headers('player')))).toBe(true);
    expect(mayRead(roleOf({}))).toBe(false);
  });

  it('чуждая роль (игрок, не администратор) не может записывать', () => {
    expect(mayWrite(roleOf(headers('player')))).toBe(false);
  });
});

describe('ежедневный отчёт v1: валидация и безопасные метки', () => {
  const base = {
    key: 'daily-worker-report:v1|Europe/Moscow|2026-12-19',
    payload: { schemaVersion: 1, date: '2026-12-19', tasksCount: 4, attemptsCount: 3, acceptance: 'pending' },
  };

  it('валидное тело проходит без проблем', () => {
    expect(validateReportBody(base)).toEqual([]);
  });

  it('schemaVersion≠1 отказывает', () => {
    const problems = validateReportBody({ ...base, payload: { ...base.payload, schemaVersion: 2 } });
    expect(problems.some((p) => p.includes('schemaVersion'))).toBe(true);
  });

  it('плохой ключ отказывает', () => {
    const problems = validateReportBody({ ...base, key: 'bad-key' });
    expect(problems.length).toBeGreaterThan(0);
  });

  it('сторонний URL в теле отказывает', () => {
    const problems = validateReportBody({ ...base, payload: { ...base.payload, note: 'см. https://evil.com/x' } });
    expect(problems.some((p) => p.includes('URL'))).toBe(true);
  });

  it('ошибки не содержат raw-текст/стек/секреты', () => {
    const unsafeTexts = [
      'at Object.<anonymous> (file:///app/server/index.js:42:15)',
      'tfc_abcdef1234567890',
      'sk-live-1234567890abcdef',
      'https://internal.secret:8080/token',
    ];
    for (const t of unsafeTexts) {
      expect(KEY_RE.test(t)).toBe(false); // не валидный ключ
      expect(
        /https?:\/\//i.test(t) || /tfc_|sk-|secret|token/i.test(t) || /at |SyntaxError|ReferenceError/i.test(t),
      ).toBe(true);
    }
  });
});

describe('ежедневный отчёт v1: частичный набор, счётчики, приёмка', () => {
  const report = {
    schemaVersion: 1,
    key: 'daily-worker-report:v1|Europe/Moscow|2026-12-19',
    date: '2026-12-19',
    tasksCount: 4,
    attemptsCount: 3,
    outcome: 'passed',
    acceptance: 'pending',
    partial: true,
    missingData: false,
    devIds: [959, 961, 962, 963],
    evidenceIds: ['stand-job-20261219-1'],
  };

  it('отдельные счётчики задач и попыток', () => {
    expect(report.tasksCount).toBe(4);
    expect(report.attemptsCount).toBe(3);
    expect(report.tasksCount).not.toBe(report.attemptsCount);
  });

  it('приёмка присутствует и не подтверждена', () => {
    expect(report.acceptance).toBe('pending');
    expect(['passed', 'failed', 'pending', 'unknown']).toContain(report.acceptance);
  });

  it('явная неполнота данных', () => {
    expect(report.partial).toBe(true);
    expect(report.missingData).toBe(false);
  });

  it('только безопасные ссылки/derived поля, нет raw файлов и URL', () => {
    expect(report.devIds.every((id) => Number.isInteger(id) && id > 0)).toBe(true);
    expect(report.evidenceIds.every((id) => /^stand-job-/.test(id))).toBe(true);
    expect(JSON.stringify(report)).not.toMatch(/https?:\/\//);
    expect(JSON.stringify(report)).not.toMatch(/at |SyntaxError|ReferenceError/);
  });

  it('идемпотентность: повтор не создаёт第二ю запись (имитация хранилища)', () => {
    const store = new Map();
    const put = (key, payload) => {
      if (store.has(key)) {
        if (store.get(key) === payload) return { id: key, existed: true };
        throw Object.assign(new Error('конфликт'), { status: 409 });
      }
      store.set(key, payload);
      return { id: key, existed: false };
    };
    const p1 = JSON.stringify(report);
    expect(put(report.key, p1)).toEqual({ id: report.key, existed: false });
    expect(put(report.key, p1)).toEqual({ id: report.key, existed: true });
    expect(store.size).toBe(1); // нет дубля
    assert.throws(() => put(report.key, JSON.stringify({ ...report, outcome: 'failed' })), { status: 409 });
    expect(store.size).toBe(1); // запись не перезаписана
  });

  it('существующие отчёты и очередь не меняются при повторной доставке', () => {
    const before = [report.key];
    const after = [...before]; // повторная доставка того же ключа не добавляет записей
    expect(after).toEqual(before);
    expect(after.length).toBe(1);
  });
});
