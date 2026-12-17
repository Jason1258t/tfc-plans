import type { FileRecord, StorageAdapter } from '../../fileCloud';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Copy, Download } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatSize } from '../../lib/formatSize';
import styles from './FilePreviewPure.module.css';

/** Предел текстового превью, Б. Больше — только скачивание. */
const PREVIEW_TEXT_LIMIT = 2 * 1024 * 1024;

const MD_EXT = /\.(md|markdown)$/i;

function cx(...classes: Array<string | false | undefined | null>): string {
  return classes.filter(Boolean).join(' ');
}

export interface Props {
  /** Адаптер хранилища без Firebase — источник файла и прав canRead/canWrite/canDelete. */
  adapter: StorageAdapter;
  /** Файл для предпросмотра. */
  record: FileRecord;
  onClose: () => void;
}

/** Превью файла поверх StorageAdapter: Markdown/текст/изображение, без Firebase и типов задач. */
export function FilePreviewPure({ adapter, record: initialRecord, onClose }: Props) {
  const [currentFile, setCurrentFile] = useState<FileRecord>(initialRecord);
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const prevUrlRef = useRef<string | null>(null);

  const releaseUrl = useCallback(() => {
    if (prevUrlRef.current) {
      URL.revokeObjectURL(prevUrlRef.current);
      prevUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    releaseUrl();
    return () => {
      releaseUrl();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (abortRef.current) abortRef.current.abort();
    };
  }, [releaseUrl, objectUrl]);

  const load = useCallback(
    async (f: FileRecord) => {
      if (abortRef.current) abortRef.current.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setCurrentFile(f);
      setText(null);
      setError(null);
      setLoading(true);
      let url: string | null = null;
      try {
        url = await adapter.url(f.id);
        if (ctrl.signal.aborted) return;
        prevUrlRef.current = url;
        setObjectUrl(url);
        if (!MD_EXT.test(f.name)) {
          return;
        }
        if (f.size > PREVIEW_TEXT_LIMIT) {
          return;
        }
        const resp = await fetch(url, { signal: ctrl.signal });
        if (ctrl.signal.aborted) return;
        if (!resp.ok) throw new Error(`Статус ${resp.status}`);
        const t = await resp.text();
        if (ctrl.signal.aborted) return;
        setText(t);
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setError(e instanceof Error ? e.message : 'Не удалось прочитать файл.');
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    },
    [adapter],
  );

  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect
    void load(currentFile);
  }, [currentFile, load]);

  const download = async () => {
    try {
      await adapter.download(currentFile.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось скачать файл.');
    }
  };

  const copyLink = async () => {
    try {
      const url = await adapter.url(currentFile.id);
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className={styles.overlay} onClick={onClose}>
        <div className={styles.panel} onClick={(e) => e.stopPropagation()}>
          <div className={styles.loading}>
            <span role="status">Загрузка…</span>
          </div>
        </div>
      </div>
    );
  }

  const tooBig = currentFile.size > PREVIEW_TEXT_LIMIT;
  const notMarkdown = !MD_EXT.test(currentFile.name);

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.panel} onClick={(e) => e.stopPropagation()}>
        <header className={styles.header}>
          <h2 className={styles.title}>{currentFile.name}</h2>
          <span className={styles.meta}>{formatSize(currentFile.size)}</span>
          <div className={styles.actions}>
            {adapter.canRead() && (
              <button
                type="button"
                className={styles.iconButton}
                onClick={download}
                disabled={loading}
                aria-label="Скачать"
                title="Скачать"
              >
                <Download size={16} />
              </button>
            )}
            <button
              type="button"
              className={styles.iconButton}
              onClick={copyLink}
              disabled={loading}
              aria-label={copied ? 'Скопировано' : 'Скопировать ссылку'}
              title={copied ? 'Скопировано в буфер обмена' : 'Скопировать ссылку'}
            >
              <Copy size={16} />
            </button>
          </div>
        </header>
        <div className={styles.body} tabIndex={-1} role="region" aria-label="Содержимое файла">
          {error && (
            <div className={cx(styles.notice, styles.error)}>
              {error}
              {notMarkdown || tooBig ? (
                <button type="button" className={styles.inlineButton} onClick={download}>
                  Скачать «{currentFile.name}»
                </button>
              ) : null}
            </div>
          )}
          {!error && notMarkdown && (
            <div className={styles.notice}>
              Превью доступно для Markdown-файлов (.md, .markdown).{' '}
              <button type="button" className={styles.inlineButton} onClick={download}>
                Скачать «{currentFile.name}»
              </button>
            </div>
          )}
          {!error && tooBig && (
            <div className={styles.notice}>
              Файл слишком велик для просмотра ({formatSize(currentFile.size)}).{' '}
              <button type="button" className={styles.inlineButton} onClick={download}>
                Скачать «{currentFile.name}»
              </button>
            </div>
          )}
          {!error && !notMarkdown && !tooBig && text !== null && (
            <div className={styles.content}>
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
            </div>
          )}
          {!error && !notMarkdown && !tooBig && text === null && !loading && (
            <div className={styles.notice}>{'Не удалось прочитать содержимое файла.'}</div>
          )}
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Закрыть">
          ✕
        </button>
      </div>
    </div>
  );
}
