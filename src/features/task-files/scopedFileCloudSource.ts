import type { FileRecord, StorageAdapter } from '@tfc/core/fileCloud';
import type { FileSource, TaskFile } from './source';

export type FileCloudScope =
  | { kind: 'task' | 'dev-task'; taskId: string }
  | { kind: 'docs' }
  | { kind: 'report'; taskId: string; reportId: string };

type SourceFile = TaskFile & { sha256?: string };
type ReadOperations<T extends SourceFile> = Pick<FileSource, 'enabled' | 'error' | 'maxSize'> & {
  url(file: T): Promise<string>;
  download(file: T): Promise<void>;
};

/** The consumer must supply scope from the existing authorized owner of each row. */
export interface ScopedFileSnapshot<T extends SourceFile> {
  scope: FileCloudScope;
  /** Existing consumer's read permission, not merely storage availability. */
  canRead: boolean;
  source: ReadOperations<T>;
  files: readonly { scope: FileCloudScope; file: T }[];
}

export type ScopedCloudReadPort = Pick<StorageAdapter, 'maxFileSize' | 'canRead' | 'url' | 'download'> & {
  list(): Promise<Array<FileRecord & { author: string }>>;
  get(id: string): Promise<(FileRecord & { author: string }) | null>;
};

function sameScope(left: FileCloudScope, right: FileCloudScope): boolean {
  if (left.kind === 'docs') return right.kind === 'docs';
  if (left.kind === 'report')
    return right.kind === 'report' && left.taskId === right.taskId && left.reportId === right.reportId;
  return right.kind === left.kind && right.taskId === left.taskId;
}

const unavailable = () => new Error('Вложения этой задачи недоступны');

function metadata({ id, name, size, type, createdAt, author, sha256 }: SourceFile): FileRecord & { author: string } {
  return { id, name, size, type, createdAt, author, ...(sha256 === undefined ? {} : { sha256 }) };
}

/**
 * Read-only bridge for a future #916 canary; no caller or production routes are switched.
 * Resolve the current authorized snapshot on every call; never open unscoped StorageAdapter.list().
 * URL/download still run through the original source and receive its original metadata.
 */
export function createScopedCloudReadPort<T extends SourceFile>(
  requestedScope: FileCloudScope,
  readSnapshot: () => ScopedFileSnapshot<T> | null,
): ScopedCloudReadPort {
  const scope = { ...requestedScope };
  if (scope.kind !== 'docs' && !scope.taskId.trim()) throw unavailable();
  if (scope.kind === 'report' && !scope.reportId.trim()) throw unavailable();

  function current() {
    const snapshot = readSnapshot();
    if (
      !snapshot ||
      !sameScope(scope, snapshot.scope) ||
      !snapshot.canRead ||
      !snapshot.source.enabled ||
      snapshot.source.error
    ) {
      return null;
    }
    const files = new Map<string, T>();
    for (const row of snapshot.files) {
      // Mistakenly unfiltered or ambiguous metadata must not become a broader capability.
      if (
        !sameScope(scope, row.scope) ||
        !row.file.id ||
        files.has(row.file.id) ||
        (scope.kind === 'report' && row.file.id !== scope.reportId)
      )
        return null;
      files.set(row.file.id, row.file);
    }
    return { source: snapshot.source, files };
  }

  function lookup(id: string) {
    const state = current();
    const file = state?.files.get(id);
    if (!file || !state) throw unavailable();
    return { source: state.source, file };
  }

  return {
    get maxFileSize() {
      return current()?.source.maxSize;
    },
    canRead: () => current() !== null,
    async list() {
      const state = current();
      return state ? Array.from(state.files.values(), metadata) : [];
    },
    async get(id) {
      const file = current()?.files.get(id);
      return file ? metadata(file) : null;
    },
    async url(id) {
      const { source, file } = lookup(id);
      const url = await source.url(file);
      // A late byte/URL read does not expose a record removed or denied during that read.
      if (current()?.files.get(id) !== file) throw unavailable();
      return url;
    },
    async download(id) {
      const { source, file } = lookup(id);
      return source.download(file);
    },
  };
}
