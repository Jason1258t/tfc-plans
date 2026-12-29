import { useFilePicker } from '../useFilePicker';
import { Paperclip } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatSize } from '@/entities/file';
import { cx } from '@/shared/lib';
import styles from './FileZone.module.css';

interface Props {
  /** Файлы, которые нужно прикрепить */
  onAdd: (files: File[]) => void;
  /** Максимальный размер одного файла — для подписи */
  maxSize?: number;
  /** Подсказка под полем */
  hint?: ReactNode;
  /** Содержимое поля: галерея, список файлов */
  children?: ReactNode;
}

/**
 * Одно большое поле для вложений: перетащил — попало внутрь, а что куда раскладывает
 * содержимое поля (галерея картинок, список остальных файлов).
 */
export function FileZone({ onAdd, maxSize, hint, children }: Props) {
  const { dragging, dropProps, inputProps, choose } = useFilePicker(onAdd);

  return (
    <div className={cx(styles.zone, dragging && styles.dragging)} {...dropProps}>
      <button type="button" className={styles.add} onClick={choose}>
        <Paperclip size={16} />
        <span>{dragging ? 'Отпустите, чтобы прикрепить' : 'Перетащите файлы сюда или нажмите, чтобы выбрать'}</span>
        {maxSize ? <span className="faint small">до {formatSize(maxSize)}</span> : null}
      </button>
      <input {...inputProps} />
      {hint && <p className={styles.hint}>{hint}</p>}
      {children}
    </div>
  );
}
