import type { FileRecord } from '@tfc/core/fileCloud';
import { type ReactElement } from 'react';
import { RightBadge } from './RightBadge';

/** Права доступа. */
export type Right = 'read' | 'write' | 'delete';

interface FileIconProps {
  type: string;
  name: string;
}

/** Иконка файла по MIME-типу / расширению (без картинок, только символы). */
export function FileIcon({ type, name }: FileIconProps): ReactElement {
  const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
  if (type.startsWith('image/') || ext === '.svg')
    return (
      <span role="img" aria-label="image">
        🖼
      </span>
    );
  if (ext === '.md' || ext === '.markdown')
    return (
      <span role="img" aria-label="markdown">
        📝
      </span>
    );
  if (ext === '.zip')
    return (
      <span role="img" aria-label="archive">
        📦
      </span>
    );
  if (type === 'text/plain' || ext === '.txt')
    return (
      <span role="img" aria-label="text">
        📄
      </span>
    );
  if (type.startsWith('application/'))
    return (
      <span role="img" aria-label="document">
        📑
      </span>
    );
  return (
    <span role="img" aria-label="file">
      📎
    </span>
  );
}

interface FileTypeLabelProps {
  record: FileRecord;
}

/** Человекочитаемый тип файла. */
export function FileTypeLabel({ record }: FileTypeLabelProps): ReactElement {
  const ext = record.name.slice(record.name.lastIndexOf('.')).toLowerCase();
  if (ext === '.md' || ext === '.markdown') return <span>Markdown</span>;
  if (ext === '.zip') return <span>ZIP-архив</span>;
  if (record.type.startsWith('image/')) return <span>Изображение</span>;
  if (record.type === 'text/plain') return <span>Текст</span>;
  return <span>{record.type || 'Файл'}</span>;
}

/** Блок прав доступа для файла (read/write/delete). */
export function FileRights(_record: FileRecord, rights: Partial<Record<Right, boolean>>): ReactElement {
  return (
    <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {RightBadge({ right: 'read', granted: rights.read ?? true })}
      {RightBadge({ right: 'write', granted: rights.write ?? true })}
      {RightBadge({ right: 'delete', granted: rights.delete ?? true })}
    </span>
  );
}
