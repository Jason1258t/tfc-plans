/**
 * Общий доступ к файлам: контракт, кеш содержимого и сверка целостности. Модуль общий для сайта и Node
 * (dev #438, #448): сайт читает медиа через него, smoke-инструмент проверяет тот же код без браузера.
 */

/** Одинаковые метаданные содержимого для любого хранилища; связи с задачами и отчётами добавляет владелец. */
export interface FileRecord {
  id: string;
  name: string;
  size: number;
  type: string;
  /** мс с 1970 */
  createdAt: number;
  /** hex; по нему сверяется содержимое при чтении */
  sha256?: string;
}

export type StoredFile<M extends object> = FileRecord & M;

export interface UploadOptions<M extends object> {
  meta: M;
  name?: string;
  type?: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/** Доступ к медиа; способ получения списка остаётся у задачи, отчёта или библиотеки. */
export interface FileAccess<M extends object> {
  readonly kind: 'firestore' | 'server';
  readonly maxFileSize: number;
  upload(data: Blob, opts: UploadOptions<M>): Promise<StoredFile<M>>;
  get(id: string): Promise<StoredFile<M> | null>;
  read(file: FileRecord | string): Promise<Blob>;
  objectUrl(file: FileRecord | string): Promise<string>;
  release(id: string): void;
  download(file: FileRecord | string): Promise<void>;
  remove(file: FileRecord | string, opts?: { by?: string }): Promise<void>;
}

/** Библиотека файлов сайта дополнительно подписывается на список. */
export interface FileAdapter<M extends object> extends FileAccess<M> {
  subscribe(onNext: (files: StoredFile<M>[]) => void, onError?: (e: Error) => void): () => void;
}

export const sha256Hex = async (blob: Blob) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

/** Транспорт хранилища: знает только свой API, а кеш и сверка целостности — общие. */
export interface FileTransport<M extends object> {
  kind: 'firestore' | 'server';
  maxFileSize: number;
  get(id: string): Promise<StoredFile<M> | null>;
  upload(data: Blob, opts: UploadOptions<M>): Promise<StoredFile<M>>;
  remove(file: FileRecord | string, opts?: { by?: string }): Promise<void>;
  read(file: FileRecord): Promise<Blob>;
  /** Куда положить скачанный файл; без обработчика download() ошибётся. */
  save?(blob: Blob, name: string): void | Promise<void>;
  /** Предел кеша содержимого, Б (по умолчанию 64 МиБ). */
  cacheBytes?: number;
}

/** Общие проверка целостности, кеш содержимого, object URL и скачивание; транспорт знает только своё API. */
export function createFileAccess<M extends object>(transport: FileTransport<M>): FileAccess<M> {
  const blobs = new Map<string, { promise: Promise<Blob>; size: number }>();
  const urls = new Map<string, Promise<string>>();
  const limit = transport.cacheBytes ?? 64 * 1024 * 1024;

  async function resolve(file: FileRecord | string): Promise<FileRecord> {
    if (typeof file !== 'string') return file;
    const record = await transport.get(file);
    if (!record) throw new Error(`Файл ${file} не найден`);
    return record;
  }

  function release(id: string) {
    urls.get(id)?.then(
      (url) => URL.revokeObjectURL(url),
      () => {},
    );
    urls.delete(id);
    blobs.delete(id);
  }

  function trim() {
    let total = [...blobs.values()].reduce((sum, entry) => sum + entry.size, 0);
    for (const [id, entry] of blobs) {
      if (total <= limit) break;
      // Незавершённые чтения сохраняем; URL живут до явного release, независимо от кеша Blob.
      if (!entry.size) continue;
      total -= entry.size;
      blobs.delete(id);
    }
  }

  function read(file: FileRecord | string): Promise<Blob> {
    const id = typeof file === 'string' ? file : file.id;
    const hit = blobs.get(id);
    if (hit) {
      blobs.delete(id);
      blobs.set(id, hit);
      return hit.promise;
    }
    const promise = (async () => {
      const record = await resolve(file);
      const blob = await transport.read(record);
      if (blob.size !== record.size)
        throw new Error(`Файл «${record.name}» повреждён: ${blob.size} байт вместо ${record.size}`);
      if (record.sha256 && (await sha256Hex(blob)) !== record.sha256)
        throw new Error(`Файл «${record.name}» повреждён: не совпала контрольная сумма`);
      return blob;
    })();
    blobs.set(id, { promise, size: 0 });
    void promise.then(
      (blob) => {
        if (blobs.get(id)?.promise !== promise) return;
        blobs.set(id, { promise, size: blob.size });
        trim();
      },
      () => {
        if (blobs.get(id)?.promise === promise) blobs.delete(id);
      },
    );
    return promise;
  }

  function objectUrl(file: FileRecord | string): Promise<string> {
    const id = typeof file === 'string' ? file : file.id;
    let promise = urls.get(id);
    if (!promise) {
      promise = read(file).then((blob) => URL.createObjectURL(blob));
      urls.set(id, promise);
      const pending = promise;
      void promise.catch(() => {
        if (urls.get(id) === pending) urls.delete(id);
      });
    }
    return promise;
  }

  async function upload(data: Blob, opts: UploadOptions<M>): Promise<StoredFile<M>> {
    if (data.size > transport.maxFileSize) throw new Error('Файл больше допустимого размера');
    if (opts.signal?.aborted) throw new Error('Загрузка отменена');
    return transport.upload(data, opts);
  }

  return {
    kind: transport.kind,
    maxFileSize: transport.maxFileSize,
    get: (id) => transport.get(id),
    upload,
    read,
    objectUrl,
    release,
    async download(file) {
      const record = await resolve(file);
      const blob = await read(record);
      if (!transport.save) throw new Error('Сохранение файла недоступно');
      await transport.save(blob, record.name);
    },
    async remove(file, opts) {
      await transport.remove(file, opts);
      release(typeof file === 'string' ? file : file.id);
    },
  };
}
