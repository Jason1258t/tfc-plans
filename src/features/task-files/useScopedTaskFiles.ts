import { onAuthStateChanged } from 'firebase/auth';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { auth, isPlayer } from '@/shared/api';
import type { Uploader } from '@/lib/uploads';
import { createScopedCloudReadPort, createScopedFileMutations } from './scopedFileCloudSource';
import type { FileSource } from './source';

// Deliberately independent of the leaf selection: adopting npm bytes does not enable this UI guard.
const useCanaryScopes =
  import.meta.env.MODE === 'file-cloud-canary' && import.meta.env.VITE_FILE_CLOUD_CLIENT === 'registry';
const principal = () => (auth ? (auth.currentUser?.uid ?? null) : 'browser-local');
type TaskScope = { kind: 'task' | 'dev-task'; taskId: string };

export function useScopedTaskFiles(
  scope: TaskScope,
  source: FileSource,
  ownerLoaded: boolean,
  author: string,
  upload: Uploader,
): { source: FileSource; upload: Uploader } {
  const [identity, setIdentity] = useState(principal);
  useEffect(() => {
    if (useCanaryScopes && auth) return onAuthStateChanged(auth, () => setIdentity(principal()));
  }, []);
  const snapshot = useRef<{
    scope: TaskScope;
    identity: string;
    source: FileSource;
    author: string;
    upload: Uploader;
    files: { scope: TaskScope; file: FileSource['files'][number] }[];
  } | null>(null);
  useLayoutEffect(() => {
    snapshot.current =
      useCanaryScopes && ownerLoaded && identity
        ? { scope, identity, source, author, upload, files: source.files.map((file) => ({ scope, file })) }
        : null;
    return () => {
      snapshot.current = null;
    };
  });

  if (!useCanaryScopes) return { source, upload };
  const latest = () => {
    const value = snapshot.current;
    return value
      ? {
          ...value,
          // Both existing backends allow signed-in reads; writes keep the live player gate.
          canRead: value.identity === principal(),
          canWrite: isPlayer(),
          upload: (file: File, target: { author: string }, progress: (fraction: number) => void) => {
            if (value.author !== target.author) throw new Error('Вложения этой задачи недоступны');
            return value.upload(file, progress);
          },
          remove: value.source.remove,
        }
      : null;
  };
  function currentRow(file: FileSource['files'][number]) {
    if (!snapshot.current?.files.some((row) => row.file === file)) {
      throw new Error('Вложения этой задачи недоступны');
    }
    return file.id;
  }
  return {
    source: {
      ...source,
      enabled: source.enabled && ownerLoaded,
      files: ownerLoaded ? source.files : [],
      isCurrent(file) {
        try {
          currentRow(file);
          return createScopedCloudReadPort(scope, latest).canRead();
        } catch {
          return false;
        }
      },
      url: async (file) => createScopedCloudReadPort(scope, latest).url(currentRow(file)),
      download: async (file) => createScopedCloudReadPort(scope, latest).download(currentRow(file)),
      remove: async (file) => createScopedFileMutations(scope, latest).remove(file),
    },
    upload: async (file, progress) => createScopedFileMutations(scope, latest).upload(file, progress),
  };
}
