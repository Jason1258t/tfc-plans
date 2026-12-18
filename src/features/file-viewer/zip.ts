/** Работа с ZIP-архивами через fflate: чтение списка записей и одной записи.
 *
 * Защита от path traversal, ограничения на число/сумму размеров записей и
 * размер одной записи. Вложенный архив (.zip внутри записи) не распаковывается
 * автоматически — только тип 'archive', содержимое не читается без явного
 * запроса пользователя.
 */
import { unzip } from 'fflate';
import type { FileEntry } from './types';
import { MAX_ENTRY_BYTES, MAX_ENTRY_COUNT, MAX_TOTAL_BYTES } from './limits';

function isTraversal(name: string): boolean {
  return name.split('/').includes('..');
}

function isDirectory(name: string): boolean {
  return name.endsWith('/');
}

function mimeType(name: string): string {
  const e = name.split('.').at(-1)?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    avif: 'image/avif',
    ico: 'image/x-icon',
    zip: 'application/zip',
    rar: 'application/x-rar-compressed',
    '7z': 'application/x-7z-compressed',
    gz: 'application/gzip',
    tar: 'application/x-tar',
    txt: 'text/plain',
    md: 'text/markdown',
    markdown: 'text/markdown',
    json: 'application/json',
    xml: 'application/xml',
    html: 'text/html',
    htm: 'text/html',
    svg: 'image/svg+xml',
  };
  return Object.hasOwn(map, e) ? map[e] : 'application/octet-stream';
}

function abortError(): Error {
  return new DOMException('Отменено пользователем.', 'AbortError');
}

/** Список не-папок архива с защитой от path traversal и ограничениями. */
export async function listEntries(data: Uint8Array, { signal }: { signal?: AbortSignal }): Promise<FileEntry[]> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const entries: FileEntry[] = [];
    let total = 0;
    let count = 0;
    let index = 0;
    unzip(
      data,
      {
        filter: (entry) => {
          if (signal?.aborted) return false;
          index++;
          if (isTraversal(entry.name)) return false;
          if (isDirectory(entry.name)) return false;
          count++;
          total += entry.originalSize;
          if (count > MAX_ENTRY_COUNT) {
            throw new Error('Слишком много записей в архиве.');
          }
          if (total > MAX_TOTAL_BYTES) {
            throw new Error('Суммарный размер записей архива слишком велик.');
          }
          entries.push({
            name: entry.name,
            path: entry.name,
            size: entry.originalSize,
            compressedSize: entry.size,
            index: index - 1,
            isDirectory: false,
            type: mimeType(entry.name),
          });
          return false;
        },
      },
      (error) => {
        if (error) return reject(error);
        if (signal?.aborted) return reject(abortError());
        resolve(entries);
      },
    );
  });
}

/** Чтение одной записи с ограничением размера и поддержкой AbortSignal. */
export async function readEntry(
  data: Uint8Array,
  entry: FileEntry,
  { signal }: { signal?: AbortSignal },
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    if (isTraversal(entry.name)) {
      reject(new Error('Небезопасный путь записи.'));
      return;
    }
    if (entry.size > MAX_ENTRY_BYTES) {
      reject(new Error('Файл слишком большой. Скачайте архив целиком.'));
      return;
    }
    let idx = 0;
    unzip(
      data,
      {
        filter: () => {
          const match = idx === entry.index;
          idx++;
          return match;
        },
      },
      (error, files) => {
        if (error) return reject(error);
        if (signal?.aborted) return reject(abortError());
        const bytes = Object.hasOwn(files, entry.name) ? files[entry.name] : undefined;
        if (!bytes || bytes.length !== entry.size) {
          return reject(new Error('Не удалось распаковать файл.'));
        }
        resolve(new Uint8Array(bytes));
      },
    );
  });
}
