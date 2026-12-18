import type { FileRecord, StorageAdapter } from '@tfc/core/fileCloud';
import type { FileSource, TaskFile } from './source';
import { sameFileRecord } from '../../shared/lib/fileRecordIdentity.ts';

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
  hasRecord(file: SourceFile): boolean;
  urlFor(file: SourceFile): Promise<string>;
  downloadFor(file: SourceFile): Promise<void>;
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
 * Read-only scoped port used by the #916 canary; production routes are not switched.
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

  function lookup(requested: string | SourceFile) {
    const id = typeof requested === 'string' ? requested : requested.id;
    const state = current();
    const file = state?.files.get(id);
    if (!file || !state || (typeof requested !== 'string' && !sameFileRecord(requested, file))) throw unavailable();
    return { source: state.source, file };
  }

  async function urlFor(requested: string | SourceFile) {
    const { source, file } = lookup(requested);
    const url = await source.url(file);
    // Reconcile equivalent refreshes, but never let removed, replaced or deauthorised rows escape.
    if (!sameFileRecord(file, current()?.files.get(file.id))) throw unavailable();
    return url;
  }

  async function downloadFor(requested: string | SourceFile) {
    const { source, file } = lookup(requested);
    return source.download(file);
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
    hasRecord: (file) => sameFileRecord(file, current()?.files.get(file.id)),
    url: urlFor,
    urlFor,
    download: downloadFor,
    downloadFor,
  };
}

type ActiveScope = Exclude<FileCloudScope, { kind: 'report' }>;
// Report portals remain read-only. Write targets come from the already loaded owner, not the file picker.
export type ScopedUploadTarget = ActiveScope & { author: string };

export function createScopedFileMutations<T extends SourceFile, Result>(
  scope: ActiveScope,
  snapshot: () =>
    | (ScopedFileSnapshot<T> & {
        author: string;
        canWrite: boolean;
        upload(file: File, target: ScopedUploadTarget, progress: (fraction: number) => void): Promise<Result>;
        remove(file: T): Promise<void>;
      })
    | null,
) {
  function current() {
    const state = snapshot();
    if (!state?.canWrite || !state.author.trim() || !createScopedCloudReadPort(scope, () => state).canRead()) {
      throw unavailable();
    }
    return state;
  }
  return {
    async upload(file: File, progress: (fraction: number) => void) {
      const state = current();
      if (file.size > state.source.maxSize) throw unavailable();
      return state.upload(file, { ...scope, author: state.author }, progress);
    },
    async remove(file: TaskFile) {
      const state = current();
      // Require original metadata, not merely a matching ID; a refreshed/replaced record must be reopened.
      const row = state.files.find((row) => row.file === file);
      if (!row) throw unavailable();
      return state.remove(row.file);
    },
  };
}
