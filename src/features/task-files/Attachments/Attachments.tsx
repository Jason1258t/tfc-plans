import { Download, Paperclip, Trash2, X } from 'lucide-react';
import { Button, ErrorBox, Progress, confirmDialog } from '@/shared/ui';
import { useRef, useState, type ReactNode } from 'react';
import { formatSize } from '@/entities/file';
import { dismissUpload, isImage, useUploads } from '@/lib/uploads';
import { cx, timeAgo } from '@/shared/lib';
import styles from './Attachments.module.css';
import { FileBadge } from '@/components/FileBadge';
import { useStoreSource, type FileSource, type TaskFile } from '../source';

interface Props {
  /** Существующая задача; без него — черновик новой задачи */
  taskId?: string;
  /** Файлы черновика, загрузятся после «Создать» */
  pending?: File[];
  onRemovePending?: (file: File) => void;
  /** Добавить файлы (картинки уйдут в галерею, остальное — сюда) */
  onAdd: (files: File[]) => void;
  error?: string | null;
  renderFileLink?: (file: TaskFile) => ReactNode;
  /** Своё хранилище; без него — общее хранилище файлов сайта */
  source?: FileSource;
  /** Кнопку добавления и перетаскивание берёт на себя родитель (FileZone) */
  hidePicker?: boolean;
}

/** Список вложений, кроме картинок — те показываются галереей */
export function Attachments(props: Props) {
  return props.source ? <AttachmentsView {...props} source={props.source} /> : <StoreAttachments {...props} />;
}

function StoreAttachments(props: Props) {
  return <AttachmentsView {...props} source={useStoreSource(props.taskId)} />;
}

function AttachmentsView({
  taskId,
  pending,
  onRemovePending,
  onAdd,
  error,
  renderFileLink,
  source,
  hidePicker,
}: Props & { source: FileSource }) {
  const uploads = useUploads(taskId).filter((u) => !u.image);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [ownError, setOwnError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const attached = taskId ? source.files.filter((f) => !isImage(f)).sort((a, b) => a.createdAt - b.createdAt) : [];
  const pendingFiles = (pending ?? []).filter((f) => !isImage(f));

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    setOwnError(null);
    try {
      await fn();
    } catch (e) {
      setOwnError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (f: TaskFile) => {
    const ok = await confirmDialog({
      title: 'Удалить файл?',
      text: `«${f.name}»`,
      confirmText: 'Удалить',
      danger: true,
    });
    if (ok) await run(f.id, () => source.remove(f));
  };

  if (!source.enabled) return <div className="faint small">Вложения доступны, когда подключён Firebase.</div>;

  const empty = !attached.length && !uploads.length && !pendingFiles.length;
  const shownError = error ?? ownError;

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
              setDragging(false);
              if (e.dataTransfer.files.length) onAdd([...e.dataTransfer.files]);
            }
      }
    >
      {!empty && (
        <ul className={styles.attachList}>
          {attached.map((f) => (
            <li key={f.id} className={styles.attachRow}>
              {renderFileLink?.(f) ?? (
                <FileBadge
                  className={styles.fileBadge}
                  compact
                  name={f.name}
                  type={f.type}
                  onOpen={() => run(f.id, () => source.download(f))}
                  disabled={busyId === f.id}
                />
              )}
              <span className={cx('faint', 'small', styles.attachMeta)}>
                {formatSize(f.size)} · {f.author} · {timeAgo(f.createdAt)}
              </span>
              <Button
                variant="ghost"
                size="sm"
                icon
                onClick={() => run(f.id, () => source.download(f))}
                disabled={busyId === f.id}
                aria-label={`Скачать ${f.name}`}
                title="Скачать"
              >
                <Download size={15} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon
                className={styles.dangerGhost}
                onClick={() => void remove(f)}
                disabled={busyId === f.id}
                aria-label={`Удалить ${f.name}`}
                title="Удалить"
              >
                <Trash2 size={15} />
              </Button>
            </li>
          ))}
          {pendingFiles.map((f, i) => (
            <li key={`${f.name}-${i}`} className={styles.attachRow}>
              <FileBadge className={styles.fileBadge} compact name={f.name} type={f.type} />
              <span className={cx('faint', 'small', styles.attachMeta)}>
                {formatSize(f.size)} · загрузится при создании
              </span>
              <Button
                variant="ghost"
                size="sm"
                icon
                onClick={() => onRemovePending?.(f)}
                aria-label={`Убрать ${f.name}`}
              >
                <X size={15} />
              </Button>
            </li>
          ))}
          {uploads.map((u) => (
            <li key={u.key} className={styles.attachRow}>
              <FileBadge className={styles.fileBadge} compact name={u.name} />
              {u.error ? (
                <>
                  <span className={cx('small', styles.attachMeta)} style={{ color: 'var(--danger)' }}>
                    {u.error}
                  </span>
                  <Button variant="ghost" size="sm" icon onClick={() => dismissUpload(u.key)} aria-label="Скрыть">
                    <X size={15} />
                  </Button>
                </>
              ) : (
                <span className={cx(styles.attachMeta, styles.attachProgress)}>
                  <Progress className={styles.attachProgressBar} value={Math.max(4, u.progress * 100)} />
                  <span className="faint small">{Math.round(u.progress * 100)}%</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {!hidePicker && (
        <>
          <button type="button" className={styles.attachDrop} onClick={() => inputRef.current?.click()}>
            <Paperclip size={15} />
            {dragging ? 'Отпустите, чтобы прикрепить' : 'Прикрепить файл или перетащить сюда'}
            <span className="faint small">до {formatSize(source.maxSize)}</span>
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
        </>
      )}
      {shownError && <ErrorBox>{shownError}</ErrorBox>}
    </div>
  );
}
