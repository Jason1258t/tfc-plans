/**
 * Тестовый транспорт файлового облака: полностью работает в памяти.
 * Не требует ни Firebase, ни сервера, ни локального диска.
 *
 * MemoryStorageAdapter — реализация StorageAdapter из @tfc/core/fileCloud.
 * SyntheticFile — генератор синтетических файлов (md, txt, изображения, ZIP).
 */

import type { FileRecord, RemoveOptions, StorageAdapter, UploadOptions } from '@tfc/core/fileCloud';

/** Уникальный идентификатор файла. */
function makeId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** SHA-256 hex для Blob. */
async function sha256Hex(blob: Blob): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Синтетический файл: запись + содержимое. */
export interface SyntheticFileEntry {
  record: FileRecord;
  blob: Blob;
}

/**
 * Хранилище файлов в памяти. Все права по умолчанию разрешены — можно выставить
 * canRead/canWrite/canDelete отдельно для демонстрации ограничений.
 */
export class MemoryStorageAdapter implements StorageAdapter {
  readonly maxFileSize?: number;
  private files = new Map<string, { record: FileRecord; blob: Blob }>();
  private urls = new Map<string, string>();

  private _canRead = true;
  private _canWrite = true;
  private _canDelete = true;

  constructor(opts?: { maxFileSize?: number; canRead?: boolean; canWrite?: boolean; canDelete?: boolean }) {
    this.maxFileSize = opts?.maxFileSize;
    this._canRead = opts?.canRead ?? true;
    this._canWrite = opts?.canWrite ?? true;
    this._canDelete = opts?.canDelete ?? true;
  }

  canRead(): boolean {
    return this._canRead;
  }

  canWrite(): boolean {
    return this._canWrite;
  }

  canDelete(): boolean {
    return this._canDelete;
  }

  async list(): Promise<FileRecord[]> {
    return [...this.files.values()].map((e) => e.record);
  }

  async get(id: string): Promise<FileRecord | null> {
    const entry = this.files.get(id);
    return entry ? entry.record : null;
  }

  async url(id: string): Promise<string> {
    const entry = this.files.get(id);
    if (!entry) throw new Error(`Файл ${id} не найден`);
    let url = this.urls.get(id);
    if (!url) {
      url = URL.createObjectURL(entry.blob);
      this.urls.set(id, url);
    }
    return url;
  }

  async download(id: string): Promise<void> {
    const entry = this.files.get(id);
    if (!entry) throw new Error(`Файл ${id} не найден`);
    const url = URL.createObjectURL(entry.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = entry.record.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async upload(blob: Blob, opts?: UploadOptions): Promise<FileRecord> {
    if (!this._canWrite) throw new Error('Запись запрещена: нет права canWrite');
    if (this.maxFileSize !== undefined && blob.size > this.maxFileSize) {
      throw new Error(`Файл больше допустимого размера (${this.maxFileSize} байт)`);
    }
    if (opts?.signal?.aborted) throw new Error('Загрузка отменена');

    const id = makeId();
    const record: FileRecord = {
      id,
      name: opts?.name ?? 'unnamed',
      size: blob.size,
      type: opts?.type ?? blob.type,
      createdAt: Date.now(),
      sha256: await sha256Hex(blob),
    };
    this.files.set(id, { record, blob });
    return record;
  }

  async remove(id: string, _opts?: RemoveOptions): Promise<void> {
    if (!this._canDelete) throw new Error('Удаление запрещено: нет права canDelete');
    const entry = this.files.get(id);
    if (!entry) throw new Error(`Файл ${id} не найден`);
    const url = this.urls.get(id);
    if (url) {
      URL.revokeObjectURL(url);
      this.urls.delete(id);
    }
    this.files.delete(id);
  }

  /** Отдать все файлы (включая Blob) — используется демо для предзагрузки. */
  getEntries(): Array<{ record: FileRecord; blob: Blob }> {
    return [...this.files.values()];
  }

  /** Вставить файл в хранилище (используется при старте демо). */
  put(entry: SyntheticFileEntry): void {
    this.files.set(entry.record.id, entry);
  }
}

/**
 * Генератор синтетических файлов для старта демо без любого backend.
 * Создаёт Markdown, текст, изображения (SVG-данные) и ZIP-контейнер.
 */
export class SyntheticFile {
  /** Простой текстовый файл. */
  static text(name: string, content: string): SyntheticFileEntry {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    return {
      record: {
        id: makeId(),
        name,
        size: blob.size,
        type: blob.type,
        createdAt: Date.now(),
      },
      blob,
    };
  }

  /** Markdown-файл. */
  static markdown(name: string, content: string): SyntheticFileEntry {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    return {
      record: {
        id: makeId(),
        name,
        size: blob.size,
        type: blob.type,
        createdAt: Date.now(),
      },
      blob,
    };
  }

  /** Изображение (SVG как PNG-аналог) — подходит для галереи. */
  static image(name: string, label: string, color = '#4f46e5'): SyntheticFileEntry {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
        <rect width="400" height="300" fill="${color}" />
        <text x="200" y="150" font-family="sans-serif" font-size="24" fill="white" text-anchor="middle" dy="0.33em">${label}</text>
      </svg>
    `.trim();
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    return {
      record: {
        id: makeId(),
        name,
        size: blob.size,
        type: blob.type,
        createdAt: Date.now(),
      },
      blob,
    };
  }

  /** ZIP-контейнер с несколькими записями (через fflate). */
  static async zip(name: string, entries: Record<string, string>): Promise<SyntheticFileEntry> {
    const { zipSync, strToU8 } = await import('fflate');
    const u8Entries: Record<string, Uint8Array> = {};
    for (const [key, value] of Object.entries(entries)) {
      u8Entries[key] = strToU8(value);
    }
    const zip = zipSync(u8Entries, { level: 6 });
    const blob = new Blob([zip], { type: 'application/zip' });
    return {
      record: {
        id: makeId(),
        name,
        size: blob.size,
        type: blob.type,
        createdAt: Date.now(),
      },
      blob,
    };
  }

  /** Набор синтетических файлов для старта демо. */
  static async generateAll(): Promise<SyntheticFileEntry[]> {
    const files: SyntheticFileEntry[] = [
      SyntheticFile.markdown(
        'Привет.md',
        '# Привет, файловое облако\n\nЭто демонстрация самостоятельного файлового облака без backend TFC.\n\n## Что здесь есть\n\n- Список файлов с поиском и фильтрацией по типу\n- Предпросмотр Markdown-файлов\n- Просмотр ZIP-архивов (дерево записей)\n- Фотогалерея из синтетических изображений\n- Загрузка, скачивание и удаление через StorageAdapter\n- Явные права: canRead / canWrite / canDelete\n\n## Ограничения MVP\n\n- Нет collaborative editing (совместного редактирования в реальном времени)\n- Нет OCR/распознавания содержимого\n- Нет синхронизации с локальным диском или облачным диском\n- Нет production-хранилища — всё в памяти\n',
      ),
      SyntheticFile.text(
        'Читать-меня.txt',
        'Это простой текстовый файл.\n\nОн показывает, как текстовые файлы отображаются в списке и доступны для скачивания.',
      ),
      SyntheticFile.image('Фото-1.svg', 'Изображение 1', '#ef4444'),
      SyntheticFile.image('Фото-2.svg', 'Изображение 2', '#10b981'),
      SyntheticFile.image('Фото-3.svg', 'Изображение 3', '#f59e0b'),
    ];

    const zipFile = await SyntheticFile.zip('Архив.zip', {
      'документ.md': '# Документ из архива\n\nЭтот файл находится внутри ZIP-контейнера.',
      'заметки.txt': 'Заметки из архива.\n- первая\n- вторая',
      'подпапка/вложенный.txt': 'Файл из вложенной папки архива.',
    });
    files.push(zipFile);

    return files;
  }
}
