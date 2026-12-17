/** Превью PDF через unpdf: рендер страниц, навигация, масштаб.
 *
 * Ленивая загрузка — unpdf не в начальный бандл. Read-only, внешние сервисы не используются.
 * Битый или зашифрованный файл — ошибка с кнопкой скачивания.
 */
import { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'unpdf/pdfjs';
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
  const [scaleIndex, setScaleIndex] = useState(1);
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageLoading, setPageLoading] = useState(false);

  const totalPages = document ? Math.min(document.numPages, MAX_PAGES) : 0;
  const scale = SCALES[scaleIndex];

  useEffect(() => {
    let cancelled = false;
    let proxy: PDFDocumentProxy | null = null;
    void (async () => {
      try {
        const { getDocumentProxy } = await import('unpdf');
        if (cancelled) return;
        // PDF.js может передать ArrayBuffer воркеру. Оригинал нужен скачиванию, а proxy — всем страницам.
        proxy = await getDocumentProxy(data.slice());
        if (cancelled) {
          await proxy.loadingTask.destroy().catch(() => undefined);
          return;
        }
        setDocument(proxy);
        setPage(1);
        setError(null);
      } catch (reason) {
        if (cancelled) return;
        const message = reason instanceof Error ? reason.message : String(reason);
        setError(
          /password|encrypted/i.test(message)
            ? 'PDF защищён паролем — нельзя показать превью.'
            : 'Не удалось прочитать PDF. Файл может быть повреждён.',
        );
      }
    })();
    return () => {
      cancelled = true;
      if (proxy) void proxy.loadingTask.destroy().catch(() => undefined);
    };
  }, [data]);

  useEffect(() => {
    if (!document || page > totalPages) return;
    let cancelled = false;
    void (async () => {
      setPageLoading(true);
      try {
        const { renderPageAsImage } = await import('unpdf');
        if (cancelled) return;
        const url = await renderPageAsImage(document, page, { scale, toDataURL: true, format: 'png' });
        if (!cancelled) setImageUrl(url);
      } catch {
        if (!cancelled) setError('Не удалось отобразить страницу PDF.');
      } finally {
        if (!cancelled) setPageLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [document, page, scale, totalPages]);

  if (error)
    return (
      <div>
        <ErrorBox className={styles.previewError}>{error}</ErrorBox>
        <Button size="sm" onClick={onDownload} aria-label={'Скачать ' + name}>
          Скачать PDF
        </Button>
      </div>
    );
  if (!document) return <p role="status">Загрузка PDF…</p>;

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
