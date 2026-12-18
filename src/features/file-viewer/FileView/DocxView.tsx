/** Превью DOCX через mammoth → HTML.
 *
 * Ленивая загрузка — mammoth не в начальный бандл. Read-only, внешние сервисы не используются.
 * Сложные таблицы, колонтитулы и некоторые стили могут отображаться иначе, чем в Word.
 * Ошибка конвертации — fallback со скачиванием.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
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

export function DocxView({ data, name, onDownload }: Props): ReactNode {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Конвертация DOCX в HTML
  useEffect(() => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    (async () => {
      await Promise.resolve();
      setError(null);
      try {
        // dynamic import — mammoth тянется только когда DOCX действительно показывают
        const mammoth = await import('mammoth');
        const result = await mammoth.convertToHtml({ arrayBuffer: data as unknown as ArrayBuffer });
        if (ctrl.signal.aborted) return;
        setHtml(result.value || '');
      } catch {
        if (ctrl.signal.aborted) return;
        setError('Не удалось прочитать DOCX. Файл может быть повреждён.');
      }
    })();
    return () => {
      if (!ctrl.signal.aborted) ctrl.abort();
    };
  }, [data]);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const loading = html === null && error === null;
  if (loading) return <span className={styles.previewLoading}>Загрузка DOCX…</span>;
  if (error)
    return (
      <div>
        <ErrorBox className={styles.previewError}>{error}</ErrorBox>
        <Button size="sm" onClick={onDownload} aria-label={'Скачать ' + name}>
          Скачать DOCX
        </Button>
      </div>
    );
  if (html === null) return null;

  return (
    <div className={styles.docxView}>
      <div className={styles.docxHead}>
        <Tag>Только для чтения</Tag>
        <span className={styles.docxNote}>
          Вёрстка конвертирована из DOCX — сложные таблицы, колонтитулы и некоторые стили могут отображаться иначе, чем
          в Word.
        </span>
      </div>
      <div className={styles.docxContent} dangerouslySetInnerHTML={{ __html: html }} />
      <Button variant="ghost" size="sm" icon onClick={onDownload} aria-label={'Скачать ' + name}>
        <Download size={16} />
      </Button>
    </div>
  );
}
