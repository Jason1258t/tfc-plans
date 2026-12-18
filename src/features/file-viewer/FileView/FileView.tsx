/** Универсальный просмотрщик файла: берёт байты + имя и сам выбирает адаптер через previewFor.
 *
 * Поддерживает то же, что и ArchiveView — отдельный файл и запись из ZIP.
 * Адаптеры PDF и DOCX грузятся лениво (React.lazy), текст — нативный TextDecoder.
 * Не выполняет макросы/HTML/скрипты, не отправляет документ на внешние сервисы.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import { previewFor, type PreviewKind } from '../index';
import { IMAGE_LIMIT } from '../limits';
import { previewTooLarge } from '../preview';
import { TextView } from './TextView';
import { Button } from '@/shared/ui/Button';
import { ErrorBox } from '@/shared/ui/ErrorBox';
import { Tag } from '@/shared/ui/Tag';
import styles from './FileView.module.css';

const PdfView = lazy(() => import('./PdfView').then((mod) => ({ default: mod.PdfView })));
const DocxView = lazy(() => import('./DocxView').then((mod) => ({ default: mod.DocxView })));

/** Внешние пропсы FileView. */
export interface FileViewProps {
  /** Байты файла (из файлового хранилища или из записи архива). */
  data: Uint8Array;
  /** Имя файла с расширением. */
  name: string;
  /** MIME-тип, если известен. */
  type?: string;
  /** Размер файла, Б. */
  size: number;
  /** Скачать исходный файл. */
  onDownload: () => void;
}

/** Универсальный просмотрщик: текст, PDF, DOCX, изображение — или только скачивание. */
export function FileView({ data, name, type, size, onDownload }: FileViewProps): ReactNode {
  const kind = useMemo(() => previewFor({ name, type, size }), [name, type, size]);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const prevUrlRef = useRef<string | null>(null);

  const release = useCallback(() => {
    if (prevUrlRef.current) {
      URL.revokeObjectURL(prevUrlRef.current);
      prevUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      release();
      if (abortRef.current) abortRef.current.abort();
    };
  }, [release]);

  const loading = kind === 'image' && imageUrl === null && error === null;

  useEffect(() => {
    if (kind !== 'image') return;
    let cancelled = false;
    let ctrl: AbortController | null = null;
    (async () => {
      ctrl = new AbortController();
      abortRef.current = ctrl;
      setError(null);
      try {
        if (size > IMAGE_LIMIT) {
          throw new Error('Изображение слишком велико для превью.');
        }
        const blob = new Blob([data as unknown as BlobPart], { type: type || 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        if (cancelled) return;
        prevUrlRef.current = url;
        setImageUrl(url);
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Не удалось показать изображение.');
      }
    })();
    return () => {
      cancelled = true;
      if (ctrl && !ctrl.signal.aborted) ctrl.abort();
    };
  }, [data, size, type, kind]);

  const tooBig = previewTooLarge(kind, size);

  if (tooBig) {
    return (
      <div className={styles.previewUnsupportedWrap}>
        <Tag>Файл слишком велик для превью</Tag>
        <Button variant="ghost" size="sm" icon onClick={onDownload} aria-label={'Скачать ' + name}>
          <Download size={16} />
        </Button>
      </div>
    );
  }

  if (loading) return <span className={styles.previewLoading}>Загрузка превью…</span>;
  if (error) return <ErrorBox className={styles.previewError}>{error}</ErrorBox>;

  switch (kind) {
    case 'image':
      if (!imageUrl) return <span className={styles.previewLoading}>Загрузка изображения…</span>;
      return (
        <div className={styles.previewImageWrap}>
          <img className={styles.previewImage} src={imageUrl} alt={name} />
          <Button variant="ghost" size="sm" icon onClick={onDownload} aria-label={'Скачать ' + name}>
            <Download size={16} />
          </Button>
        </div>
      );
    case 'text':
    case 'markdown':
      return <TextView data={data} name={name} size={size} onDownload={onDownload} isMarkdown={kind === 'markdown'} />;
    case 'pdf':
      return (
        <Suspense fallback={<span className={styles.previewLoading}>Загрузка PDF…</span>}>
          <PdfView data={data} name={name} size={size} onDownload={onDownload} />
        </Suspense>
      );
    case 'docx':
      return (
        <Suspense fallback={<span className={styles.previewLoading}>Загрузка DOCX…</span>}>
          <DocxView data={data} name={name} size={size} onDownload={onDownload} />
        </Suspense>
      );
    case 'archive':
    case 'binary':
    case 'unsupported':
      return (
        <div className={styles.previewUnsupportedWrap}>
          <Tag>{kindLabel(kind)}</Tag>
          <Button variant="ghost" size="sm" icon onClick={onDownload} aria-label={'Скачать ' + name}>
            <Download size={16} />
          </Button>
        </div>
      );
  }
  return null;
}

function kindLabel(kind: PreviewKind): string {
  switch (kind) {
    case 'image':
      return 'Изображение';
    case 'text':
      return 'Текст';
    case 'markdown':
      return 'Markdown';
    case 'archive':
      return 'Вложенный архив';
    case 'pdf':
      return 'PDF';
    case 'docx':
      return 'DOCX';
    case 'binary':
      return 'Бинарный файл';
    case 'unsupported':
      return 'Не поддерживается';
  }
}
