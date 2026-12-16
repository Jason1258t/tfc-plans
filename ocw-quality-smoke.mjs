#!/usr/bin/env node
/**
 * scripts/ocw-quality-smoke.mjs
 *
 * Smoke-тест качества моделей OCW (#674). Проверяет чистые функции качества
 * (quality.mjs) и крайние случаи (чек-лист #674 п.6) без Supabase.
 *
 * Запуск: node ocw-quality-smoke.mjs (из корня репозитория tfc-plans)
 * Выход: код 0 при всех пройденных проверках, 1 при ошибке.
 */

import {
  computeQlocal,
  computeQexternal,
  computeCombinedQ,
  qualityGate,
  qualityProfile,
  checkEdgeCases,
  wilsonLowerBound,
  bootstrapRubricCI,
  QUALITY_STATUS,
  GATE_VERDICT,
} from './server/ocw-server/lib/quality.mjs';

let failures = 0;

function assert(condition, message) {
  if (!condition) {
    failures++;
    console.error(`FAIL: ${message}`);
  } else {
    console.log(`ok: ${message}`);
  }
}

// ---------------------------------------------------------------- Wilson CI
{
  const lower = wilsonLowerBound(8, 10);
  assert(lower !== null && lower > 0 && lower < 1, `wilsonLowerBound(8,10) ≈ ${lower}`);
  assert(wilsonLowerBound(0, 1) === 0, 'wilsonLowerBound(0,1) = 0');
  const w11 = wilsonLowerBound(1, 1);
  assert(w11 !== null && w11 < 1 && w11 > 0, `wilsonLowerBound(1,1) ≈ ${w11} (ноль/единицу не завышает)`);
  assert(wilsonLowerBound(5, 0) === null, 'wilsonLowerBound(5,0) = null (нет данных)');
  assert(wilsonLowerBound(10, 10) > 0.5, 'wilsonLowerBound(10,10) > 0.5');
}

// ---------------------------------------------------------------- Bootstrap CI
{
  const ci = bootstrapRubricCI([0.5, 0.6, 0.7, 0.8, 0.9]);
  assert(
    ci !== null && ci.lower !== null && ci.upper !== null,
    `bootstrap CI: [${ci.lower}, ${ci.upper}], mean=${ci.mean}`,
  );
  assert(ci.lower <= ci.mean && ci.mean <= ci.upper, 'bootstrap mean внутри интервала');
  assert(bootstrapRubricCI([0.5]) === null, 'bootstrap CI с n=1 = null');
}

// ---------------------------------------------------------------- Qlocal
{
  const r = computeQlocal([
    { caseId: 'c1', score: 1, weight: 1, verdict: 'passed', verified: true },
    { caseId: 'c2', score: 0, weight: 1, verdict: 'failed', verified: true },
    { caseId: 'c3', score: 0.5, weight: 2, verdict: 'passed', verified: true },
  ]);
  assert(r.qlocal === 50, `Qlocal=(1*1+0*1+0.5*2)/(1+1+2)*100 = ${r.qlocal}`);
  assert(r.n === 3, `n=${r.n}`);
  assert(r.status === QUALITY_STATUS.insufficient, `статус при n=3: ${r.status}`);

  // Unverified не считается успехом.
  const r2 = computeQlocal([
    { caseId: 'c1', score: 1, weight: 1, verdict: 'passed', verified: false },
    { caseId: 'c2', score: 0, weight: 1, verdict: 'failed', verified: true },
  ]);
  assert(r2.qlocal === 50, `Qlocal с unverified: только 1 из 2 успеха = ${r2.qlocal}`);

  // Пустой набор.
  const r3 = computeQlocal([]);
  assert(
    r3.qlocal === null && r3.status === QUALITY_STATUS.insufficient,
    `пустой набор: qlocal=null, status=insufficient`,
  );
}

// ---------------------------------------------------------------- Qexternal
{
  const qe = computeQexternal([{ score: 0.8, model: 'm', version: '1', harness: 'h', benchmark: 'SWE-bench' }], {
    model: 'm',
    version: '1',
    harness: 'h',
  });
  assert(qe.qexternal === 0.8, `Qexternal=${qe.qexternal}`);
  assert(qe.n === 1, `n=${qe.n}`);

  // Несовпадение версии — фильтрация.
  const qe2 = computeQexternal([{ score: 0.8, model: 'm', version: '1', harness: 'h' }], {
    model: 'm',
    version: '2',
    harness: 'h',
  });
  assert(qe2.qexternal === null && qe2.n === 0, `несовпадение версии: n=${qe2.n}`);

  // Несопоставимое направление не усредняется.
  const qe3 = computeQexternal(
    [
      { score: 0.9, model: 'm', version: '1', harness: 'h', direction: 'higher-better' },
      { score: 0.1, model: 'm', version: '1', harness: 'h', direction: 'lower-better' },
    ],
    { model: 'm', version: '1', harness: 'h', direction: 'higher-better' },
  );
  assert(qe3.n === 1, `разное направление: n=${qe3.n}`);

  // Нет 증거.
  const qe4 = computeQexternal([], {});
  assert(qe4.qexternal === null && qe4.status === QUALITY_STATUS.insufficient, `нет evidence: qexternal=null`);
}

// ---------------------------------------------------------------- Сводный Q
{
  const qlocal = { qlocal: 80, qlocalLower: 70, n: 30, status: QUALITY_STATUS.measured };
  const qexternal = { qexternal: 90, n: 5, status: QUALITY_STATUS.measured };
  const combined = computeCombinedQ(qlocal, qexternal);
  // Q = 0.7*80 + 0.3*90 = 56 + 27 = 83
  assert(combined.q === 83, `сводный Q=${combined.q} (ожидалось 83)`);
  assert(combined.coverage === 1, `coverage=${combined.coverage}`);
  assert(combined.provisional === false, `provisional=false при обоих источниках`);

  // Только внешнее (external-only) — provisional, не 0.
  const combined2 = computeCombinedQ(
    { qlocal: null, qlocalLower: null, n: 0, status: QUALITY_STATUS.insufficient },
    qexternal,
  );
  assert(combined2.q === 90, `external-only Q=${combined2.q}`);
  assert(combined2.provisional === true, `external-only provisional=true`);
  assert(combined2.status === QUALITY_STATUS.provisional, `external-only status=provisional`);

  // Ничего — null, не 0.
  const combined3 = computeCombinedQ(
    { qlocal: null, qlocalLower: null, n: 0, status: QUALITY_STATUS.insufficient },
    { qexternal: null, n: 0, status: QUALITY_STATUS.insufficient },
  );
  assert(combined3.q === null && combined3.status === QUALITY_STATUS.insufficient, `нет данных: q=null`);
}

// ---------------------------------------------------------------- Gate
{
  const qlocalGood = { qlocal: 85, qlocalLower: 75, n: 40, status: QUALITY_STATUS.measured };
  const g1 = qualityGate(qlocalGood, 'code', { rLower: 92 });
  assert(g1.verdict === GATE_VERDICT.pass, `gate code QlocalLower=75≥70, Rlower=92≥90 → pass`);

  const g2 = qualityGate(qlocalGood, 'lead', { rLower: 92 });
  assert(g2.verdict === GATE_VERDICT.fail, `gate lead QlocalLower=75<80 → fail`);

  const qlocalLow = { qlocal: 60, qlocalLower: 50, n: 5, status: QUALITY_STATUS.insufficient };
  const g3 = qualityGate(qlocalLow, 'code', { rLower: 92 });
  assert(g3.verdict === GATE_VERDICT.fail, `gate QlocalLower=50<70 → fail`);

  const g4 = qualityGate(null, 'code');
  assert(g4.verdict === GATE_VERDICT.unverified, `нет данных → unverified, не fail`);
}

// ---------------------------------------------------------------- Профиль по роли
{
  const profile = qualityProfile(
    [{ caseId: 'c1', score: 0.9, weight: 1, verdict: 'passed', verified: true }],
    [{ score: 0.8, model: 'm', version: '1', harness: 'h' }],
    { model: 'm', version: '1', harness: 'h' },
    'code',
  );
  assert(profile.role === 'code', `роль=${profile.role}`);
  assert(profile.target.model === 'm', `целевая модель=${profile.target.model}`);
  assert(typeof profile.combined.q === 'number', `сводное Q вычислено`);
  assert(profile.updatedAt > 0, `updatedAt задан`);
}

// ---------------------------------------------------------------- Крайние случаи (#674 п.6)
{
  const checks = checkEdgeCases();
  console.log(`Крайних случаев: ${checks.length}`);
  for (const c of checks) {
    assert(c.ok, `крайний случай: ${c.case} — ${c.reason}`);
  }
}

// ---------------------------------------------------------------- Итог
if (failures > 0) {
  console.error(`\n${failures} проверок не пройдено.`);
  process.exit(1);
} else {
  console.log(`\nВсе проверки качества пройдены.`);
  process.exit(0);
}
