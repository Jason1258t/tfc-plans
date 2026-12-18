import type { Firestore } from 'firebase/firestore';
import { createFileStore, type FileStoreConfig } from 'firestore-files';
import type { FileAdapter, StoredFile } from '@tfc/core/fileAccess';
import { createFileAccess } from './implementation';
import { saveInBrowser } from './save';

/** Реализация на пакете firestore-files: метаданные в {collection}/{id}, содержимое в {collection}/{id}/chunks/{n} */
export function firestoreAdapter<M extends object>(
  db: Firestore,
  config: FileStoreConfig,
  ready: () => Promise<unknown>,
): FileAdapter<M> {
  const store = createFileStore<M>(db, config, { ready });
  const access = createFileAccess<M>({
    kind: 'firestore',
    maxFileSize: store.config.maxFileSize,
    save: saveInBrowser,
    upload: (data, { meta, name, type, onProgress, signal }) =>
      store.upload(data, { meta, name, type, onProgress, signal }),
    get: (id) => store.get(id),
    read: (f) => store.read(f as StoredFile<M> & { chunks: number; complete: boolean }),
    remove: (f) => store.remove(f as StoredFile<M> & { chunks: number; complete: boolean }),
  });
  return {
    ...access,
    release(id) {
      access.release(id);
      store.release(id);
    },
    subscribe: (onNext, onError) => store.subscribe([], onNext, onError),
  };
}
