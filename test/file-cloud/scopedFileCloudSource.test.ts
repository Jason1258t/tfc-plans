import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createScopedCloudReadPort,
  createScopedFileMutations,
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

test('scoped writes keep actor, authoritative scope, returned revision and original remove record', async () => {
  const { current, calls } = setup();
  const base = {
    ...current(),
    author: 'current-player',
    canWrite: true,
    upload: async (blob: File, target: unknown, progress: (fraction: number) => void) => {
      progress(1);
      calls.push(['upload', blob, target]);
      return file;
    },
    remove: async (row: typeof file) => {
      calls.push(['remove', row]);
    },
  };
  let snapshot: typeof base | null = base;
  const port = createScopedFileMutations(scope, () => snapshot);
  const bytes = new File(['ok'], 'fixed.txt');
  const progress: number[] = [];
  const onProgress = (value: number) => progress.push(value);
  assert.equal(await port.upload(bytes, onProgress), file);
  assert.deepEqual(progress, [1]);
  await port.remove(file);
  assert.deepEqual(calls, [
    ['upload', bytes, { ...scope, author: 'current-player' }],
    ['remove', file],
  ]);
  await assert.rejects(port.remove({ ...file }));
  await assert.rejects(port.upload(new File([new Uint8Array(base.source.maxSize + 1)], 'big.txt'), onProgress));
  snapshot = { ...base, canWrite: false };
  await assert.rejects(port.upload(bytes, onProgress));
  await assert.rejects(port.remove(file));
  snapshot = { ...base, files: [{ scope: devScope, file }] };
  await assert.rejects(port.upload(bytes, onProgress));
  snapshot = { ...base, files: [{ scope, file: { ...file, revision: 'r2' } }] };
  await assert.rejects(port.remove(file));
  snapshot = null;
  await assert.rejects(port.upload(bytes, onProgress));
  assert.equal(calls.length, 2);
});

test('a same-scope refresh reconciles equivalent authoritative JSON and delegates the latest row', async () => {
  const { current, set, port, calls } = setup();
  const base = current();
  const equivalent = JSON.parse(JSON.stringify(file)) as typeof file;
  assert.notEqual(equivalent, file);
  set({ ...base, files: [{ scope, file: equivalent }] });
  assert.equal(port.hasRecord(file), true);
  assert.equal(await port.urlFor(file), 'blob:synthetic');
  await port.downloadFor(file);
  assert.equal((calls[0] as unknown[])[1], equivalent);
  assert.equal((calls[1] as unknown[])[1], equivalent);
});

test('same id does not permit a different immutable revision, author, digest, owner or duplicate', async () => {
  const { current, set, port, calls } = setup();
  const base = current();
  for (const refreshed of [
    { ...file, revision: 'r2' },
    { ...file, author: 'different-author' },
    { ...file, sha256: 'different-hash' },
    { ...file, createdAt: 124 },
  ]) {
    set({ ...base, files: [{ scope, file: refreshed }] });
    assert.equal(port.hasRecord(file), false);
    await assert.rejects(port.urlFor(file));
    await assert.rejects(port.downloadFor(file));
  }
  set({ ...base, files: [{ scope: devScope, file: { ...file } }] });
  await assert.rejects(port.urlFor(file));
  set({
    ...base,
    files: [
      { scope, file },
      { scope, file: { ...file } },
    ],
  });
  await assert.rejects(port.urlFor(file));
  assert.deepEqual(calls, []);
});

test('equivalent SSE is allowed across an in-flight read but revised or deauthorised rows are refused', async () => {
  for (const what of ['equivalent', 'revoked', 'changed'] as const) {
    const { current, set, port } = setup();
    const base = current();
    let finish!: (url: string) => void;
    set({
      ...base,
      source: {
        ...base.source,
        url: () =>
          new Promise((ok) => {
            finish = ok;
          }),
      },
    });
    const launched = port.urlFor(file);
    const refreshed = { ...file, revision: what === 'changed' ? 'r2' : 'r1' };
    set({ ...current(), canRead: what !== 'revoked', files: [{ scope, file: refreshed }] });
    finish('blob:fixture');
    if (what === 'equivalent') assert.equal(await launched, 'blob:fixture');
    else await assert.rejects(launched);
  }
});
