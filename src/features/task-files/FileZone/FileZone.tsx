import { Paperclip } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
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
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div
      className={cx(styles.zone, dragging && styles.dragging)}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files.length) onAdd([...e.dataTransfer.files]);
      }}
    >
      <button type="button" className={styles.add} onClick={() => inputRef.current?.click()}>
        <Paperclip size={16} />
        <span>{dragging ? 'Отпустите, чтобы прикрепить' : 'Перетащите файлы сюда или нажмите, чтобы выбрать'}</span>
        {maxSize ? <span className="faint small">до {formatSize(maxSize)}</span> : null}
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) onAdd([...e.target.files]);
          e.target.value = '';
        }}
      />
      {hint && <p className={styles.hint}>{hint}</p>}
      {children}
    </div>
  );
}
