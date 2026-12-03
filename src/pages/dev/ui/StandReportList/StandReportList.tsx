import { Check, Copy, Download, Search as SearchIcon, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FileBadge } from '../../../../components/FileBadge';
import { formatSize } from '@/entities/file';
import { cx, timeAgo } from '@/shared/lib';
import { Button, Search, Tag } from '@/shared/ui';
import type { Report } from '../../model/reports';
import styles from './StandReportList.module.css';

interface Props {
  files: Report[];
  /** ?report=<id> — подсветить и прокрутить */
  focusId: string | null;
  busyId: string | null;
  onDownload: (f: Report) => void;
  onRemove: (f: Report) => void;
}

const VERDICT = {
  passed: { label: 'приёмка пройдена', className: styles.passed },
  failed: { label: 'приёмка провалена', className: styles.failed },
  unknown: { label: 'итог неизвестен', className: styles.unknown },
} as const;

/** Строка для агента: по ней отчёт находится MCP report_get */
const agentLine = (f: Report) =>
  `Отчёт стенда «${f.report.label || f.name}» — tfc-report:${f.id} — ${location.origin}/dev?section=stand&report=${f.id}`;

/** Отчёты стенда (dev #454): решение модели, итог приёмки и состав файлов. */
export function StandReportList({ files, focusId, busyId, onDownload, onRemove }: Props) {
  const [q, setQ] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const focusRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    focusRef.current?.scrollIntoView({ block: 'center' });
  }, [focusId, files.length]);

  const copy = async (f: Report) => {
    const text = agentLine(f);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(f.id);
      setTimeout(() => setCopied((c) => (c === f.id ? null : c)), 1500);
    } catch {
      prompt('Скопируйте вручную:', text);
    }
  };

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = files.filter((f) => {
    const r = f.report;
    const hay =
      `${f.name}\n${f.author}\n${r.label}\n${r.note}\n${r.meta?.decision ?? ''}\n${r.meta?.jobId ?? ''}\n${r.files
        .map((x) => x.name)
        .join('\n')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });

  return (
    <>
      <p className={cx('faint', 'small', styles.note)}>
        Отчёты стенда — что задание проверяло, какое решение приняла модель и чем закончилась приёмка. Рядом лежат кадры
        и снимки экрана, журналы и скрипты сценария. Кнопка <Copy size={12} /> копирует строку для агента.
      </p>
      {files.length > 0 && (
        <div className={styles.bar} role="search" aria-label="Поиск по отчётам стенда">
          <Search className={styles.search}>
            <SearchIcon size={15} className="faint" />
            <input
              placeholder="Название, решение, задание"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Поиск по отчётам стенда"
            />
          </Search>
        </div>
      )}
      {shown.length === 0 ? (
        <div className="empty">
          {files.length ? 'Ничего не найдено' : 'Пока пусто: отчёты появятся после проверок стенда'}
        </div>
      ) : (
        <ul className={styles.list}>
          {shown.map((f) => {
            const r = f.report;
            const verdict = VERDICT[r.meta?.verdict ?? 'unknown'] ?? VERDICT.unknown;
            const files_in = r.files.length;
            return (
              <li
                key={f.id}
                ref={f.id === focusId ? focusRef : undefined}
                className={cx(styles.row, f.id === focusId && styles.focus)}
              >
                <FileBadge
                  className={styles.badge}
                  name={r.label || f.name}
                  type={f.type}
                  onOpen={() => onDownload(f)}
                  disabled={busyId === f.id}
                >
                  <Tag className={verdict.className}>{verdict.label}</Tag>
                  {` · ${formatSize(f.size)} · ${f.author}, ${timeAgo(f.createdAt)}`}
                  {files_in > 0 && ` · файлов: ${files_in}`}
                  {r.meta?.jobId && <span className={cx(styles.job, 'faint')}> · {r.meta.jobId}</span>}
                  {r.meta?.decision && <span className={styles.decision}>«{r.meta.decision}»</span>}
                </FileBadge>
                <Button
                  variant="ghost"
                  size="sm"
                  icon
                  onClick={() => copy(f)}
                  aria-label={`Скопировать для агента: ${r.label || f.name}`}
                  title="Скопировать для агента (id и ссылка)"
                >
                  {copied === f.id ? <Check size={15} /> : <Copy size={15} />}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon
                  onClick={() => onDownload(f)}
                  disabled={busyId === f.id}
                  aria-label={`Скачать ${r.label || f.name}`}
                  title="Скачать"
                >
                  <Download size={15} />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon
                  onClick={() => confirm(`Удалить «${r.label || f.name}»?`) && onRemove(f)}
                  disabled={busyId === f.id}
                  aria-label={`Удалить ${r.label || f.name}`}
                  title="Удалить"
                >
                  <Trash2 size={15} />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
