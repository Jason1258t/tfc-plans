import { Copy, Download } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Markdown } from '@/components/Markdown';
import { formatSize } from '@/entities/file';
import { cx, timeAgo } from '@/shared/lib';
import { Button } from '@/shared/ui/Button';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { type FileSource, type TaskFile } from '../source';
import styles from './FilePreview.module.css';

/** Предел текстового превью, Б. Больше — только скачивание. */
const PREVIEW_TEXT_LIMIT = 2 * 1024 * 1024;

const MD_EXT = /\.(md|markdown)$/i;

interface Props {
  /** Файл (.md/.markdown) для просмотра */
  file: TaskFile;
  /** Источник файла — переиспользуется для dev и player вложений */
  source: FileSource;
  onClose: () => void;
}

/** Превью вложения в оверлее: read-only Markdown без выполнения скриптов.
 *
 * Переиспользует существующий FileSource/FileAccess (общее хранилище или сервер
 * сборки dev-задач) и общий Markdown-рендерер. Ссылки на другие вложения задачи
 * (file:<id>) открываются в том же оверлее, картинки file:<id> подгружаются из
 * хранилища. HTML/скрипты из файла не исполняются — react-markdown экранирует
 * сырую разметку по умолчанию.
 */
export function FilePreview({ file: initialFile, source, onClose }: Props) {
  const [currentFile, setCurrentFile] = useState(initialFile);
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
    async (f: TaskFile) => {
      if (abortRef.current) abortRef.current.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setCurrentFile(f);
      setText(null);
      setError(null);
      setLoading(true);
      let url: string | null = null;
      try {
        url = await source.url(f);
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
    [source],
  );

  useEffect(() => {
    void load(currentFile);
  }, [currentFile, load]);

  const download = async () => {
    try {
      await source.download(currentFile);
      toast.success('Скачивается «' + currentFile.name + '»');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось скачать файл.');
    }
  };

  const copyLink = async () => {
    try {
      const url = await source.url(currentFile);
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Не удалось скопировать ссылку.');
    }
  };

  /** Открыть связанное вложение задачи по ссылке file:<id> в том же оверлее. */
  const openLinked = (id: string) => {
    const linked = source.files.find((f) => f.id === id);
    if (!linked) {
      setError('Ссылка ведёт на отсутствующий файл вложения.');
      return;
    }
    void load(linked);
  };

  if (loading) {
    return (
      <Modal wide onClose={onClose} title={currentFile.name}>
        <div className={styles.loading}>
          <span role="status">Загрузка…</span>
        </div>
      </Modal>
    );
  }

  const tooBig = currentFile.size > PREVIEW_TEXT_LIMIT;
  const notMarkdown = !MD_EXT.test(currentFile.name);

  return (
    <Modal wide onClose={onClose} title={currentFile.name}>
      <div className={styles.root}>
        <header className={styles.header}>
          <h2 className={styles.title}>{currentFile.name}</h2>
          <span className={styles.meta}>
            {formatSize(currentFile.size)} · {currentFile.author} · {timeAgo(currentFile.createdAt)}
          </span>
          <div className={styles.actions}>
            <Button variant="ghost" size="sm" icon onClick={download} disabled={loading}>
              <Download size={16} />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon
              onClick={copyLink}
              disabled={loading}
              aria-label={copied ? 'Скопировано' : 'Скопировать ссылку'}
              title={copied ? 'Скопировано в буфер обмена' : 'Скопировать ссылку'}
            >
              <Copy size={16} />
            </Button>
          </div>
        </header>
        <div className={styles.body} tabIndex={-1} role="region" aria-label="Содержимое файла">
          {error && (
            <div className={cx(styles.notice, styles.error)}>
              {error}
              {notMarkdown || tooBig ? (
                <Button size="sm" variant="ghost" className={styles.inline} onClick={download}>
                  Скачать «{currentFile.name}»
                </Button>
              ) : null}
            </div>
          )}
          {!error && notMarkdown && (
            <div className={styles.notice}>
              Превью доступно для Markdown-файлов (.md, .markdown).{' '}
              <Button size="sm" variant="ghost" className={styles.inline} onClick={download}>
                Скачать «{currentFile.name}»
              </Button>
            </div>
          )}
          {!error && tooBig && (
            <div className={styles.notice}>
              Файл слишком велик для просмотра ({formatSize(currentFile.size)}).{' '}
              <Button size="sm" variant="ghost" className={styles.inline} onClick={download}>
                Скачать «{currentFile.name}»
              </Button>
            </div>
          )}
          {!error && !notMarkdown && !tooBig && text !== null && (
            <div className={styles.content}>
              <Markdown
                source={text}
                link={(href, children) => {
                  if (!href?.startsWith('file:')) return null;
                  const id = href.slice('file:'.length);
                  return (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void openLinked(id)}
                      aria-label={'Открыть вложение «' + id + '»'}
                    >
                      {children}
                    </Button>
                  );
                }}
              />
            </div>
          )}
          {!error && !notMarkdown && !tooBig && text === null && !loading && (
            <div className={styles.notice}>{'Не удалось прочитать содержимое файла.'}</div>
          )}
        </div>
      </div>
    </Modal>
  );
}
