import { RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cx } from '@/shared/lib';
import { Button, ErrorBox } from '@/shared/ui';
import { DevError, devApi, type SessionEvent, type SessionInfo } from '../../model/api';
import { useWorkerSession } from '../../model/useWorkerSession';
import { fmtOutcome, fmtTime } from '../../model/workerFormat';
import styles from './WorkerSession.module.css';

/** Живой журнал только текущей попытки; история не открывает трансляцию. */
export function WorkerSession({ taskId, attempt }: { taskId: number; attempt?: number }) {
  const { live, online, error, log, requestLog } = useWorkerSession(taskId);
  const shown = live && (attempt === undefined || live.attempt === attempt) ? live : null;
  const end = shown?.events.find((e) => e.k === 'end');
  return (
    <div className={styles.session}>
      <p className={cx(styles.state, (!online || error) && styles.offline)} role="status">
        {error
          ? `Нет связи с сервером: ${error}`
          : end
            ? `Попытка завершена — ${fmtOutcome(end.outcome)}`
            : online
              ? 'Живой журнал подключён'
              : 'Живой журнал не подключён — ожидаю связь с воркером'}
      </p>
      {shown ? (
        <Transcript events={shown.events} cut={shown.cut} follow />
      ) : (
        <p className={styles.muted}>Последние события появятся, когда воркер пришлёт журнал этой попытки.</p>
      )}
      <div className={styles.logHead}>
        <Button size="sm" variant="ghost" onClick={requestLog} disabled={!online || log?.state === 'pending'}>
          <RefreshCw size={14} /> Свежий лог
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
  const summary = info?.events.findLast((e) => e.k === 'text' && e.text?.trim())?.text;
  return (
    <div className={styles.session} aria-label="Отчёт попытки">
      {!result && (
        <p className={styles.muted} role="status">
          Загружаю отчёт…
        </p>
      )}
      {result?.error && <ErrorBox>{result.error}</ErrorBox>}
      {summary && (
        <div className={styles.summary}>
          <h4>Последнее сообщение</h4>
          <div>{summary}</div>
        </div>
      )}
      {info && <Transcript events={info.events} cut={info.truncated} />}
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

const KIND_CLASS: Record<SessionEvent['k'], string | undefined> = {
  text: undefined,
  tool: styles.tool,
  error: styles.error,
  end: styles.end,
};

/** Живые события следуют за концом списка, пока пользователь не прокрутил вверх. Отчёт читается с начала. */
function Transcript({ events, cut, follow = false }: { events: SessionEvent[]; cut: number; follow?: boolean }) {
  const ref = useRef<HTMLOListElement>(null);
  const stick = useRef(follow);
  useEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [events]);
  return (
    <>
      {cut > 0 && <p className={styles.muted}>Показаны последние события — раньше было ещё {cut}.</p>}
      <ol
        ref={ref}
        className={styles.transcript}
        tabIndex={0}
        aria-label="Транскрипт сессии"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = follow && el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
      >
        {events.length === 0 && <li className={cx(styles.row, styles.muted)}>Событий пока нет.</li>}
        {events.map((e, i) => (
          <li key={i} className={cx(styles.row, KIND_CLASS[e.k])}>
            <time className={styles.time}>{fmtTime(e.t)}</time>
            <span className={styles.body}>
              {e.k === 'tool' && <span className={styles.name}>{e.name} </span>}
              {e.k === 'tool' ? e.title : e.k === 'end' ? `Попытка завершена — ${fmtOutcome(e.outcome)}` : e.text}
              {e.k === 'tool' && e.status && e.status !== 'completed' && (
                <span className={styles.status}> {e.status}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
