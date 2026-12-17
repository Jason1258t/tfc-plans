/**
 * Адаптер между контрактом файлового облака (StorageAdapter) и TFC FileSource.
 * Импортирует @tfc/core/fileCloud (общий контракт без TFC) и ./source (TFC FileSource).
 * Пока не подключено к существующему коду сайта — только структура адаптера.
 */

import type { FileRecord, StorageAdapter, UploadOptions } from '@tfc/core/fileCloud';
import type { FileSource, TaskFile } from './source';

/**
 * Адаптер: StorageAdapter → FileSource.
 * taskId — фильтрация файлов по задаче, остаётся на стороне TFC (не в контракте).
 * taskId/author не попадают в FileRecord — они добавляются адаптером TFC при необходимости.
 */
export function storageAdapterToFileSource(adapter: StorageAdapter, _taskId?: string): FileSource {
  return {
    enabled: adapter.canRead(),
    files: [], // заполняется через adapter.list() + фильтрацию по taskId на стороне TFC
    error: null,
    maxSize: adapter.maxFileSize ?? 0,
    url: async (f: TaskFile) => adapter.url(f.id),
    download: async (f: TaskFile) => adapter.download(f.id),
    remove: async (f: TaskFile) => adapter.remove(f.id),
  };
}

/** @deprecated Используйте storageAdapterToFileSource. Оставлено для обратной совместимости. */
export const fileSourceFromStorage = storageAdapterToFileSource;

/** Загрузка через StorageAdapter с TFC-метаданными (taskId, author) на стороне адаптера. */
export function uploadToStorage(
  adapter: StorageAdapter,
  file: File,
  _opts: { taskId: string | null; author: string },
): Promise<FileRecord> {
  return adapter.upload(file, {
    name: file.name,
    type: file.type,
  } as UploadOptions);
}

/**
 * Пример: как useStoreSource можно переделать на StorageAdapter без дублирования
 * логики preview/gallery/attachments.
 *
 * const storeAdapter: StorageAdapter = ...; // Firestore/память/сервер
 * const source = storageAdapterToFileSource(storeAdapter, taskId);
 *
 * Тогда FilePreviewPure/GalleryPure/AttachmentsPure/TaskFilesPure получают один
 * StorageAdapter и реализуют preview/галерею/вложения в одном экземпляре. TFC
 * FileSource остаётся лишь обёрткой над StorageAdapter, а не дублированием.
 */
