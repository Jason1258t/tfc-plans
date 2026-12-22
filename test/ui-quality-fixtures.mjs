import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const viewports = ['desktop', 'v1280', 'mobile'];
const fixtures = [
  'narrow-column',
  'full-bleed-table',
  'duplicate-ids',
  'unnamed-button',
  'long-cyrillic',
  'unbroken-string',
  'empty-state',
  'error-state',
];
const expected = new Set(fixtures.flatMap((id) => viewports.map((viewport) => `ui.fixtures.${id}.${viewport}`)));

/** Штатный аудит выдаёт текст; переводим его в строгий JSON, не принимая неизвестные результаты. */
export function parseAudit(stdout, status) {
  const cases = [];
  let summary;
  for (const raw of stdout.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const result = line.match(/^([✓✗]) (ui\.fixtures\.[a-z-]+\.(?:desktop|v1280|mobile))(?:: (.+))?$/);
    if (result) {
      cases.push({ id: result[2], ok: result[1] === '✓', problems: result[3] ?? '' });
      continue;
    }
    const totals = line.match(/^Проверено экранов: (\d+), с ошибками: (\d+)$/);
    if (totals && !summary) {
      summary = { checked: Number(totals[1]), failed: Number(totals[2]) };
      continue;
    }
    throw new Error(`Неожиданный вывод UI-аудита: ${line}`);
  }
  return { schema: 1, status, cases, summary };
}

/** Отрицательные фикстуры обязаны обнаружить только свои известные дефекты на каждом вьюпорте. */
export function verifyAudit(report) {
  assert.equal(report.schema, 1);
  assert.equal(report.status, 1, 'Штатный аудит обязан отклонить намеренно сломанные страницы');
  assert.deepEqual(report.summary, { checked: 24, failed: 9 });
  assert.equal(report.cases.length, expected.size);
  const seen = new Set();
  for (const row of report.cases) {
    assert.ok(expected.has(row.id), `Неизвестный сценарий: ${row.id}`);
    assert.ok(!seen.has(row.id), `Повтор результата: ${row.id}`);
    seen.add(row.id);
    const fixture = row.id.split('.')[2];
    if (fixture === 'narrow-column') {
      assert.equal(row.ok, false, `${row.id}: переполнение не найдено`);
      const overflow = row.problems.match(/^переполнение элементов: DIV#\((\d+)>220\)$/);
      assert.ok(overflow && Number(overflow[1]) > 220, `${row.id}: неожиданные дефекты: ${row.problems}`);
    } else if (fixture === 'duplicate-ids') {
      assert.equal(row.ok, false, `${row.id}: повтор id не найден`);
      assert.equal(row.problems, 'дубли id: duplicate; html-validate ошибок: 1 (no-dup-id)');
    } else if (fixture === 'unnamed-button') {
      assert.equal(row.ok, false, `${row.id}: безымянная кнопка не найдена`);
      assert.equal(
        row.problems,
        'кнопки без доступного имени: 1; axe нарушений: 1; html-validate ошибок: 1 (text-content)',
      );
    } else {
      assert.equal(row.ok, true, `${row.id}: положительная фикстура отклонена: ${row.problems}`);
      assert.equal(row.problems, '');
    }
  }
  assert.deepEqual(seen, expected, 'Набор проверенных экранов не совпадает с утверждённым');
  return report;
}

function main() {
  assert.equal(process.argv.length, 2, 'Проверка использует только утверждённый набор фикстур');
  const root = fileURLToPath(new URL('../', import.meta.url));
  const audit = spawnSync(
    process.execPath,
    ['scripts/run.mjs', 'ui/ui-check.mjs', '--only', 'ui.fixtures', '--viewports', viewports.join(',')],
    {
      cwd: root,
      env: { ...process.env, UI_CHECK_DEBUG: '' },
      encoding: 'utf8',
      timeout: 180_000,
      maxBuffer: 2 * 1024 * 1024,
    },
  );
  if (audit.stdout) process.stdout.write(audit.stdout);
  if (audit.stderr) process.stderr.write(audit.stderr);
  if (audit.error) throw audit.error;
  assert.equal(audit.stderr?.trim() ?? '', '', 'Неожиданная ошибка UI-аудита');
  assert.equal(audit.signal, null, 'UI-аудит завершён сигналом');
  const report = parseAudit(audit.stdout, audit.status);
  const output = path.join(os.tmpdir(), `tfc-ui-quality-fixtures-${process.pid}.report.json`);
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  console.log(`JSON отчёт UI-аудита: ${output}`);
  verifyAudit(report);
  console.log('UI-регрессии: 15 положительных и 9 отрицательных проверок соответствуют ожиданиям.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error('Проверка UI-регрессий не пройдена:', error.message);
    process.exitCode = 1;
  }
}
