/**
 * Общий контракт файлового облака: хранилище, права, превью, сохранение и конфликты.
 * Не зависит от TFC: нет Firebase, типов задач, Firestore, report verdict.
 * Модуль общий для сайта и Node: erasable TS, без React, без DOM-only/Node-only API.
 */

import type { FileRecord } from './fileAccess.ts';

export type { FileRecord };

/** Опции загрузки файла. */
export interface UploadOptions {
  name?: string;
  type?: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/** Опции удаления файла. */
export interface RemoveOptions {
  by?: string;
}

/** Права доступа — проверяются явно функцией, а не неявно через Firebase/приложение. */
export type Right = 'read' | 'write' | 'delete';

/**
 * Хранилище файлов: базовый контракт. Реализации — Firestore, HTTP-сервер,
 * локальный диск, память. Фильтрация по задаче/владельцу — на стороне вызывающего.
 */
export interface StorageAdapter {
  /** Максимальный размер файла в байтах (опционально, если хранилище знает лимит). */
  readonly maxFileSize?: number;
  /** Все файлы хранилища. */
  list(): Promise<FileRecord[]>;
  /** Метаданные файла по id. */
  get(id: string): Promise<FileRecord | null>;
  /** Прямая ссылка на содержимое (object URL или подписанный URL). */
  url(id: string): Promise<string>;
  /** Скачать файл. */
  download(id: string): Promise<void>;
  /** Загрузить новый файл / создать новую версию. */
  upload(blob: Blob, opts?: UploadOptions): Promise<FileRecord>;
  /** Удалить файл по id. */
  remove(id: string, opts?: RemoveOptions): Promise<void>;
  /** Есть ли право чтения. */
  canRead(): boolean;
  /** Есть ли право записи. */
  canWrite(): boolean;
  /** Есть ли право удаления. */
  canDelete(): boolean;
}

/** Формат превью, который понимает реестр. */
export type PreviewFormat = 'markdown' | 'text' | 'image' | 'zip' | 'pdf' | 'docx';

/** Обработчик одного формата для реестра превью. */
export interface PreviewHandler {
  format: PreviewFormat;
  /** Расширения без точки, например ['md', 'markdown']. */
  extensions: string[];
  /** MIME-типы, например ['text/markdown', 'text/x-markdown']. */
  mimeTypes: string[];
  /** Превью-компонент может отобразить содержимое (а не только предложить скачивание). */
  previewable: boolean;
}

/**
 * Реестр форматов превью: регистрация обработчиков и разрешение по имени файла / MIME.
 * Реализация выбирает компонент превью на стороне UI; здесь только контракт.
 */
export interface PreviewRegistry {
  /** Зарегистрировать обработчик формата. */
  register(handler: PreviewHandler): void;
  /** Получить обработчик по имени файла (с расширением) или объекту с mimeType. */
  resolve(input: string | { mimeType?: string }): PreviewHandler | null;
  /** Все зарегистрированные форматы. */
  list(): readonly PreviewHandler[];
}

/** Информация о конфликте версий при сохранении. */
export interface ConflictInfo {
  existing: FileRecord;
  incoming: FileRecord;
  /** 'hash' — содержимое отличается, 'version' — версия уже есть, 'size' — размер не совпадает. */
  reason: 'hash' | 'version' | 'size';
}

/** Стратегия разрешения конфликта. */
export interface ConflictStrategy {
  /** 'overwrite' — перезаписать, 'keep-both' — сохранить обе версии,
   * 'keep-existing' — оставить старую, 'prompt' — спросить пользователя. */
  kind: 'overwrite' | 'keep-both' | 'keep-existing' | 'prompt';
}

/** Опции явного сохранения содержимого. */
export interface SaveOptions {
  name?: string;
  type?: string;
  signal?: AbortSignal;
}

/**
 * API сохранения: явное сохранение (read-only превью не сохраняет неявно)
 * и разрешение конфликтов. Без реализации, привязанной к Firebase.
 */
export interface SaveAPI {
  /** Сохранить содержимое как файл. Чтение/превью не приводят к неявному сохранению. */
  save(content: Blob | string, opts?: SaveOptions): Promise<FileRecord>;
  /** Обнаружение конфликта между существующей и входящей записью. */
  detectConflict(existing: FileRecord, incoming: FileRecord): ConflictInfo | null;
  /** Разрешить конфликт стратегией. */
  resolveConflict(record: FileRecord, strategy: ConflictStrategy): Promise<FileRecord>;
}
