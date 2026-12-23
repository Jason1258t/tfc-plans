import { it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorkspaceAuditPanel } from '../../src/pages/dev/ui/WorkspaceAuditPanel/WorkspaceAuditPanel';
import type { WorkerSnapshot } from '../../src/pages/dev/model/api';
const fixture = {
  schemaVersion: 1,
  archive: {
    source: 'archive-owner',
    status: 'quarantined',
    observedAt: 100,
    operationId: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    sha256: 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
    archiveId: 'da2cbdff-78cb-4cc9-bdf9-853d6babb476',
    queueId: 'da2cbdff-78cb-4cc9-bdf9-853d6babb475',
    queueGeneration: 7,
    attemptNumber: 1,
    project: 'demo',
  },
  repair: {
    source: 'repair-owner',
    status: 'applied',
    observedAt: 100,
    operationId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    sha256: 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
    tool: 'fixture',
  },
};
const view = (workspace: unknown) =>
  renderToStaticMarkup(<WorkspaceAuditPanel now={300} snapshot={{ publishedAt: 200, workspace } as WorkerSnapshot} />);
it('Сохраняет время и идентификаторы владельцев, исключает произвольный текст', () => {
  const html = view({ ...fixture, repair: { ...fixture.repair, reason: 'secret' } });
  expect(html).toContain('Ремонт выполнен');
  expect(html).toContain('перенесена в карантин');
  expect(html).toContain(fixture.archive.queueId);
  expect(html).toContain(fixture.repair.operationId);
  expect(html).not.toContain('secret');
  expect(view({ ...fixture, archive: { ...fixture.archive, status: 'restored' } })).toContain('копия восстановлена');
  expect(view({ ...fixture, repair: { ...fixture.repair, status: 'failed' } })).toContain('Ошибка ремонта');
});
it('Отклоняет чужую, повреждённую или будущую запись независимо от второй секции', () => {
  for (const bad of [
    { source: 'repair-owner' },
    { observedAt: 201 },
    { attemptNumber: 0 },
    { sha256: 'token' },
    { status: 'done' },
    { queueId: 'wrong' },
  ]) {
    const html = view({ ...fixture, archive: { ...fixture.archive, ...bad } });
    expect(html).not.toContain(fixture.archive.archiveId);
    expect(html).toContain('Ремонт выполнен');
  }
  expect(view({ schemaVersion: 1 })).not.toContain('Квитанция операции');
  expect(view({ ...fixture, repair: { ...fixture.repair, tool: '../secret' } })).not.toContain('Ремонт выполнен');
});
