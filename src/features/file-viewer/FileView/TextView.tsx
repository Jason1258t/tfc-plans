/** Превью текстового файла: txt, log, json, код и прочее.
 *
 * Декодирование с определением кодировки по BOM (UTF-8, UTF-16 LE/BE),
 * fallback на Windows-1251 для русских файлов без BOM. Лимит 2 МБ.
 * Read-only: не сохраняет документ неявно.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import { Markdown } from '@/components/Markdown';
import { Button } from '@/shared/ui/Button';
import { ErrorBox } from '@/shared/ui/ErrorBox';
import { TEXT_LIMIT } from '../limits';
import styles from './FileView.module.css';

interface Props {
  data: Uint8Array;
  name: string;
  size: number;
  onDownload: () => void;
  isMarkdown?: boolean;
}

/** Определить кодировку по BOM или декодировать как UTF-8 с fallback на Windows-1251. */
function decodeText(bytes: Uint8Array): string {
  // UTF-8 BOM: EF BB BF
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  // UTF-16 LE BOM: FF FE
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  // UTF-16 BE BOM: FE FF
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  // Пробуем UTF-8 строго; при ошибке — Windows-1251 для русских файлов.
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1251', { fatal: false }).decode(bytes);
  }
}

export function TextView({ data, name, size, onDownload, isMarkdown }: Props): ReactNode {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  // Загрузка и декодирование текста
  useEffect(() => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    (async () => {
      await Promise.resolve();
      setError(null);
      try {
        if (size > TEXT_LIMIT) {
          throw new Error('Файл слишком велик для просмотра.');
        }
        const t = decodeText(data);
        if (ctrl.signal.aborted) return;
        setText(t);
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setError(e instanceof Error ? e.message : 'Не удалось прочитать файл.');
      }
    })();
    return () => {
      if (!ctrl.signal.aborted) ctrl.abort();
    };
  }, [data, size]);

  const loading = text === null && error === null;
  if (loading) return <span className={styles.previewLoading}>Загрузка превью…</span>;
  if (error) return <ErrorBox className={styles.previewError}>{error}</ErrorBox>;
  if (text === null) return null;

  const ext = name.split('.').at(-1)?.toLowerCase() ?? '';
  const isJson = ext === 'json' || ext === 'json5';

  return (
    <div className={styles.previewTextWrap}>
      {isMarkdown ? (
        <Markdown source={text} inline />
      ) : (
        <pre className={styles.previewPre} spellCheck={false}>
          <code>{text}</code>
        </pre>
      )}
      {isJson && (
        <p className={styles.previewHint}>
          JSON-файл — только просмотр. Редактировать можно в редакторе задачи или схемы.
        </p>
      )}
      <Button variant="ghost" size="sm" icon onClick={onDownload} aria-label={'Скачать ' + name}>
        <Download size={16} />
      </Button>
    </div>
  );
}
