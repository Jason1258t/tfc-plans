/** Типы модуля просмотра файлов и архивов. */

/** Запись файла внутри архива или отдельный файл с относительным путём. */
export interface FileEntry {
  /** Имя файла (с расширением). */
  name: string;
  /** Относительный путь внутри архива. */
  path: string;
  /** Размер файла (распакованный), Б. */
  size: number;
  /** Сжатый размер, Б (если применимо). */
  compressedSize?: number;
  /** Порядковый номер записи. */
  index: number;
  /** Признак директории. */
  isDirectory: boolean;
  /** MIME-тип или тип записи. */
  type: string;
}

/** Вид превью файла. */
export type PreviewKind = 'image' | 'text' | 'markdown' | 'archive' | 'pdf' | 'docx' | 'binary' | 'unsupported';
