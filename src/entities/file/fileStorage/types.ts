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
