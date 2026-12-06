import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, ErrorBox } from '@/shared/ui';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import { DevError, devApi, type SessionInfo } from '../../model/api';
import { useWorkerSession } from '../../model/useWorkerSession';
import { WorkerTranscript } from './WorkerTranscript';
import styles from './WorkerSession.module.css';

/** Живой журнал только текущей попытки; история не открывает трансляцию. */
export function WorkerSession({ taskId, attempt }: { taskId: number; attempt?: number }) {
  const { live, online, error, log, requestLog } = useWorkerSession(taskId);
  const shown = live && (attempt === undefined || live.attempt === attempt) ? live : null;
  return (
    <div className={styles.session}>
      <WorkerTranscript events={shown?.events ?? []} cut={shown?.cut ?? 0} follow online={online} error={error} />
      <div className={styles.logHead}>
        <Button size="sm" variant="ghost" onClick={requestLog} disabled={!online || log?.state === 'pending'}>
          <DotMatrix active={online && !error && log?.state === 'pending'} pattern="scan" size={16} /> Свежий лог
        </Button>
        <span className={styles.muted} role="status" aria-label="Состояние журнала">
          {log?.state === 'pending' ? 'Запрашиваю у воркера…' : 'Последние 256 КиБ журнала по запросу'}
        </span>
      </div>
      {log?.state === 'error' && <ErrorBox>{log.text}</ErrorBox>}
      {log?.state === 'done' && (
        <pre className={styles.log} aria-label="Журнал воркера" tabIndex={0}>
          {log.text || 'Журнал попытки пуст'}
        </pre>
      )}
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
  return (
    <div className={styles.session} aria-label="Отчёт попытки">
      {!result && (
        <p className={styles.muted} role="status">
          <DotMatrix active pattern="pulse" size={16} /> Загружаю отчёт…
        </p>
      )}
      {result?.error && <ErrorBox>{result.error}</ErrorBox>}
      {info && <WorkerTranscript events={info.events} cut={info.truncated} />}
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
