// Conformance suite TaskService v1 (doc:135 §5) — встроенное хранилище builtin/sqlite.
// Проверяет prepareDependencies + workerMayTake через TaskService v1 API (taskApi.handle напрямую).
// Запуск: node test/ocw-task-service-conformance.mjs
import { openTaskStore } from '../server/ocw-server/lib/task-store.mjs';
import { createTaskApi } from '../server/ocw-server/lib/task-api.mjs';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.join('/tmp', `ocw-conformance-${process.pid}`);
fs.rmSync(dataDir, { recursive: true, force: true });
fs.mkdirSync(dataDir, { recursive: true });

const store = openTaskStore(dataDir);
const api = createTaskApi({ taskStore: store, _config: { tasksAdapter: 'builtin' } });
const who = { id: 'k1', name: 'OCWorker', role: 'worker' };

let passes = 0;
let fails = 0;

function ok(name, fn) {
  try {
    fn();
    passes++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fails++;
    console.log(`FAIL ${name}: ${e.message}`);
  }
}

async function call(method, parts, params, body) {
  const res = await api.handle(method, parts, params, body, who, {});
  if (res === null) throw new Error(`route not handled: ${method} ${parts.join('/')}`);
  const [status, bodyRes] = res;
  return { status, body: bodyRes };
}

async function createTask(input = {}) {
  const r = await call('POST', ['tasks'], {}, input);
  assert.strictEqual(r.status, 201, `create status ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
}

async function setState(id, state, expectedRev, extra = {}) {
  const r = await call('PATCH', ['tasks', id], {}, { expectedRev, state, ...extra });
  assert.strictEqual(r.status, 200, `setState ${state} status ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
}

async function getTask(id) {
  const r = await call('GET', ['tasks', id], {}, null);
  assert.strictEqual(r.status, 200);
  return r.body;
}

async function prepare(id, opts = {}) {
  const r = await call('POST', ['tasks', id, 'prepare'], {}, opts);
  assert.strictEqual(r.status, 200, `prepare status ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
}

async function queuedIds() {
  const r = await call('GET', ['tasks'], { queued: 'true', sort: 'queue' }, null);
  assert.strictEqual(r.status, 200);
  return r.body.tasks.map((t) => t.id);
}

// Создать цепочку a→b→c→d (d зависит от c, c от b, b от a), все в queued.
async function buildChain() {
  const a = await createTask({ title: 'a', dependsOn: [], state: 'queued' });
  const b = await createTask({ title: 'b', dependsOn: [a.id], state: 'queued' });
  const c = await createTask({ title: 'c', dependsOn: [b.id], state: 'queued' });
  const d = await createTask({ title: 'd', dependsOn: [c.id], state: 'queued' });
  return { a, b, c, d };
}

console.log('=== TaskService v1 conformance (builtin/sqlite) ===\n');

ok('create queued со всеми зависимостями в done не bloqueет', async () => {
  const { a } = await buildChain();
  await setState(a.id, 'finished', a.rev);
  await getTask(a.id); // a уже finished
  const t = await createTask({ title: 'x', dependsOn: [a.id], state: 'queued' });
  assert.strictEqual(t.state, 'queued');
});

ok('prepare: цепочка корни первыми a→b→c→d', async () => {
  const { a, b, c, d } = await buildChain();
  const pr = await prepare(d.id, { expectedRev: d.rev });
  assert.deepStrictEqual(pr.prepareResult.ids, [a.id, b.id, c.id, d.id], JSON.stringify(pr.prepareResult));
  assert.strictEqual(pr.prepareResult.changed, true);
  const ids = await queuedIds();
  // первые 4 — цепочка в порядке корней сначала
  assert.deepStrictEqual(ids.slice(0, 4), [a.id, b.id, c.id, d.id], JSON.stringify(ids));
});

ok('prepare: ромб без дублей', async () => {
  const m = await createTask({ title: 'm', state: 'queued' });
  const p1 = await createTask({ title: 'p1', dependsOn: [m.id], state: 'queued' });
  const p2 = await createTask({ title: 'p2', dependsOn: [m.id], state: 'queued' });
  const x = await createTask({ title: 'x', dependsOn: [p1.id, p2.id], state: 'queued' });
  const pr = await prepare(x.id, { expectedRev: x.rev });
  const ids = pr.prepareResult.ids;
  assert.strictEqual(ids.indexOf(m.id) < ids.indexOf(p1.id), true);
  assert.strictEqual(ids.indexOf(m.id) < ids.indexOf(p2.id), true);
  assert.strictEqual(ids.indexOf(p1.id) < ids.indexOf(x.id), true);
  assert.strictEqual(ids.indexOf(p2.id) < ids.indexOf(x.id), true);
  assert.strictEqual(new Set(ids).size, ids.length, 'дубли в ромбе: ' + JSON.stringify(ids));
  assert.strictEqual(ids[ids.length - 1], x.id, 'цель последней: ' + JSON.stringify(ids));
});

ok('prepare: хвост — часть уже done пропускается', async () => {
  const a = await createTask({ title: 'a', state: 'queued' });
  const b = await createTask({ title: 'b', dependsOn: [a.id], state: 'queued' });
  const c = await createTask({ title: 'c', dependsOn: [b.id], state: 'queued' });
  await setState(a.id, 'finished', a.rev);
  await setState(b.id, 'finished', b.rev);
  const pr = await prepare(c.id, { expectedRev: c.rev });
  // c в queued, зависимости a,b done → цепочка только [c]
  assert.deepStrictEqual(pr.prepareResult.ids, [c.id], JSON.stringify(pr.prepareResult));
});

ok('prepare: повтор не меняет порядок и не создаёт поколение', async () => {
  const { d } = await buildChain();
  await prepare(d.id, { expectedRev: d.rev });
  const before = await queuedIds();
  const pr = await prepare(d.id, { expectedRev: d.rev });
  assert.strictEqual(pr.prepareResult.changed, false, 'повтор должен быть changed=false');
  assert.deepStrictEqual(pr.prepareResult.ids, before.slice(0, 4));
  const after = await queuedIds();
  assert.deepStrictEqual(after, before, 'повтор не должен менять очередь');
});

ok('prepare: идемпотентность по idempotencyKey', async () => {
  const { d } = await buildChain();
  const key = 'idem-prepare-' + d.id;
  const r1 = await prepare(d.id, { expectedRev: d.rev, idempotencyKey: key });
  const r2 = await prepare(d.id, { expectedRev: d.rev, idempotencyKey: key });
  assert.deepStrictEqual(r2.prepareResult, r1.prepareResult, 'идемпотентный повтор должен вернуть тот же результат');
});

ok('prepare: цикл зависимостей — отказ без изменений очереди', async () => {
  const a = await createTask({ title: 'cyc-a', state: 'queued' });
  const b = await createTask({ title: 'cyc-b', dependsOn: [a.id], state: 'queued' });
  // b зависит от a, теперь сделаем a зависимой от b (цикл)
  await setState(a.id, 'queued', a.rev, { dependsOn: [b.id] });
  const before = await queuedIds();
  let threw = false;
  try {
    await prepare(b.id, { expectedRev: b.rev });
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409, 'ожидался 409 на цикл, получен ' + e.status);
    assert.ok(/цикл/i.test(e.message), 'сообщение о цикле: ' + e.message);
  }
  assert.ok(threw, 'цикл должен вызывать отказ');
  const after = await queuedIds();
  assert.deepStrictEqual(after, before, 'очередь не должна измениться при отказе цикла');
});

ok('prepare: отсутствующая зависимость — отказ', async () => {
  const a = await createTask({ title: 'miss', dependsOn: ['неттакого'], state: 'queued' });
  let threw = false;
  try {
    await prepare(a.id, { expectedRev: a.rev });
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409);
  }
  assert.ok(threw, 'отсутствующая зависимость должна вызывать отказ');
});

ok('prepare: зависимость dropped — отказ', async () => {
  const dep = await createTask({ title: 'dep-drop', state: 'queued' });
  await setState(dep.id, 'dropped', dep.rev);
  const a = await createTask({ title: 'a-drop', dependsOn: [dep.id], state: 'queued' });
  let threw = false;
  try {
    await prepare(a.id, { expectedRev: a.rev });
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409);
  }
  assert.ok(threw, 'dropped зависимость должна вызывать отказ');
});

ok('prepare: зависимость claimed/in-progress — отказ', async () => {
  const dep = await createTask({ title: 'dep-claim', state: 'queued' });
  const claimed = await call('POST', ['tasks', dep.id, 'claim'], {}, { claimId: 'claim-1', claimTtl: 600000 });
  assert.strictEqual(claimed.status, 201);
  const a = await createTask({ title: 'a-claim', dependsOn: [dep.id], state: 'queued' });
  let threw = false;
  try {
    await prepare(a.id, { expectedRev: a.rev });
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409);
  }
  assert.ok(threw, 'claimed зависимость должна вызывать отказ');
});

ok('prepare: зависимость адресована другому исполнителю — отказ', async () => {
  const dep = await createTask({ title: 'dep-exec', executor: 'Другой', state: 'queued' });
  const a = await createTask({ title: 'a-exec', dependsOn: [dep.id], executor: 'OCWorker', state: 'queued' });
  let threw = false;
  try {
    await prepare(a.id, { expectedRev: a.rev, executor: 'OCWorker' });
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409);
  }
  assert.ok(threw, 'чужой исполнитель зависимости должен вызывать отказ');
});

ok('prepare: stale revision — отказ', async () => {
  const { d } = await buildChain();
  await setState(d.id, 'queued', d.rev, { title: 'изменено' }); // rev++
  let threw = false;
  try {
    await prepare(d.id, { expectedRev: d.rev }); // старый rev
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409, 'ожидался 409 на stale revision, получен ' + e.status);
  }
  assert.ok(threw, 'stale revision должен вызывать отказ');
});

ok('prepare: цель не в queued — отказ', async () => {
  const a = await createTask({ title: 'notq', state: 'open' });
  let threw = false;
  try {
    await prepare(a.id, { expectedRev: a.rev });
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409);
  }
  assert.ok(threw, 'не-queued цель должна вызывать отказ');
});

ok('workerMayTake=false: создать в queued — отказ', async () => {
  let threw = false;
  try {
    await createTask({ title: 'nomay', state: 'queued', workerMayTake: false });
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409);
  }
  assert.ok(threw, 'queued с workerMayTake=false должен быть отказом');
});

ok('workerMayTake=false: перевести в queued — отказ', async () => {
  const t = await createTask({ title: 'nomay2', workerMayTake: false });
  assert.strictEqual(t.workerMayTake, false);
  let threw = false;
  try {
    await setState(t.id, 'queued', t.rev);
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409);
  }
  assert.ok(threw, 'перевод в queued с workerMayTake=false должен быть отказом');
});

ok('workerMayTake=false: prepare — отказ', async () => {
  const dep = await createTask({ title: 'dep-nomay', workerMayTake: false, state: 'queued' });
  assert.strictEqual(dep.workerMayTake, false);
  const a = await createTask({ title: 'a-nomay', dependsOn: [dep.id], state: 'queued' });
  let threw = false;
  try {
    await prepare(a.id, { expectedRev: a.rev });
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409);
  }
  assert.ok(threw, 'prepare с workerMayTake=false зависимости должен быть отказом');
});

ok('claim проверяет workerMayTake=false — отказ', async () => {
  const t = await createTask({ title: 'claim-nomay', workerMayTake: false, state: 'queued' });
  let threw = false;
  try {
    await call('POST', ['tasks', t.id, 'claim'], {}, { claimId: 'claim-x', claimTtl: 600000 });
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409);
  }
  assert.ok(threw, 'claim с workerMayTake=false должен быть отказом');
});

ok('claim проверяет готовность зависимостей — отказ', async () => {
  const dep = await createTask({ title: 'dep-notdone', state: 'queued' });
  const a = await createTask({ title: 'a-claimdep', dependsOn: [dep.id], state: 'queued' });
  let threw = false;
  try {
    await call('POST', ['tasks', a.id, 'claim'], {}, { claimId: 'claim-y', claimTtl: 600000 });
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409, 'ожидался 409 на claim с неготовыми зависимостями, получен ' + e.status);
  }
  assert.ok(threw, 'claim с неготовыми зависимостями должен быть отказом');
});

ok('claim готовности зависимостей — успех когда все done', async () => {
  const dep = await createTask({ title: 'dep-done', state: 'queued' });
  await setState(dep.id, 'finished', dep.rev);
  const a = await createTask({ title: 'a-claimok', dependsOn: [dep.id], state: 'queued' });
  const claimed = await call('POST', ['tasks', a.id, 'claim'], {}, { claimId: 'claim-ok', claimTtl: 600000 });
  assert.strictEqual(
    claimed.status,
    201,
    'claim с готовыми зависимостями должен пройти: ' + JSON.stringify(claimed.body),
  );
});

console.log(`\n=== ИТОГО: ${passes} passed, ${fails} failed ===`);
store.close();
fs.rmSync(dataDir, { recursive: true, force: true });
process.exit(fails === 0 ? 0 : 1);
