import type { FileRecord, StorageAdapter } from '../../fileCloud';
import { Download, Paperclip, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatSize } from '../../lib/formatSize';
import { cx } from '../util';
import styles from './AttachmentsPure.module.css';

const IMAGE_EXT = /\.(svg|png|jpe?g|gif|webp|avif)$/i;

function isImage(record: FileRecord): boolean {
  return record.type.startsWith('image/') || IMAGE_EXT.test(record.name);
}

export interface Props {
  /** Адаптер хранилища без Firebase. */
  adapter: StorageAdapter;
  /** Файлы для списка; если не переданы — загружаются через adapter.list(). */
  files?: FileRecord[];
  /** Добавить файлы (передаётся родителем FileZone). */
  onAdd?: (files: File[]) => void;
  /** Скрыть кнопку добавления и перетаскивание. */
  hidePicker?: boolean;
}

/** Список вложений (не-изображения) поверх StorageAdapter. */
export function AttachmentsPure({ adapter, files: initialFiles, onAdd, hidePicker }: Props) {
  const [files, setFiles] = useState<FileRecord[]>(initialFiles ?? []);
  const [dragging, setDragging] = useState(false);
  const [ownError, setOwnError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!initialFiles) {
      // eslint-disable-next-line react/set-state-in-effect
      void adapter.list().then((list) => setFiles(list.filter((f) => !isImage(f))));
    }
  }, [adapter, initialFiles]);

  const attached = useMemo(() => files.filter((f) => !isImage(f)).sort((a, b) => a.createdAt - b.createdAt), [files]);

  const run = useCallback(async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    setOwnError(null);
    try {
      await fn();
    } catch (e) {
      setOwnError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }, []);

  const remove = async (f: FileRecord) => {
    if (!(await confirmDelete(`«${f.name}»`))) return;
    await run(f.id, () => adapter.remove(f.id));
  };

  if (!adapter.canRead()) {
    return <div className={styles.empty}>Чтение файлов недоступно.</div>;
  }

  const empty = attached.length === 0;
  const shownError = ownError;

  return (
    <div
      className={cx(styles.attach, dragging && styles.dragging)}
      onDragOver={
        hidePicker
          ? undefined
          : (e) => {
              if (!e.dataTransfer.types.includes('Files')) return;
              e.preventDefault();
              setDragging(true);
            }
      }
      onDragLeave={
        hidePicker ? undefined : (e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)
      }
      onDrop={
        hidePicker
          ? undefined
          : (e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragging(false);
              if (e.dataTransfer.files.length && onAdd) onAdd([...e.dataTransfer.files]);
            }
      }
    >
      {!empty && (
        <ul className={styles.list}>
          {attached.map((f) => (
            <li key={f.id} className={styles.row}>
              <div className={styles.badge}>{f.name}</div>
              <span className={cx('faint', 'small', styles.meta)}>
                {formatSize(f.size)} · {new Date(f.createdAt).toLocaleDateString()}
              </span>
              <div className={styles.actions}>
                {adapter.canRead() && (
                  <button
                    type="button"
                    className={styles.ghost}
                    onClick={() => run(f.id, () => adapter.download(f.id))}
                    disabled={busyId === f.id}
                    aria-label={`Скачать ${f.name}`}
                    title="Скачать"
                  >
                    <Download size={15} />
                  </button>
                )}
                {adapter.canDelete() && (
                  <button
                    type="button"
                    className={cx(styles.ghost, styles.danger)}
                    onClick={() => void remove(f)}
                    disabled={busyId === f.id}
                    aria-label={`Удалить ${f.name}`}
                    title="Удалить"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!hidePicker && (
        <>
          <button type="button" className={styles.drop} onClick={() => inputRef.current?.click()}>
            <Paperclip size={15} />
            {dragging ? 'Отпустите, чтобы прикрепить' : 'Прикрепить файл или перетащить сюда'}
            <span className="faint small">до {formatSize(adapter.maxFileSize ?? 0)}</span>
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files && onAdd) onAdd([...e.target.files]);
              e.target.value = '';
            }}
          />
        </>
      )}
      {shownError && <div className={styles.error}>{shownError}</div>}
    </div>
  );
}

function confirmDelete(text: string): Promise<boolean> {
  return new Promise((resolve) => {
    resolve(window.confirm('Удалить файл?\n' + text));
  });
}
