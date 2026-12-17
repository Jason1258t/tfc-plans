import type { FileRecord, StorageAdapter } from '../../fileCloud';
import { Download, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatSize } from '../../lib/formatSize';
import { cx } from '../util';
import styles from './GalleryPure.module.css';

const IMAGE_EXT = /\.(svg|png|jpe?g|gif|webp|avif)$/i;

function isImage(record: FileRecord): boolean {
  return record.type.startsWith('image/') || IMAGE_EXT.test(record.name);
}

export interface Props {
  /** Адаптер хранилища без Firebase. */
  adapter: StorageAdapter;
  /** Файлы для галереи; если не переданы — загружаются через adapter.list(). */
  files?: FileRecord[];
  /** Добавить файлы (передаётся родителем FileZone). */
  onAdd?: (files: File[]) => void;
  /** Скрыть кнопку добавления и перетаскивание. */
  hidePicker?: boolean;
}

/** Фотогалерея поверх StorageAdapter: сетка изображений + просмотр на весь экран. */
export function GalleryPure({ adapter, files: initialFiles, onAdd, hidePicker }: Props) {
  const [files, setFiles] = useState<FileRecord[]>(initialFiles ?? []);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!initialFiles) {
      // eslint-disable-next-line react/set-state-in-effect
      void adapter.list().then((list) => setFiles(list.filter(isImage)));
    }
  }, [adapter, initialFiles]);

  const images = useMemo(() => files.filter(isImage), [files]);

  if (!adapter.canRead()) {
    return <div className={styles.empty}>Чтение файлов недоступно.</div>;
  }

  const hasAny = images.length > 0;

  const remove = async (record: FileRecord) => {
    if (!(await confirmDelete(`«${record.name}»`))) return;
    try {
      await adapter.remove(record.id);
      setFiles((prev) => prev.filter((f) => f.id !== record.id));
      if (openIndex !== null) {
        const next = files.length - 1;
        setOpenIndex(next === openIndex ? null : Math.min(openIndex, next));
      }
    } catch (e) {
      alert('Не удалось удалить «' + record.name + '»: ' + (e instanceof Error ? e.message : e));
    }
  };

  return (
    <div
      className={cx(styles.gallery, dragging && styles.dragging)}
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
      {hasAny && (
        <div className={styles.grid}>
          {images.map((record) => (
            <Thumb
              key={record.id}
              record={record}
              adapter={adapter}
              onOpen={() => setOpenIndex(images.findIndex((f) => f.id === record.id))}
              onRemove={() => remove(record)}
            />
          ))}
        </div>
      )}
      {!hidePicker && (
        <>
          <button type="button" className={styles.addButton} onClick={() => inputRef.current?.click()}>
            <span style={{ marginRight: 6 }}>+</span> Добавить изображения
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files && onAdd) onAdd([...e.target.files]);
              e.target.value = '';
            }}
          />
        </>
      )}
      {openIndex !== null && (
        <Lightbox
          images={images}
          adapter={adapter}
          index={openIndex}
          onIndex={(i) => setOpenIndex(i)}
          onRemove={(record) => remove(record)}
          onClose={() => setOpenIndex(null)}
        />
      )}
    </div>
  );
}

function confirmDelete(text: string): Promise<boolean> {
  return new Promise((resolve) => {
    resolve(window.confirm('Удалить изображение?\n' + text));
  });
}

function Thumb({
  record,
  adapter,
  onOpen,
  onRemove,
}: {
  record: FileRecord;
  adapter: StorageAdapter;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    adapter.url(record.id).then(
      (u) => alive && setUrl(u),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [adapter, record.id]);

  return (
    <div className={styles.thumb} title={record.name}>
      <button type="button" className={styles.open} onClick={onOpen} aria-label={'Открыть ' + record.name}>
        {url ? (
          <img src={url} alt={record.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <span className={cx(styles.skeleton, failed && styles.failed)} />
        )}
      </button>
      {adapter.canDelete() && (
        <button
          type="button"
          className={styles.remove}
          onClick={onRemove}
          aria-label={'Удалить ' + record.name}
          title="Удалить"
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}

function Lightbox({
  images,
  adapter,
  index,
  onIndex,
  onRemove,
  onClose,
}: {
  images: FileRecord[];
  adapter: StorageAdapter;
  index: number;
  onIndex: (i: number) => void;
  onRemove: (record: FileRecord) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const shot = images[index];
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!shot) return;
    let alive = true;
    adapter.url(shot.id).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [adapter, shot]);

  const go = (d: number) => onIndex((index + d + images.length) % images.length);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else return;
      e.stopImmediatePropagation();
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (!shot) return null;

  const meta =
    formatSize(shot.size) +
    ' · ' +
    new Date(shot.createdAt).toLocaleDateString() +
    ' · ' +
    (index + 1) +
    ' из ' +
    images.length;

  return (
    <dialog
      ref={dialogRef}
      className={styles.lightbox}
      onCancel={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      aria-label={shot.name}
    >
      <div className={styles.lbTop}>
        <span className={styles.lbTitle}>
          {shot.name}
          <span className={styles.lbMeta}>{meta}</span>
        </span>
        {adapter.canRead() && (
          <button
            className={styles.lbBtn}
            onClick={() => adapter.download(shot.id)}
            aria-label="Скачать"
            title="Скачать"
          >
            <Download size={18} />
          </button>
        )}
        {adapter.canDelete() && (
          <button className={styles.lbBtn} onClick={() => onRemove(shot)} aria-label="Удалить" title="Удалить">
            <Trash2 size={18} />
          </button>
        )}
        <button className={styles.lbBtn} onClick={onClose} aria-label="Закрыть" title="Закрыть (Esc)">
          <X size={20} />
        </button>
      </div>
      {url ? (
        <img className={styles.lbImg} src={url} alt={shot.name} onMouseDown={(e) => e.stopPropagation()} />
      ) : (
        <div className={styles.lbLoading}>Загрузка…</div>
      )}
      {images.length > 1 && (
        <>
          <button className={cx(styles.lbNav, styles.prev)} onClick={() => go(-1)} aria-label="Предыдущее">
            〈
          </button>
          <button className={cx(styles.lbNav, styles.next)} onClick={() => go(1)} aria-label="Следующее">
            〉
          </button>
        </>
      )}
    </dialog>
  );
}
