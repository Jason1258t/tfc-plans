import { Copy, Download } from 'lucide-react';
import { type ReactElement, useEffect, useState } from 'react';
import { Markdown } from '@/components/Markdown';
import { formatSize } from '@/entities/file';
import { cx, hasEquivalentFileRecord, timeAgo } from '@/shared/lib';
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
  /** Страница использует тот же просмотр поддерживаемых форматов, что и при прямом клике. */
  renderNative?: (file: TaskFile, onBack: () => void) => ReactElement | null;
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
export function FilePreview({ file: initialFile, source, onClose, renderNative }: Props) {
  const [markdownFile, setMarkdownFile] = useState(initialFile);
  const [linkedSelection, setLinkedSelection] = useState<TaskFile | null>(null);
  const linkedFile = linkedSelection
    ? source.isCurrent
      ? hasEquivalentFileRecord(source.files, linkedSelection)
        ? linkedSelection
        : undefined
      : source.files.find((file) => file.id === linkedSelection.id)
    : undefined;
  const currentFile = linkedFile ?? markdownFile;
  const available = !source.isCurrent || (source.enabled && hasEquivalentFileRecord(source.files, currentFile));
  const onBack = () => {
    setLinkedSelection(null);
    setActionError(null);
    setCopiedFileId(null);
  };
  const [preview, setPreview] = useState<{
    file: TaskFile;
    urlFor: FileSource['url'];
    text: string | null;
    error: string | null;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedFileId, setCopiedFileId] = useState<string | null>(null);
  const copied = copiedFileId === currentFile.id;
  const urlFor = source.url;
  const isCurrent = source.isCurrent;
  const tooBig = currentFile.size > PREVIEW_TEXT_LIMIT;
  const notMarkdown = !MD_EXT.test(currentFile.name);
  const activePreview = available && preview?.file === currentFile && preview.urlFor === urlFor ? preview : null;
  const loading = available && !tooBig && !notMarkdown && activePreview === null;
  const text = activePreview?.text ?? null;
  const error = activePreview?.error;

  useEffect(() => {
    if (!available || tooBig || notMarkdown) return;
    const controller = new AbortController();
    const { signal } = controller;
    // URL принадлежит FileSource и может использоваться галереей или соседним окном.
    void (async () => {
      try {
        const url = await urlFor(currentFile);
        if (signal.aborted) return;
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error(`Статус ${response.status}`);
        const content = await response.text();
        if (!signal.aborted && (!isCurrent || isCurrent(currentFile))) {
          setPreview({ file: currentFile, urlFor, text: content, error: null });
        }
      } catch (reason) {
        if (!signal.aborted)
          setPreview({
            file: currentFile,
            urlFor,
            text: null,
            error: reason instanceof Error ? reason.message : 'Не удалось прочитать файл.',
          });
      }
    })();
    return () => controller.abort();
  }, [available, currentFile, isCurrent, notMarkdown, tooBig, urlFor]);

  useEffect(() => {
    if (!copiedFileId) return;
    const timer = setTimeout(() => setCopiedFileId(null), 1500);
    return () => clearTimeout(timer);
  }, [copiedFileId]);

  const download = async () => {
    try {
      await source.download(currentFile);
      toast.success('Скачивается «' + currentFile.name + '»');
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Не удалось скачать файл.');
    }
  };

  const copyLink = async () => {
    try {
      const url = await source.url(currentFile);
      await navigator.clipboard.writeText(url);
      setCopiedFileId(currentFile.id);
    } catch {
      toast.error('Не удалось скопировать ссылку.');
    }
  };

  /** Открыть связанное вложение задачи по ссылке file:<id> в том же оверлее. */
  const openLinked = (id: string) => {
    const linked = source.files.find((f) => f.id === id);
    if (!linked) {
      setActionError('Ссылка ведёт на отсутствующий файл вложения.');
      return;
    }
    setActionError(null);
    setCopiedFileId(null);
    if (MD_EXT.test(linked.name)) {
      setLinkedSelection(null);
      setMarkdownFile(linked);
    } else {
      setLinkedSelection(linked);
    }
  };

  const nativePreview = linkedFile ? renderNative?.(linkedFile, onBack) : null;
  if (nativePreview) return nativePreview;
  const dismiss = linkedSelection ? onBack : onClose;
  const message =
    actionError ??
    (linkedSelection && !linkedFile
      ? 'Ссылка ведёт на отсутствующий файл вложения.'
      : !available
        ? 'Вложение больше недоступно.'
        : null);

  if (loading) {
    return (
      <Modal wide onClose={dismiss} title={currentFile.name}>
        <div className={styles.loading}>
          <span role="status">Загрузка…</span>
        </div>
      </Modal>
    );
  }

  return (
    <Modal wide onClose={dismiss} title={currentFile.name}>
      <div className={styles.root}>
        <header className={styles.header}>
          <h2 className={styles.title}>{currentFile.name}</h2>
          <span className={styles.meta}>
            {formatSize(currentFile.size)} · {currentFile.author} · {timeAgo(currentFile.createdAt)}
          </span>
          <div className={styles.actions}>
            <Button variant="ghost" size="sm" icon onClick={download} aria-label={'Скачать ' + currentFile.name}>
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
          {message && (
            <p className={cx(styles.notice, styles.error)} role="alert">
              {message}
            </p>
          )}
          {error && (
            <div className={cx(styles.notice, styles.error)}>
              {error}
              <Button size="sm" variant="ghost" className={styles.inline} onClick={download}>
                Скачать «{currentFile.name}»
              </Button>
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
