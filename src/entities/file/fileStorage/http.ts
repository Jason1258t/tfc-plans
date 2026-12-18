import type { FileAccess, StoredFile } from '@tfc/core/fileAccess';
import { createFileAccess, sha256Hex } from './implementation';
import { saveInBrowser } from './save';

export interface HttpFileOptions<M extends object> {
  baseUrl: string;
  maxFileSize: number;
  headers(): Promise<Record<string, string>>;
  /** По умолчанию /files/:id; домен может дать /dev/files/:id или /reports/:id. */
  recordPath?: (id: string) => string;
  uploadPath?: (meta: M) => string;
  uploadHeaders?: (meta: M) => Record<string, string>;
  decodeRecord?: (body: unknown) => StoredFile<M>;
  error?: (message: string, status: number) => Error;
}

/** HTTP-реализация общего доступа: различаются адреса и конверт ответа, а не работа с содержимым. */
export function httpFileAccess<M extends object>(opts: HttpFileOptions<M>): FileAccess<M> {
  const base = opts.baseUrl.replace(/\/+$/, '');
  const recordPath = opts.recordPath ?? ((id: string) => `/files/${id}`);
  const decode = opts.decodeRecord ?? ((body: unknown) => body as StoredFile<M>);
  const error = opts.error ?? ((message: string) => new Error(`Сервер файлов: ${message}`));

  async function response(path: string, method = 'GET', extra?: Record<string, string>) {
    const res = await fetch(`${base}${path}`, { method, headers: { ...(await opts.headers()), ...extra } });
    if (!res.ok && res.status !== 404) {
      const body = await res.json().catch(() => ({}));
      throw error(body.error ?? `${res.status} ${res.statusText}`, res.status);
    }
    return res;
  }

  return createFileAccess<M>({
    kind: 'server',
    maxFileSize: opts.maxFileSize,
    save: saveInBrowser,
    async get(id) {
      const res = await response(recordPath(encodeURIComponent(id)));
      return res.status === 404 ? null : decode(await res.json());
    },
    async read(file) {
      const res = await response(`${recordPath(encodeURIComponent(file.id))}/content`);
      if (res.status === 404) throw error(`Файл ${file.id} не найден`, 404);
      return new Blob([await res.arrayBuffer()], { type: file.type });
    },
    async remove(file, options) {
      const id = typeof file === 'string' ? file : file.id;
      await response(
        recordPath(encodeURIComponent(id)),
        'DELETE',
        options?.by ? { 'X-File-By': encodeURIComponent(options.by) } : undefined,
      );
    },
    async upload(data, { meta, name, type, onProgress, signal }) {
      const h = {
        ...(await opts.headers()),
        'Content-Type': type || data.type || 'application/octet-stream',
        'X-File-Name': encodeURIComponent(name ?? (data instanceof File ? data.name : 'file')),
        'X-File-Sha256': await sha256Hex(data),
        ...(opts.uploadHeaders?.(meta) ?? { 'X-File-Meta': encodeURIComponent(JSON.stringify(meta)) }),
      };
      if (signal?.aborted) throw error('Загрузка отменена', 0);
      return new Promise<StoredFile<M>>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        const abort = () => xhr.abort();
        const cleanup = () => signal?.removeEventListener('abort', abort);
        xhr.open('POST', `${base}${opts.uploadPath?.(meta) ?? '/files'}`);
        for (const [key, value] of Object.entries(h)) xhr.setRequestHeader(key, value);
        xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
        xhr.onload = () => {
          cleanup();
          try {
            const body = JSON.parse(xhr.responseText);
            if (xhr.status < 200 || xhr.status >= 300)
              reject(error(body.error ?? `${xhr.status} ${xhr.statusText}`, xhr.status));
            else resolve(decode(body));
          } catch {
            reject(error('Сервер вернул неверный ответ', xhr.status));
          }
        };
        xhr.onerror = () => {
          cleanup();
          reject(error('Сервер недоступен', 0));
        };
        xhr.onabort = () => {
          cleanup();
          reject(error('Загрузка отменена', 0));
        };
        signal?.addEventListener('abort', abort, { once: true });
        xhr.send(data);
      });
    },
  });
}
