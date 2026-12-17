/** Превью PDF через unpdf: рендер страниц, навигация, масштаб.
 *
 * Ленивая загрузка — unpdf не в начальный бандл. Read-only, внешние сервисы не используются.
 * Битый или зашифрованный файл — ошибка с кнопкой скачивания.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/shared/ui/Button';
import { ErrorBox } from '@/shared/ui/ErrorBox';
import { Tag } from '@/shared/ui/Tag';
import styles from './FileView.module.css';

interface Props {
  data: Uint8Array;
  name: string;
  size: number;
  onDownload: () => void;
}

/** Лимит на количество страниц для рендера, чтобы не зависнуть на огромном PDF. */
const MAX_PAGES = 200;

/** Масштабы: коэффициент для viewport. */
const SCALES = [0.75, 1, 1.25, 1.5, 2];

export function PdfView({ data, name, onDownload }: Props) {
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [scaleIndex, setScaleIndex] = useState(1); // 1.0
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageLoading, setPageLoading] = useState(false);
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

  const loading = imageUrl === null && error === null && totalPages === 0;

  const scale = SCALES[scaleIndex];

  /** Загрузить документ и отрисовать первую страницу. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setError(null);
      try {
        // dynamic import — unpdf тянется только когда PDF действительно показывают
        const { getDocumentProxy } = await import('unpdf');
        const pdf = await getDocumentProxy(data);
        if (cancelled) return;
        const pages = Math.min(pdf.numPages, MAX_PAGES);
        setTotalPages(pages);
        if (cancelled) return;
        setPage(1);
        // Отрисовать первую страницу
        setPageLoading(true);
        try {
          const { renderPageAsImage } = await import('unpdf');
          const url = await renderPageAsImage(data, 1, {
            scale: SCALES[1],
            toDataURL: true,
            format: 'png',
          });
          if (cancelled) return;
          release();
          prevUrlRef.current = url;
          setImageUrl(url);
        } catch (e) {
          if (cancelled) return;
          setError(e instanceof Error ? e.message : 'Не удалось отобразить страницу.');
        } finally {
          if (!cancelled) setPageLoading(false);
        }
      } catch (e) {
        if (cancelled) return;
        setError(
          e instanceof Error
            ? e.message.includes('password') || e.message.includes('encrypted')
              ? 'PDF защищён паролем — нельзя показать превью.'
              : e.message
            : 'Не удалось прочитать PDF.',
        );
      }
    })();
    return () => {
      cancelled = true;
      if (abortRef.current && !abortRef.current.signal.aborted) abortRef.current.abort();
    };
  }, [data, release]);

  /** Перерисовать страницу при смене номера страницы или масштаба. */
  useEffect(() => {
    if (loading || totalPages === 0 || page < 1 || page > totalPages) return;
    let cancelled = false;
    (async () => {
      setPageLoading(true);
      try {
        const { renderPageAsImage } = await import('unpdf');
        const url = await renderPageAsImage(data, page, {
          scale,
          toDataURL: true,
          format: 'png',
        });
        if (cancelled) return;
        release();
        prevUrlRef.current = url;
        setImageUrl(url);
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Не удалось отобразить страницу.');
      } finally {
        if (!cancelled) setPageLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [page, scaleIndex, data, loading, totalPages, release, scale]);

  if (error) return <ErrorBox className={styles.previewError}>{error}</ErrorBox>;

  return (
    <div className={styles.pdfView}>
      <div className={styles.pdfToolbar}>
        <Tag>{totalPages ? `Страница ${page} из ${totalPages}` : 'PDF'}</Tag>
        <div className={styles.pdfControls}>
          <Button
            variant="ghost"
            size="sm"
            disabled={page <= 1 || pageLoading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            aria-label="Предыдущая страница"
          >
            <ChevronLeft size={16} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={scaleIndex <= 0 || pageLoading}
            onClick={() => setScaleIndex((i) => Math.max(0, i - 1))}
            aria-label="Уменьшить масштаб"
            title={Math.round(scale * 100) + '%'}
          >
            −
          </Button>
          <span className={styles.pdfScale}>{Math.round(scale * 100)}%</span>
          <Button
            variant="ghost"
            size="sm"
            disabled={scaleIndex >= SCALES.length - 1 || pageLoading}
            onClick={() => setScaleIndex((i) => Math.min(SCALES.length - 1, i + 1))}
            aria-label="Увеличить масштаб"
            title={Math.round(scale * 100) + '%'}
          >
            +
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={page >= totalPages || pageLoading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            aria-label="Следующая страница"
          >
            <ChevronRight size={16} />
          </Button>
          <Button variant="ghost" size="sm" icon onClick={onDownload} aria-label={'Скачать ' + name}>
            <Download size={16} />
          </Button>
        </div>
      </div>
      <div className={styles.pdfPageWrap}>
        {pageLoading && <span className={styles.pdfPageLoading}>Рендер страницы {page}…</span>}
        {imageUrl && (
          <div className={styles.pdfPage}>
            <img className={styles.pdfPageImg} src={imageUrl} alt={`Страница ${page} из ${totalPages}`} />
          </div>
        )}
      </div>
    </div>
  );
}
