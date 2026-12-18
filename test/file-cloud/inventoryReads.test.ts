import assert from 'node:assert/strict';
import test from 'node:test';
import {
  readCurrentFile,
  resolveInventoryFile,
  resolveReportFile,
} from '../../src/features/task-files/inventoryReads.ts';

const task = { id: 'a', taskId: 'player:7', name: 'scope.txt', author: 'op', rev: 3 };
const document = { ...task, id: 'b', taskId: null };
const report = { ...task, id: 'c', name: 'archive.report.zip' };
const isReport = (file: typeof task) => file.name.endsWith('.report.zip');

test('inventory preserves original metadata for unrelated owners and never launders reports as docs', () => {
  const rows = [task, document, report];
  const visible = (file: typeof task) => !isReport(file);
  assert.equal(resolveInventoryFile(rows, task, visible), task);
  assert.equal(resolveInventoryFile(rows, document, visible), document);
  assert.throws(() => resolveInventoryFile(rows, report, visible));
  assert.throws(() => resolveInventoryFile(rows, { ...task, taskId: null }, visible));
  assert.throws(() => resolveInventoryFile([...rows, { ...task }], task, visible));
});

test('portal requires fresh exact owner plus exactly one report-format record', () => {
  assert.equal(resolveReportFile(7, 7, report.id, [task, report], isReport), report);
  assert.throws(() => resolveReportFile(7, 8, report.id, [report], isReport));
  assert.throws(() => resolveReportFile(7, 7, task.id, [task], isReport));
  assert.throws(() => resolveReportFile(7, 7, report.id, [report, { ...task, id: report.id }], isReport));
});

test('read does not return bytes after removal or current-session revocation', async () => {
  let rows = [task];
  let allowed = true;
  const current = () => resolveInventoryFile(rows, task, () => allowed);
  const bytes = new Uint8Array([33, 42]);
  assert.equal(await readCurrentFile(current, async () => bytes), bytes);
  await assert.rejects(
    readCurrentFile(current, async () => {
      allowed = false;
      return bytes;
    }),
  );
  allowed = true;
  await assert.rejects(
    readCurrentFile(current, async () => {
      rows = [];
      return bytes;
    }),
  );
});
