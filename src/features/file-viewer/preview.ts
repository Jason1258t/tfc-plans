/** Реестр просмотрщиков: определяет вид превью файла по имени, MIME-типу и размеру.
 *
 * Не зависит от dev-задачи, вердикта отчёта и .report.zip. HTML/SVG/скрипты
 * не исполняются и не показываются как превью — возвращают 'unsupported'.
 */
import type { PreviewKind } from './types';
import { IMAGE_LIMIT, TEXT_LIMIT } from './limits';

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'ico']);
const MD_EXT = new Set(['md', 'markdown']);
const TEXT_EXT = new Set([
  'txt',
  'log',
  'csv',
  'json',
  'json5',
  'toml',
  'yaml',
  'yml',
  'cfg',
  'properties',
  'mcfunction',
  'mcmeta',
  'snbt',
  'xml',
  'js',
  'ts',
]);
const ARCHIVE_EXT = new Set(['zip', 'rar', '7z', 'gz', 'tar']);
const UNSUPPORTED_EXT = new Set(['html', 'htm', 'svg']);
const PDF_EXT = new Set(['pdf']);
const DOCX_EXT = new Set(['docx']);

function ext(name: string): string {
  return name.split('.').at(-1)?.toLowerCase() ?? '';
}

/** Определить вид превью файла. */
export function previewFor({ name, type, size: _size }: { name: string; type?: string; size: number }): PreviewKind {
  const e = ext(name);
  if (UNSUPPORTED_EXT.has(e)) return 'unsupported';
  if (IMAGE_EXT.has(e)) return 'image';
  if (type && type.startsWith('image/')) return 'image';
  if (MD_EXT.has(e)) return 'markdown';
  if (TEXT_EXT.has(e)) return 'text';
  if (ARCHIVE_EXT.has(e)) return 'archive';
  if (PDF_EXT.has(e)) return 'pdf';
  if (DOCX_EXT.has(e)) return 'docx';
  return 'binary';
}

/** Одинаковая граница для прямого файла и записи ZIP. */
export function previewTooLarge(kind: PreviewKind, size: number): boolean {
  return size > (kind === 'image' ? IMAGE_LIMIT : TEXT_LIMIT);
}

export function previewNeedsBytes(kind: PreviewKind, size: number): boolean {
  return !previewTooLarge(kind, size) && kind !== 'archive' && kind !== 'binary' && kind !== 'unsupported';
}

/** Task links opt into bounded native viewers without changing the existing Markdown renderer. */
export function isNativeAttachmentPreview(file: Parameters<typeof previewFor>[0]): boolean {
  const kind = previewFor(file);
  return kind === 'text' || kind === 'pdf' || kind === 'docx' || (kind === 'archive' && /\.zip$/i.test(file.name));
}

export function kindLabel(kind: PreviewKind): string {
  switch (kind) {
    case 'image':
      return 'Изображение';
    case 'text':
      return 'Текст';
    case 'markdown':
      return 'Markdown';
    case 'archive':
      return 'Вложенный архив';
    case 'pdf':
      return 'PDF';
    case 'docx':
      return 'DOCX';
    case 'binary':
      return 'Бинарный файл';
    case 'unsupported':
      return 'Не поддерживается';
  }
}
