import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createScopedCloudReadPort,
  type ScopedFileSnapshot,
} from '../../src/features/task-files/scopedFileCloudSource.ts';

const scope = { kind: 'task', taskId: '42' } as const;
const devScope = { kind: 'dev-task', taskId: '42' } as const;
const file = {
  id: 'opaque-file-id',
  name: 'synthetic.md',
  type: 'text/markdown',
  size: 12,
  createdAt: 123,
  author: 'synthetic-author',
  sha256: 'synthetic-hash',
  revision: 'r1',
};

function setup() {
  const calls: unknown[] = [];
  let snapshot: ScopedFileSnapshot<typeof file> | null = {
    scope,
    canRead: true,
    source: {
      enabled: true,
      maxSize: 64,
      async url(received) {
        calls.push(['url', received]);
        return 'blob:synthetic';
      },
      async download(received) {
        calls.push(['download', received]);
      },
    },
    files: [{ scope, file }],
  };
  return {
    calls,
    set: (value: typeof snapshot) => (snapshot = value),
    current: () => snapshot!,
    port: createScopedCloudReadPort(scope, () => snapshot),
  };
}

test('lists scoped metadata and delegates using the original object; never supplies upload/remove', async () => {
  const { port, calls } = setup();
  const { revision: _revision, ...expected } = file;
  assert.equal(port.canRead(), true);
  assert.equal(port.maxFileSize, 64);
  assert.deepEqual(await port.list(), [expected]);
  assert.deepEqual(await port.get(file.id), expected);
  assert.equal(await port.url(file.id), 'blob:synthetic');
  await port.download(file.id);
  assert.deepEqual(calls, [
    ['url', file],
    ['download', file],
  ]);
  assert.equal((calls[0] as unknown[])[1], file);
  assert.equal('upload' in port, false);
  assert.equal('remove' in port, false);
});

test('rejects unknown id and reevaluates permissions and the list for subsequent operations', async () => {
  const { port, set, current, calls } = setup();
  assert.equal(await port.get('unknown'), null);
  await assert.rejects(port.download('unknown'), /недоступны/);
  set({ ...current(), canRead: false });
  assert.equal(port.canRead(), false);
  assert.deepEqual(await port.list(), []);
  assert.equal(await port.get(file.id), null);
  await assert.rejects(port.url(file.id), /недоступны/);
  set({ ...current(), canRead: true, files: [] });
  assert.equal(port.canRead(), true);
  await assert.rejects(port.download(file.id), /недоступны/);
  assert.deepEqual(calls, []);
});

test('fails closed on wrong namespace, wrong task, mixed rows, duplicate id, disabled source, or load error', async () => {
  const { port, set, current, calls } = setup();
  const base = current();
  const otherTask = { ...scope, taskId: '99' };
  const invalid = [
    null,
    { ...base, scope: devScope },
    { ...base, scope: otherTask },
    { ...base, files: [...base.files, { scope: devScope, file: { ...file, id: 'wrong-row' } }] },
    { ...base, files: [...base.files, ...base.files] },
    { ...base, source: { ...base.source, enabled: false } },
    { ...base, source: { ...base.source, error: 'failed to load' } },
  ];
  for (const value of invalid) {
    set(value);
    assert.deepEqual(await port.list(), []);
    assert.equal(await port.get(file.id), null);
    await assert.rejects(port.url(file.id), /недоступны/);
  }
  assert.deepEqual(calls, []);
});

test('empty scope is not a wildcard', () => {
  assert.throws(() => createScopedCloudReadPort({ ...scope, taskId: ' ' }, () => null), /недоступны/);
});

test('docs and report sources are distinct; report read requires exact task, report and row id', async () => {
  const { current, calls } = setup();
  const base = current();
  const docs = { kind: 'docs' } as const;
  const report = { kind: 'report', taskId: '42', reportId: file.id } as const;
  const wrongReport = { ...report, taskId: '41' };
  const siblingReport = { ...report, reportId: 'sibling-report' };
  let snapshot: ScopedFileSnapshot<typeof file> = { ...base, scope: docs, files: [{ scope: docs, file }] };
  const docsPort = createScopedCloudReadPort(docs, () => snapshot);
  const reportPort = createScopedCloudReadPort(report, () => snapshot);
  assert.ok(docsPort.canRead());
  assert.deepEqual(await reportPort.list(), []);
  snapshot = { ...base, scope: report, files: [{ scope: wrongReport, file }] };
  assert.deepEqual(await reportPort.list(), []);
  snapshot = { ...base, scope: report, files: [{ scope: siblingReport, file }] };
  assert.deepEqual(await reportPort.list(), []);
  snapshot = { ...base, scope: report, files: [{ scope: report, file: { ...file, id: 'foreign-row' } }] };
  assert.deepEqual(await reportPort.list(), []);
  assert.equal(calls.length, 0);
  snapshot = { ...base, scope: report, files: [{ scope: report, file }] };
  assert.equal(await reportPort.url(file.id), 'blob:synthetic');
  assert.deepEqual(await docsPort.list(), []);
  assert.equal((calls[0] as unknown[])[1], file);
});

test('rejects a late URL after logout or the row losing permission', async () => {
  const { current, set, port } = setup();
  const before = current();
  let resolve!: (url: string) => void;
  set({
    ...before,
    source: {
      ...before.source,
      url: () =>
        new Promise((ok) => {
          resolve = ok;
        }),
    },
  });
  const launched = port.url(file.id);
  set(null);
  resolve('blob:stale-fixture');
  await assert.rejects(launched, /недоступны/);
});
