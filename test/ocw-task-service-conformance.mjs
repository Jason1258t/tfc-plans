// Проверки TaskService v1 (doc:135 §5): builtin/sqlite либо выделенный builtin/supabase.
// Проверяет prepareDependencies + workerMayTake через TaskService v1 API (taskApi.handle напрямую).
// Запуск: node test/ocw-task-service-conformance.mjs; Supabase — OCW_CONFORMANCE_STORAGE=supabase и OCW_TASKS_SUPABASE_*
import { openTaskStoreSupabase } from '../server/ocw-server/lib/task-store-supabase.mjs';
import { openTaskStore } from '../server/ocw-server/lib/task-store.mjs';
import { createTaskApi } from '../server/ocw-server/lib/task-api.mjs';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.join('/tmp', `ocw-conformance-${process.pid}`);
fs.rmSync(dataDir, { recursive: true, force: true });
fs.mkdirSync(dataDir, { recursive: true });

const storage = process.env.OCW_CONFORMANCE_STORAGE ?? 'sqlite';
assert.ok(['sqlite', 'supabase'].includes(storage), 'Неизвестный storage');
const store =
  storage === 'sqlite'
    ? openTaskStore(dataDir)
    : openTaskStoreSupabase({
        supabaseUrl: process.env.OCW_TASKS_SUPABASE_URL,
        serviceRoleKey: process.env.OCW_TASKS_SUPABASE_SERVICE_ROLE_KEY,
      });
// Supabase: только отдельный пустой проект для приёмки. Задачи сохраняются для осмотра.
if (storage === 'supabase') {
  assert.strictEqual((await store.listTasks()).length, 0, 'Для приёмки нужен пустой выделенный storage');
}
const api = createTaskApi({ taskStore: store, _config: { tasksAdapter: 'builtin' } });
const who = { id: 'k1', name: 'OCWorker', role: 'worker' };

let passes = 0;
let fails = 0;

async function ok(name, fn) {
  try {
    await fn();
    passes++;
    console.log(`ПРОЙДЕНО ${name}`);
  } catch (e) {
    fails++;
    console.log(`ПРОВАЛ ${name}: ${e.message}`);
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

console.log(`=== TaskService v1 conformance (builtin/${storage}) ===\n`);

await ok('create queued с завершёнными зависимостями', async () => {
  const { a } = await buildChain();
  await setState(a.id, 'finished', a.rev);
  await getTask(a.id); // a уже finished
  const t = await createTask({ title: 'x', dependsOn: [a.id], state: 'queued' });
  assert.strictEqual(t.state, 'queued');
});

await ok('prepare: цепочка корни первыми a→b→c→d', async () => {
  const { a, b, c, d } = await buildChain();
  const pr = await prepare(d.id, { expectedRev: d.rev });
  assert.deepStrictEqual(pr.prepareResult.ids, [a.id, b.id, c.id, d.id], JSON.stringify(pr.prepareResult));
  assert.strictEqual(pr.prepareResult.changed, true);
  const ids = await queuedIds();
  // первые 4 — цепочка в порядке корней сначала
  assert.deepStrictEqual(ids.slice(0, 4), [a.id, b.id, c.id, d.id], JSON.stringify(ids));
});

await ok('prepare: ромб без дублей', async () => {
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

await ok('prepare: хвост — часть уже done пропускается', async () => {
  const a = await createTask({ title: 'a', state: 'queued' });
  const b = await createTask({ title: 'b', dependsOn: [a.id], state: 'queued' });
  const c = await createTask({ title: 'c', dependsOn: [b.id], state: 'queued' });
  await setState(a.id, 'finished', a.rev);
  await setState(b.id, 'finished', b.rev);
  const pr = await prepare(c.id, { expectedRev: c.rev });
  // c в queued, зависимости a,b done → цепочка только [c]
  assert.deepStrictEqual(pr.prepareResult.ids, [c.id], JSON.stringify(pr.prepareResult));
});

await ok('prepare: повтор не меняет порядок и не создаёт поколение', async () => {
  const { d } = await buildChain();
  await prepare(d.id, { expectedRev: d.rev });
  const before = await queuedIds();
  const ready = await getTask(d.id);
  const pr = await prepare(d.id, { expectedRev: ready.rev });
  assert.strictEqual(pr.rev, ready.rev, 'повтор не должен менять ревизию');
  assert.strictEqual(pr.prepareResult.changed, false, 'повтор должен быть changed=false');
  assert.deepStrictEqual(pr.prepareResult.ids, before.slice(0, 4));
  const after = await queuedIds();
  assert.deepStrictEqual(after, before, 'повтор не должен менять очередь');
});

await ok('prepare: идемпотентность по idempotencyKey', async () => {
  const { d } = await buildChain();
  const key = 'idem-prepare-' + d.id;
  const r1 = await prepare(d.id, { expectedRev: d.rev, idempotencyKey: key });
  const r2 = await prepare(d.id, { expectedRev: d.rev, idempotencyKey: key });
  assert.deepStrictEqual(r2.prepareResult, r1.prepareResult, 'идемпотентный повтор должен вернуть тот же результат');
});

await ok('prepare: цикл зависимостей — отказ без изменений очереди', async () => {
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

await ok('prepare: отсутствующая зависимость — отказ', async () => {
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

await ok('prepare: зависимость dropped — отказ', async () => {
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

await ok('prepare: зависимость claimed/in-progress — отказ', async () => {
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

await ok('prepare: зависимость адресована другому исполнителю — отказ', async () => {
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

await ok('prepare: stale revision — отказ', async () => {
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

await ok('prepare: цель не в queued — отказ', async () => {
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

await ok('workerMayTake=false: создать в queued — отказ', async () => {
  let threw = false;
  try {
    await createTask({ title: 'nomay', state: 'queued', workerMayTake: false });
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409);
  }
  assert.ok(threw, 'queued с workerMayTake=false должен быть отказом');
});

await ok('workerMayTake=false: перевести в queued — отказ', async () => {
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

await ok('workerMayTake=false: prepare — отказ', async () => {
  const dep = await createTask({ title: 'dep-nomay', workerMayTake: false });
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

await ok('claim проверяет workerMayTake=false — отказ', async () => {
  const t = await createTask({ title: 'claim-nomay', workerMayTake: false });
  let threw = false;
  try {
    await call('POST', ['tasks', t.id, 'claim'], {}, { claimId: 'claim-x', claimTtl: 600000 });
  } catch (e) {
    threw = true;
    assert.strictEqual(e.status, 409);
  }
  assert.ok(threw, 'claim с workerMayTake=false должен быть отказом');
});

await ok('claim проверяет готовность зависимостей — отказ', async () => {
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

await ok('claim готовности зависимостей — успех когда все done', async () => {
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

await ok('prepare: два конкурентных запроса с одной ревизией', async () => {
  const { a, b, c, d } = await buildChain();
  const before = await store.getTask(d.id);
  const results = await Promise.allSettled([
    prepare(d.id, { expectedRev: before.rev }),
    prepare(d.id, { expectedRev: before.rev }),
  ]);
  assert.strictEqual(results.filter((r) => r.status === 'fulfilled').length, 1);
  const rejected = results.find((r) => r.status === 'rejected');
  assert.strictEqual(rejected.reason.status, 409);
  assert.deepStrictEqual((await queuedIds()).slice(0, 4), [a.id, b.id, c.id, d.id]);
});

await ok('prepare: хвост очереди сохраняет порядок и ревизии', async () => {
  const tail1 = await createTask({ title: 'хвост 1', state: 'queued' });
  const tail2 = await createTask({ title: 'хвост 2', state: 'queued' });
  const { d } = await buildChain();
  const before = await queuedIds();
  const pr = await prepare(d.id, { expectedRev: d.rev });
  const chain = new Set(pr.prepareResult.ids);
  assert.deepStrictEqual(
    (await queuedIds()).filter((id) => !chain.has(id)),
    before.filter((id) => !chain.has(id)),
  );
  assert.strictEqual((await getTask(tail1.id)).rev, tail1.rev);
  assert.strictEqual((await getTask(tail2.id)).rev, tail2.rev);
});

await ok('prepare: недоступный проект — полный откат', async () => {
  const dep = await createTask({ title: 'чужой проект', project: 'другой' });
  const target = await createTask({ title: 'цель', dependsOn: [dep.id], state: 'queued' });
  const before = await store.listTasks({ sort: 'queued_at' });
  await assert.rejects(
    () => prepare(target.id, { projects: ['разрешённый'], expectedRev: target.rev }),
    (e) => e.status === 409,
  );
  assert.deepStrictEqual(await store.listTasks({ sort: 'queued_at' }), before);
});

await ok('workerMayTake: обновление сохраняет запрет и разрешение', async () => {
  const t = await createTask({ title: 'переключить допуск' });
  const disabled = await setState(t.id, 'open', t.rev, { workerMayTake: false });
  assert.strictEqual(disabled.workerMayTake, false);
  assert.strictEqual((await getTask(t.id)).workerMayTake, false);
  const enabled = await setState(t.id, 'open', disabled.rev, { workerMayTake: true });
  assert.strictEqual(enabled.workerMayTake, true);
});

console.log(`\n=== ИТОГО: ${passes} пройдено, ${fails} ошибок ===`);
store.close();
fs.rmSync(dataDir, { recursive: true, force: true });
process.exit(fails === 0 ? 0 : 1);
