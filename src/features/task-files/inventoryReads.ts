type FileIdentity = { id: string };
const unavailable = () => new Error('Файл недоступен или больше не входит в этот список.');

function select<T extends FileIdentity>(rows: readonly T[], id: string) {
  const match = rows.filter((row) => row.id === id);
  return match.length === 1 ? match[0] : undefined;
}

/** The inventory is a union of genuine owners, not a way to reassign every row to docs. */
export function resolveInventoryFile<T extends FileIdentity>(
  rows: readonly T[],
  file: T,
  canUse: (file: T) => boolean,
): T {
  const current = select(rows, file.id);
  if (current !== file || !canUse(current)) throw unavailable();
  return current;
}

/** A report ZIP belongs to exactly one freshly loaded dev card. */
export function resolveReportFile<T extends FileIdentity>(
  requestedTaskId: number,
  loadedTaskId: number,
  reportId: string,
  rows: readonly T[],
  isReport: (file: T) => boolean,
): T {
  const file = select(rows, reportId);
  if (requestedTaskId !== loadedTaskId || !file || !isReport(file)) throw unavailable();
  return file;
}

export async function readCurrentFile<T, Result>(
  current: () => T,
  read: (file: T) => Promise<Result>,
): Promise<Result> {
  const before = current();
  const result = await read(before);
  if (before !== current()) throw unavailable();
  return result;
}
