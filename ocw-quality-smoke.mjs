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
import {
  computeR,
  computeS,
  computeVolume,
  computeFreshness,
  computeRatingSummary,
  RATING_STATUS,
  DEFAULT_POLICY_VERSION,
} from './server/ocw-server/lib/ratings.mjs';
import {
  eligibilityProfile,
  recommendModels,
  gateForRole,
  DEFAULT_ELIGIBILITY_POLICY_VERSION,
} from './server/ocw-server/lib/eligibility.mjs';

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

// ---------------------------------------------------------------- Надёжность (R) — #675 п.1
{
  const now = 100000;
  const measuredAt = 90000;
  const ttlMs = 20000; // validUntil = 110000 > now → fresh

  // Все успешные.
  const rOk = computeR(
    Array.from({ length: 40 }, () => ({ status: 200, ok: true })),
    { measuredAt, ttlMs, now },
  );
  assert(rOk.rapi === 100, `Rapi=100 при всех успехах: ${rOk.rapi}`);
  assert(rOk.n === 40, `n=40: ${rOk.n}`);
  assert(rOk.rlower !== null, `Rlower не null при n=40`);
  assert(rOk.status === RATING_STATUS.measured, `статус measured при n=40: ${rOk.status}`);
  assert(rOk.measuredAt === measuredAt, `measuredAt=${rOk.measuredAt}`);
  assert(rOk.validUntil === 110000, `validUntil=110000: ${rOk.validUntil}`);

  // Смешанные: 429 и 5xx — неудачи; 401 — не считается в Rapi (endpoint/config).
  const rMix = computeR(
    [
      { status: 200, ok: true },
      { status: 200, ok: true },
      { status: 429 },
      { status: 500 },
      { status: 401, invalidKey: true }, // не в Rapi
      { status: 401, quotaExhausted: true }, // не в Rapi
      { status: 200, ok: false },
      { status: 200, timeout: true }, // неудача
      { status: 200, disconnect: true }, // неудача
    ],
    { measuredAt, ttlMs, now },
  );
  // valid = 7 (исключены 2 × 401); successful = 2 (два 200 ok); rapi = 100*2/7
  assert(rMix.n === 9, `n=9: n=${rMix.n}`);
  assert(Math.abs((rMix.rapi || 0) - 200 / 7) < 0.01, `Rapi≈28.57: ${rMix.rapi}`);
  assert(rMix.rlower === null, `Rlower=null при n<10 (insufficient): ${rMix.rlower}`);
  assert(rMix.status === RATING_STATUS.insufficient, `статус insufficient при n=9: ${rMix.status}`);

  // Provisional: n=25 (от 10 до 29) — статус provisional, Rlower=null.
  const rProv = computeR(
    Array.from({ length: 25 }, () => ({ status: 200 })),
    { measuredAt, ttlMs, now },
  );
  assert(rProv.n === 25, `n=25: ${rProv.n}`);
  assert(rProv.rlower === null, `Rlower=null при provisional: ${rProv.rlower}`);
  assert(rProv.status === RATING_STATUS.provisional, `статус provisional при n=25: ${rProv.status}`);

  // Измеренное: n=30 — measured, Rlower не null.
  const rMeas = computeR(
    Array.from({ length: 30 }, () => ({ status: 200 })),
    { measuredAt, ttlMs, now },
  );
  assert(rMeas.n === 30, `n=30: ${rMeas.n}`);
  assert(rMeas.rlower !== null, `Rlower не null при n=30: ${rMeas.rlower}`);
  assert(rMeas.status === RATING_STATUS.measured, `статус measured при n=30: ${rMeas.status}`);

  // Мало вызовов — insufficient, Rlower=null.
  const rFew = computeR([{ status: 200 }], { measuredAt, ttlMs, now });
  assert(rFew.n === 1, `n=1: ${rFew.n}`);
  assert(rFew.rlower === null, `Rlower=null при n<30`);
  assert(rFew.status === RATING_STATUS.insufficient, `статус insufficient при n=1: ${rFew.status}`);
  assert(rFew.rapi === 100, `Rapi=100 при 1 succès из 1 валидного: ${rFew.rapi}`);

  // Пусто — null.
  const rEmpty = computeR([], { measuredAt, ttlMs, now });
  assert(rEmpty.rapi === null && rEmpty.n === 0, `пусто: rapi=null, n=0`);
  assert(rEmpty.status === RATING_STATUS.insufficient, `статус insufficient при пустоте`);

  // Stale при истёкшем TTL.
  const rStale = computeR(
    Array.from({ length: 40 }, () => ({ status: 200 })),
    { measuredAt: 100, ttlMs: 1000, now: 2000 },
  );
  assert(rStale.status === RATING_STATUS.stale, `статус stale при истёкшем TTL: ${rStale.status}`);
}

// ---------------------------------------------------------------- Скорость (S) — #675 п.2
{
  // L lower-is-better: good=2с, bad=20с. latency=11000мс=11с → (20-11)/(20-2)*100 = 50.
  const s1 = computeS({ latency: 11000, tps: 40 });
  assert(Math.abs((s1.l || 0) - 50) < 0.01, `L=50 при latency=11с: ${s1.l}`);
  assert((s1.t || 0) === 100, `T=100 при tps=40 (good): ${s1.t}`);
  assert(s1.d === null, `D=null без данных: ${s1.d}`);
  assert(Math.abs((s1.s || 0) - 71.43) < 0.01, `S=(0.4*50+0.3*100)/0.7≈71.43: ${s1.s}`);
  assert(s1.coverage === 0.67, `coverage=0.67 (нет D): ${s1.coverage}`);
  assert(s1.status === RATING_STATUS.provisional, `статус provisional без D: ${s1.status}`);

  // T higher-is-better: good=40, bad=5. tps=20 → (20-5)/(40-5)*100 ≈ 42.86.
  const s2 = computeS({ latency: 2000, tps: 20 });
  assert((s2.l || 0) === 100, `L=100 при latency=2с: ${s2.l}`);
  assert(Math.abs((s2.t || 0) - 42.8571) < 0.01, `T≈42.86 при tps=20: ${s2.t}`);
  assert(Math.abs((s2.s || 0) - 75.51) < 0.01, `S≈75.51: ${s2.s}`);

  // D lower-is-better с anchors.d (в секундах). d=5000мс=5с, good=1с, bad=10с → (10-5)/9*100≈55.56.
  const s3 = computeS({ latency: 2000, tps: 40, d: 5000, anchors: { d: { good: 1, bad: 10 } } });
  assert(Math.abs((s3.d || 0) - 55.56) < 0.01, `D≈55.56: ${s3.d}`);
  assert(s3.status === RATING_STATUS.measured, `статус measured при всех компонентах: ${s3.status}`);

  // Пусто — insufficient, s=null.
  const sEmpty = computeS({});
  assert(sEmpty.s === null && sEmpty.status === RATING_STATUS.insufficient, `пусто: s=null`);
}

// ---------------------------------------------------------------- Объём (Volume) — #675 п.3
{
  const v = computeVolume(1000, 100, 500, { tokensIn: 100000, tokensOut: 50000 }, 3600000);
  assert(v.volume !== null && v.volume > 0 && v.volume <= 100, `volume 0-100: ${v.volume}`);
  assert(v.calls === 1000, `calls=${v.calls}`);
  assert(v.tokensIn === 100000, `tokensIn=${v.tokensIn}`);
  assert(v.tokensOut === 50000, `tokensOut=${v.tokensOut}`);
  assert(v.durationMs === 3600000, `durationMs=${v.durationMs}`);
  assert(v.cost === 150000, `cost=сумма токенов: ${v.cost}`);
  assert(v.status === RATING_STATUS.measured, `статус measured при полных данных: ${v.status}`);

  // Нет данных — null, не 0.
  const vEmpty = computeVolume(null, null, null, null, null);
  assert(vEmpty.volume === null, `volume=null при отсутствии данных`);
  assert(vEmpty.calls === null, `calls=null`);
  assert(vEmpty.status === RATING_STATUS.insufficient, `статус insufficient`);
}

// ---------------------------------------------------------------- Свежесть (Freshness) — #675 п.4
{
  const fFresh = computeFreshness(100000, 20000, 110000); // diff=10000 < 20000
  assert(fFresh.fresh === true, `fresh=true`);
  assert(fFresh.stale === false, `stale=false`);
  assert(fFresh.status === RATING_STATUS.fresh, `статус fresh`);
  assert(fFresh.validUntil === 120000, `validUntil=120000`);

  const fStale = computeFreshness(100000, 20000, 130000); // diff=30000 >= 20000
  assert(fStale.fresh === false, `fresh=false при истечении`);
  assert(fStale.stale === true, `stale=true`);
  assert(fStale.status === RATING_STATUS.stale, `статус stale`);

  const fInsuff = computeFreshness(null, 20000, 100000);
  assert(fInsuff.status === RATING_STATUS.insufficient, `статус insufficient при measuredAt=null`);
  assert(fInsuff.validUntil === null, `validUntil=null`);
}

// ---------------------------------------------------------------- Сводный рейтинг Q/R/S — #675 п.5
{
  const q = { q: 80, qLower: 70, n: 30, status: RATING_STATUS.measured, coverage: 1 };
  const r = {
    rapi: 95,
    rlower: 90,
    n: 40,
    status: RATING_STATUS.measured,
    coverage: 1,
    measuredAt: 100000,
    validUntil: 200000,
  };
  const s = { s: 80, l: 90, t: 70, d: null, status: RATING_STATUS.provisional, coverage: 2 / 3 };
  const volume = {
    volume: 60,
    calls: 1000,
    sessions: 100,
    attempts: 500,
    tokensIn: 100000,
    tokensOut: 50000,
    durationMs: 3600000,
    cost: 150000,
    status: RATING_STATUS.measured,
    coverage: 1,
  };
  const freshness = { fresh: true, stale: false, status: RATING_STATUS.fresh, validUntil: 200000 };

  const sum = computeRatingSummary({
    q,
    r,
    s,
    volume,
    policyVersion: DEFAULT_POLICY_VERSION,
    model: 'm',
    endpoint: 'e',
    role: 'code',
    freshness,
    now: 150000,
  });
  assert(sum.policyVersion === DEFAULT_POLICY_VERSION, `policyVersion=${DEFAULT_POLICY_VERSION}`);
  assert(sum.q.q === 80, `Q передан`);
  assert(sum.r.rapi === 95, `R передан`);
  assert(sum.s.s === 80, `S передан`);
  assert(sum.volume.volume === 60, `Volume передан`);
  assert(sum.coverage === 1, `coverage=1 при всех компонентах`);
  assert(sum.status === RATING_STATUS.provisional, `статус provisional (S не measured): ${sum.status}`);
  assert(sum.reproducible === true, `reproducible=true`);

  // Неизвестное ≠ 0/100: только Q — остальные null.
  const sumPartial = computeRatingSummary({ q, policyVersion: DEFAULT_POLICY_VERSION, model: 'm' });
  assert(sumPartial.r === null, `R=null при отсутствии`);
  assert(sumPartial.s === null, `S=null при отсутствии`);
  assert(sumPartial.volume === null, `Volume=null при отсутствии`);
  assert(sumPartial.status === RATING_STATUS.provisional, `статус provisional при частичных данных`);

  // Нет данных — insufficient, все null.
  const sumEmpty = computeRatingSummary({ policyVersion: DEFAULT_POLICY_VERSION });
  assert(
    sumEmpty.q === null && sumEmpty.r === null && sumEmpty.s === null && sumEmpty.volume === null,
    `все компоненты null`,
  );
  assert(sumEmpty.status === RATING_STATUS.insufficient, `статус insufficient`);

  // Stale при истёкшем validUntil.
  const sumStale = computeRatingSummary({
    q,
    r,
    s,
    volume,
    policyVersion: DEFAULT_POLICY_VERSION,
    freshness,
    now: 250000,
  });
  assert(sumStale.status === RATING_STATUS.stale, `статус stale при истёкшем validUntil`);

  // Воспроизводимость по policyVersion: одинаковые входы → одинаковый результат.
  const sumA = computeRatingSummary({ q, r, s, volume, policyVersion: 'ocw-rating/v1', model: 'm' });
  const sumB = computeRatingSummary({ q, r, s, volume, policyVersion: 'ocw-rating/v1', model: 'm' });
  assert(JSON.stringify(sumA) === JSON.stringify(sumB), `воспроизводимость при одинаковом policyVersion`);
  const sumC = computeRatingSummary({ q, r, s, volume, policyVersion: 'ocw-rating/v2', model: 'm' });
  assert(sumC.policyVersion === 'ocw-rating/v2', `policyVersion=v2 в выводе`);
}

// ---------------------------------------------------------------- Eligibility — #675 подзадача 3
{
  const qGood = { q: 80, qLower: 75, qlocalLower: 75, n: 40, status: RATING_STATUS.measured, coverage: 1 };
  const rGood = { rapi: 95, rlower: 92, n: 40, status: RATING_STATUS.measured, coverage: 1 };
  const sGood = { s: 80, l: 90, t: 70, d: null, status: RATING_STATUS.measured, coverage: 1 };
  const qLow = { q: 75, qLower: 75, qlocalLower: 75, n: 40, status: RATING_STATUS.measured, coverage: 1 };
  const rLow = { rapi: 85, rlower: 85, n: 40, status: RATING_STATUS.measured, coverage: 1 };

  // 1. Код с QlocalLower=75, Rlower=92 → eligible pass.
  const p1 = eligibilityProfile({ q: qGood, r: rGood, s: sGood, volume: null, role: 'code' });
  assert(p1.verdict === 'pass', `eligibility code QlocalLower=75, Rlower=92 → pass (получено ${p1.verdict})`);
  assert(p1.eligible === true, `eligibility code eligible=true`);
  assert(p1.qlocalLower === 75, `qlocalLower=75`);
  assert(p1.rLower === 92, `rLower=92`);
  assert(p1.policyVersion === DEFAULT_POLICY_VERSION, `policyVersion=${DEFAULT_POLICY_VERSION}`);

  // 2. Lead с QlocalLower=75 → fail (75<80).
  const p2 = eligibilityProfile({ q: qLow, r: rGood, s: sGood, volume: null, role: 'lead' });
  assert(p2.verdict === 'fail', `eligibility lead QlocalLower=75<80 → fail (получено ${p2.verdict})`);
  assert(p2.eligible === false, `eligibility lead eligible=false`);

  // 3. Нет данных → unverified, не fail.
  const p3 = eligibilityProfile({ q: null, r: null, s: null, volume: null, role: 'code' });
  assert(p3.verdict === 'unverified', `нет данных → unverified (получено ${p3.verdict})`);
  assert(p3.eligible === false, `не данные eligible=false`);
  assert(p3.qlocalLower === null, `qlocalLower=null`);
  assert(p3.rLower === null, `rLower=null`);

  // 4. Нет QlocalLower → unverified, не fail (даже если Rlower есть).
  const p4 = eligibilityProfile({ q: null, r: rGood, s: sGood, volume: null, role: 'code' });
  assert(p4.verdict === 'unverified', `нет QlocalLower → unverified (получено ${p4.verdict})`);

  // 5. Нет Rlower → unverified, не fail (даже если QlocalLower есть).
  const p5 = eligibilityProfile({ q: qGood, r: null, s: sGood, volume: null, role: 'code' });
  assert(p5.verdict === 'unverified', `нет Rlower → unverified (получено ${p5.verdict})`);

  // 6. Review с QlocalLower=85, Rlower=96 → pass (пороги review: 80/95).
  const qGoodReview = { q: 85, qLower: 85, qlocalLower: 85, n: 40, status: RATING_STATUS.measured, coverage: 1 };
  const rGoodReview = { rapi: 98, rlower: 96, n: 40, status: RATING_STATUS.measured, coverage: 1 };
  const p6 = eligibilityProfile({ q: qGoodReview, r: rGoodReview, s: sGood, volume: null, role: 'review' });
  assert(p6.verdict === 'pass', `eligibility review QlocalLower=85≥80, Rlower=96≥95 → pass (получено ${p6.verdict})`);
  assert(p6.eligible === true, `eligibility review eligible=true`);

  // 7. gateForRole возвращает пороги.
  const gCode = gateForRole('code');
  assert(gCode.qlocalLower === 70 && gCode.rlower === 90, `gateForRole code = {70, 90}`);
  const gLead = gateForRole('lead');
  assert(gLead.qlocalLower === 80 && gLead.rlower === 95, `gateForRole lead = {80, 95}`);
  const gReview = gateForRole('review');
  assert(gReview.qlocalLower === 80 && gReview.rlower === 95, `gateForRole review = {80, 95}`);
  assert(gateForRole('unknown') === null, `gateForRole unknown = null`);

  // 8. recommendModels сортирует по U, отбрасывает не прошедшие gate.
  const qLead = { q: 85, qLower: 85, qlocalLower: 85, n: 40, status: RATING_STATUS.measured, coverage: 1 };
  const rLead = { rapi: 98, rlower: 96, n: 40, status: RATING_STATUS.measured, coverage: 1 };
  const candidates = [
    {
      model: 'm-slow',
      q: qLead,
      r: rLead,
      s: { s: 50, l: 50, t: 50, d: null, status: 'measured', coverage: 1 },
      policyVersion: DEFAULT_POLICY_VERSION,
    },
    {
      model: 'm-fast',
      q: qLead,
      r: rLead,
      s: { s: 95, l: 90, t: 90, d: null, status: 'measured', coverage: 1 },
      policyVersion: DEFAULT_POLICY_VERSION,
    },
    {
      model: 'm-badq',
      q: qLow,
      r: rLead,
      s: { s: 90, l: 90, t: 90, d: null, status: 'measured', coverage: 1 },
      policyVersion: DEFAULT_POLICY_VERSION,
    }, // lead: QlocalLower=75<80 → отброшен
    { model: 'm-nodata', q: null, r: null, s: null, volume: null, policyVersion: DEFAULT_POLICY_VERSION }, // unverified → отброшен
  ];
  const rec = recommendModels(candidates, 'lead', DEFAULT_POLICY_VERSION);
  assert(rec.role === 'lead', `рекомендации для роли lead`);
  assert(rec.policyVersion === DEFAULT_POLICY_VERSION, `policyVersion в выводе`);
  assert(rec.totalConsidered === 4, `всего рассмотрено ${rec.totalConsidered}`);
  assert(
    rec.rejected.length === 2,
    `отброшено 2 (m-badq fail gate, m-nodata unverified): отброшено ${rec.rejected.length}`,
  );
  assert(rec.recommended.length === 2, `рекомендовано 2: ${rec.recommended.length}`);
  // m-fast должен быть выше m-slow (S=95 vs 50, U=0.75*Q+0.20*R+0.05*S).
  assert(rec.recommended[0].model === 'm-fast', `лучший = m-fast (U выше)`);
  assert(rec.recommended[0].u > rec.recommended[1].u, `сортировка по убыванию U`);
  assert(rec.recommended[0].verdict === 'pass', `рекомендованный имеет verdict=pass`);

  // 9. recommendModels с ролью code.
  const recCode = recommendModels(candidates, 'code', DEFAULT_POLICY_VERSION);
  // code: m-slow (QlocalLower=85≥70, Rlower=96≥90), m-fast (same) проходят gate code;
  // m-badq (QlocalLower=75≥70, Rlower=96≥90) тоже проходит gate code;
  // но m-nodata unverified → отброшен.
  assert(recCode.rejected.length === 1, `code: отброшен только m-nodata: ${recCode.rejected.length}`);
  assert(recCode.recommended.length === 3, `code: рекомендовано 3: ${recCode.recommended.length}`);
}

// ---------------------------------------------------------------- Итог
if (failures > 0) {
  console.error(`\n${failures} проверок не пройдено.`);
  process.exit(1);
} else {
  console.log(`\nВсе проверки качества пройдены.`);
  process.exit(0);
}
