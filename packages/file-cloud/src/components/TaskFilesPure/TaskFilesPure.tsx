import type { FileRecord, StorageAdapter } from '../../fileCloud';
import { useMemo } from 'react';
import { formatSize } from '../../lib/formatSize';
import { AttachmentsPure } from '../AttachmentsPure';
import { GalleryPure } from '../GalleryPure';
import styles from './TaskFilesPure.module.css';

export interface Props {
  /** Адаптер хранилища без Firebase. */
  adapter: StorageAdapter;
  /** Файлы для показа; если не переданы — загружаются через adapter.list() в каждом компоненте. */
  files?: FileRecord[];
  /** Добавить файлы (передаётся родителем). */
  onAdd?: (files: File[]) => void;
  /** Скрыть кнопки добавления и перетаскивание. */
  hidePicker?: boolean;
}

/** Вложения в одном поле: картинки — в галерею, остальные файлы — в список. */
export function TaskFilesPure({ adapter, files, onAdd, hidePicker }: Props) {
  const images = useMemo(
    () => files?.filter((f) => f.type.startsWith('image/') || /\.(svg|png|jpe?g|gif|webp|avif)$/i.test(f.name)) ?? [],
    [files],
  );
  const attachments = useMemo(
    () => files?.filter((f) => !f.type.startsWith('image/') && !/\.(svg|png|jpe?g|gif|webp|avif)$/i.test(f.name)) ?? [],
    [files],
  );

  return (
    <div className={styles.root}>
      <GalleryPure adapter={adapter} files={images.length ? images : undefined} onAdd={onAdd} hidePicker={hidePicker} />
      <AttachmentsPure
        adapter={adapter}
        files={attachments.length ? attachments : undefined}
        onAdd={onAdd}
        hidePicker={hidePicker}
      />
      <div className={styles.maxSize}>Макс. размер файла: {formatSize(adapter.maxFileSize ?? 0)}</div>
    </div>
  );
}
