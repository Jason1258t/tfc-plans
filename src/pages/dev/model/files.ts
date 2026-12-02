import { httpFileAccess } from '@/entities/file';
import type { FileSource } from '@/features/task-files';
import { BASE, DevError, headers, type DevFile } from './api';

/** Связи с задачей и журнал остаются на /dev; содержимое обслуживает общий интерфейс медиа. */
export const DEV_FILE_MAX = 50 * 1024 * 1024;

const access = httpFileAccess<{ task: number; author: string }>({
  baseUrl: BASE,
  maxFileSize: DEV_FILE_MAX,
  headers,
  recordPath: (id) => `/dev/files/${id}`,
  uploadPath: ({ task }) => `/dev/tasks/${task}/files`,
  uploadHeaders: ({ author }) => ({ 'X-File-By': encodeURIComponent(author) }),
  decodeRecord: (body) => (body as { file: DevFile }).file,
  error: (message, status) => new DevError(`Вложения: ${message}`, status),
});

export function uploadDevFile(task: number, file: File, by: string, onProgress?: (f: number) => void) {
  return access.upload(file, { meta: { task, author: by }, onProgress }) as Promise<DevFile>;
}

export const readDevFile = access.read;
export const downloadDevFile = access.download;

/** Список уже пришёл вместе с задачей — отдельной глобальной подписки нет. */
export function devFileSource(files: DevFile[], by: string, onChanged: () => void): FileSource {
  return {
    enabled: true,
    files,
    maxSize: access.maxFileSize,
    url: access.objectUrl,
    download: access.download,
    remove: (file) => access.remove(file, { by }).then(onChanged),
  };
}
