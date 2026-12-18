import { onAuthStateChanged } from 'firebase/auth';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { scopedFileUiEnabled } from '@/entities/file';
import { auth, isPlayer } from '@/shared/api';
import type { Uploader } from '@/lib/uploads';
import { createScopedCloudReadPort, createScopedFileMutations } from './scopedFileCloudSource';
import type { FileSource, TaskFile } from './source';

const principal = () => (auth ? (auth.currentUser?.uid ?? null) : 'browser-local');
type TaskScope = { kind: 'task' | 'dev-task'; taskId: string };

export function useScopedTaskFiles(
  scope: TaskScope,
  source: FileSource,
  ownerLoaded: boolean,
  author: string,
  upload: Uploader,
): { source: FileSource; upload: Uploader } {
  const [session, setSession] = useState(() => ({ uid: principal() }));
  useEffect(() => {
    if (scopedFileUiEnabled && auth) {
      return onAuthStateChanged(auth, () => {
        const uid = principal();
        setSession((previous) => (previous.uid === uid ? previous : { uid }));
      });
    }
  }, []);
  const snapshot = useRef<{
    scope: TaskScope;
    session: typeof session;
    source: FileSource;
    author: string;
    upload: Uploader;
    files: { scope: TaskScope; file: TaskFile }[];
  } | null>(null);
  useLayoutEffect(() => {
    snapshot.current =
      scopedFileUiEnabled && ownerLoaded && session.uid
        ? { scope, session, source, author, upload, files: source.files.map((file) => ({ scope, file })) }
        : null;
  });
  useLayoutEffect(
    () => () => {
      snapshot.current = null;
    },
    [],
  );

  const { kind, taskId } = scope;
  const latest = useCallback(() => {
    const value = snapshot.current;
    if (!session.uid || value?.session !== session || value.session.uid !== principal()) return null;
    return {
      ...value,
      canRead: true,
      canWrite: isPlayer(),
      upload: (file: File, target: { author: string }, progress: (fraction: number) => void) => {
        if (value.author !== target.author) throw new Error('Вложения этой задачи недоступны');
        return value.upload(file, progress);
      },
      remove: value.source.remove,
    };
  }, [session]);
  // Bind action identity to owner/session, not an array identity from SSE.
  const isCurrent = useCallback(
    (file: TaskFile) => createScopedCloudReadPort({ kind, taskId }, latest).hasRecord(file),
    [kind, latest, taskId],
  );
  const url = useCallback(
    async (file: TaskFile) => createScopedCloudReadPort({ kind, taskId }, latest).urlFor(file),
    [kind, latest, taskId],
  );
  const download = useCallback(
    async (file: TaskFile) => createScopedCloudReadPort({ kind, taskId }, latest).downloadFor(file),
    [kind, latest, taskId],
  );
  const remove = useCallback(
    async (file: TaskFile) => createScopedFileMutations({ kind, taskId }, latest).remove(file),
    [kind, latest, taskId],
  );
  const send = useCallback(
    async (file: File, progress: (fraction: number) => void) =>
      createScopedFileMutations({ kind, taskId }, latest).upload(file, progress),
    [kind, latest, taskId],
  );

  if (!scopedFileUiEnabled) return { source, upload };
  return {
    source: {
      ...source,
      enabled: source.enabled && ownerLoaded && !!session.uid,
      files: ownerLoaded && session.uid ? source.files : [],
      isCurrent,
      url,
      download,
      remove,
    },
    upload: send,
  };
}
