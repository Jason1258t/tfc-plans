import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button, ErrorBox } from '@/shared/ui';
import { cx } from '@/shared/lib';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import { DevError, devApi, type SessionInfo } from '../../model/api';
import { useWorkerSession } from '../../model/useWorkerSession';
import { WorkerTranscript } from './WorkerTranscript';
import styles from './WorkerSession.module.css';

const reportMarkdown: Components = {
  pre: ({ node: _node, ...props }) => <pre {...props} tabIndex={0} aria-label="Блок кода отчёта" />,
  table: ({ node: _node, ...props }) => (
    <div className={styles.reportTable} role="region" aria-label="Таблица отчёта" tabIndex={0}>
      <table {...props} />
    </div>
  ),
};

/** Живой журнал только текущей попытки; история не открывает трансляцию. */
export function WorkerSession({ taskId, attempt }: { taskId: number; attempt?: number }) {
  const { live, online, error } = useWorkerSession(taskId);
  const shown = live && (attempt === undefined || live.attempt === attempt) ? live : null;
  return (
    <div className={styles.session}>
      <WorkerTranscript events={shown?.events ?? []} cut={shown?.cut ?? 0} follow online={online} error={error} />
    </div>
  );
}

/** Сохранённый отчёт одной попытки доступен и без связи с воркером. Родитель монтирует его по раскрытию. */
export function WorkerAttemptReport({ taskId, attempt }: { taskId: number; attempt: string }) {
  const [result, setResult] = useState<{ info?: SessionInfo; error?: string } | null>(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    devApi.session(taskId, attempt).then(
      (info) => active && setResult({ info }),
      (e: Error) =>
        active &&
        setResult({
          error:
            e instanceof DevError && e.status === 404
              ? 'Отчёт этой попытки ещё не сохранён на сервере. Попробуйте обновить позже.'
              : e.message,
        }),
    );
    return () => {
      active = false;
    };
  }, [taskId, attempt, refresh]);
  const info = result?.info;
  /** Последнее текстовое сообщение модели — общий итоговый ответ, а именно «отчёт» задачи. */
  const lastMessage = info?.events.filter((e) => e.k === 'text' && e.text?.trim()).at(-1);
  return (
    <div className={styles.session} aria-label="Отчёт попытки">
      {!result && (
        <p className={styles.muted} role="status">
          <DotMatrix active pattern="pulse" size={16} /> Загружаю отчёт…
        </p>
      )}
      {result?.error && <ErrorBox>{result.error}</ErrorBox>}
      {info && (
        <>
          {lastMessage && (
            <section className={styles.summary} aria-label="Итоговый отчёт">
              <h2 className={styles.summaryTitle}>Итоговый отчёт</h2>
              <div className={cx(styles.summaryBody, styles.markdown)}>
                <ReactMarkdown remarkPlugins={[remarkGfm]} components={reportMarkdown}>
                  {lastMessage.text}
                </ReactMarkdown>
              </div>
            </section>
          )}
          <WorkerTranscript events={info.events} cut={info.truncated} />
        </>
      )}
      {result && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setResult(null);
            setRefresh((n) => n + 1);
          }}
        >
          <RefreshCw size={14} /> Обновить отчёт
        </Button>
      )}
    </div>
  );
}
