import { RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cx } from '@/shared/lib';
import { Button, ErrorBox } from '@/shared/ui';
import { devApi, type SessionEvent, type SessionInfo, type SessionMeta } from '../../model/api';
import { STORED_DELAY_MS, useWorkerSession, type LiveSession } from '../../model/useWorkerSession';
import { fmtDateTime, fmtOutcome, fmtTime } from '../../model/workerFormat';
import styles from './WorkerSession.module.css';

interface Props {
  taskId: number;
  /** Задача выполняется воркером сейчас — по живому снимку */
  running: boolean;
}

type View = { kind: 'live' } | { kind: 'stored'; meta: SessionMeta };

/**
 * Раздел «Сессия воркера» в карточке задачи: живой транскрипт текущей попытки (трансляция открыта, пока раздел
 * открыт), завершённые сессии (итоги лежат на сервере сборки) и «Свежий лог» — последние 256 КиБ журнала попытки
 * воркер отдаёт по запросу. Текст ассистента и вызовы инструментов приходят уже без секретов.
 */
export function WorkerSession({ taskId, running }: Props) {
  const { live, online, error, log, requestLog } = useWorkerSession(taskId);
  const [view, setView] = useState<View>({ kind: 'live' });
  const [sessions, setSessions] = useState<SessionMeta[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [stored, setStored] = useState<{ attempt: string; info: SessionInfo | null; error: string | null } | null>(
    null,
  );

  useEffect(() => {
    let actual = true;
    devApi.sessions(taskId).then(
      (list) => actual && (setSessions(list), setListError(null)),
      (e) => actual && setListError((e as Error).message),
    );
    return () => {
      actual = false;
    };
  }, [taskId, refresh]);

  // Попытка закончилась: воркер заливает итог на сервер — через несколько секунд он появится в списке
  const ended = live?.events.some((e) => e.k === 'end') ?? false;
  useEffect(() => {
    if (!ended) return;
    const timer = setTimeout(() => setRefresh((n) => n + 1), STORED_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ended]);

  const openStored = async (meta: SessionMeta) => {
    setView({ kind: 'stored', meta });
    setStored({ attempt: meta.attempt, info: null, error: null });
    const patch = (next: { info: SessionInfo | null; error: string | null }) =>
      setStored((s) => (s?.attempt === meta.attempt ? { attempt: meta.attempt, ...next } : s));
    try {
      patch({ info: await devApi.session(taskId, meta.attempt), error: null });
    } catch (e) {
      patch({ info: null, error: (e as Error).message });
    }
  };

  // Одна строка состояния над списком: что за попытка, идёт ли, в канале ли воркер
  const end = live?.events.find((e) => e.k === 'end');
  const lastAt = live?.events.at(-1)?.t;
  const state: string[] = [];
  if (view.kind === 'stored') {
    state.push(`Попытка ${view.meta.number} · ${fmtOutcome(view.meta.outcome)}`);
    if (view.meta.startedAt) state.push(`${fmtDateTime(view.meta.startedAt)} – ${fmtDateTime(view.meta.finishedAt)}`);
  } else if (!live) state.push(running ? 'Попытка идёт — транскрипт появится с первым событием' : 'Живой попытки нет');
  else if (end) state.push(`Попытка ${live.attempt} завершена — ${fmtOutcome(end.outcome)}`);
  else {
    state.push(`Попытка ${live.attempt} идёт`);
    if (lastAt) state.push(`последнее событие ${fmtTime(lastAt)}`);
  }
  state.push(error ? `нет связи с сервером (${error})` : online ? 'воркер в канале' : 'воркер вне канала');

  /** Что показано в списке: живой хвост или выбранная завершённая сессия */
  let shown: LiveSession | null = null;
  if (view.kind === 'live') shown = live;
  else if (stored?.info)
    shown = { attempt: view.meta.number, gen: 0, cut: stored.info.truncated, events: stored.info.events };

  return (
    <div className={styles.session} data-session-view={view.kind} data-session-online={online ? 'true' : 'false'}>
      <p
        className={cx(styles.state, (error || (!online && view.kind === 'live')) && styles.offline)}
        aria-label="Состояние сессии"
      >
        {state.join(' · ')}
      </p>

      <div className={styles.views} role="group" aria-label="Откуда транскрипт">
        <Button
          size="sm"
          variant="ghost"
          className={cx(styles.view, view.kind === 'live' && styles.active)}
          aria-pressed={view.kind === 'live'}
          onClick={() => setView({ kind: 'live' })}
        >
          Живая попытка
        </Button>
        {sessions?.map((s) => (
          <Button
            key={s.attempt}
            size="sm"
            variant="ghost"
            className={cx(styles.view, view.kind === 'stored' && view.meta.attempt === s.attempt && styles.active)}
            aria-pressed={view.kind === 'stored' && view.meta.attempt === s.attempt}
            aria-label={`Сессия: попытка ${s.number}, ${fmtOutcome(s.outcome)}`}
            onClick={() => void openStored(s)}
          >
            Попытка {s.number} · {fmtOutcome(s.outcome)}
          </Button>
        ))}
      </div>
      {listError ? (
        <ErrorBox>{listError}</ErrorBox>
      ) : sessions && !sessions.length ? (
        <p className={styles.muted}>Завершённых сессий нет: воркер ещё не заканчивал эту задачу.</p>
      ) : null}

      {view.kind === 'stored' && stored?.error && <ErrorBox>{stored.error}</ErrorBox>}
      {view.kind === 'stored' && stored && !stored.info && !stored.error && (
        <p className={styles.muted}>Загружаю сессию…</p>
      )}
      {shown ? (
        <Transcript events={shown.events} cut={shown.cut} />
      ) : view.kind === 'live' ? (
        <p className={styles.muted} role="status">
          {online
            ? 'Живого транскрипта пока нет: события появятся, когда воркер пришлёт хвост попытки.'
            : 'Воркер вне канала: живой транскрипт появится, когда он подключится к серверу.'}
        </p>
      ) : null}

      <div className={styles.logHead}>
        <Button
          size="sm"
          variant="ghost"
          onClick={requestLog}
          disabled={log?.state === 'pending'}
          aria-label="Свежий лог"
        >
          <RefreshCw size={14} /> Свежий лог
        </Button>
        <span className={styles.muted} role="status" aria-label="Состояние журнала">
          {log?.state === 'pending'
            ? 'Запрашиваю у воркера…'
            : 'Журнал попытки целиком лежит у воркера: по кнопке он пришлёт последние 256 КиБ'}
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

/** Вид события строке транскрипта: текст ассистента — обычная строка, вызов, ошибка и конец — своим цветом */
const KIND_CLASS: Record<SessionEvent['k'], string | undefined> = {
  text: undefined,
  tool: styles.tool,
  error: styles.error,
  end: styles.end,
};

/** События транскрипта по порядку; прокрутка держится внизу, пока пользователь не ушёл вверх */
function Transcript({ events, cut }: { events: SessionEvent[]; cut: number }) {
  const ref = useRef<HTMLOListElement>(null);
  const stick = useRef(true);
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
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
      >
        {events.length === 0 && <li className={cx(styles.row, styles.muted)}>Событий пока нет.</li>}
        {events.map((e, i) => (
          <li key={i} className={cx(styles.row, KIND_CLASS[e.k])}>
            <time className={styles.time}>{fmtTime(e.t)}</time>
            <span className={styles.body}>
              {e.k === 'tool' && (
                <>
                  <span className={styles.name}>{e.name}</span>{' '}
                </>
              )}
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
