import { ArrowDown, Check, CircleAlert, TerminalSquare } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/cyrillic-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/cyrillic-500.css';
import { cx } from '@/shared/lib';
import { Button } from '@/shared/ui';
import { AgentStatus } from '../AgentStatus';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { SessionEvent } from '../../model/api';
import { SESSION_STATUS } from '../../model/sessionEvents';
import { fmtOutcome, fmtTime } from '../../model/workerFormat';
import styles from './WorkerSession.module.css';

/** Терминальная лента общая для живой сессии и сохранённых попыток. */
export function WorkerTranscript({
  events,
  cut,
  follow = false,
  online,
  error,
}: {
  events: SessionEvent[];
  cut: number;
  follow?: boolean;
  online?: boolean;
  error?: string | null;
}) {
  const ref = useRef<HTMLOListElement>(null);
  const stick = useRef(follow);
  const [following, setFollowing] = useState(follow);
  const end = events.findLast((event) => event.k === 'end');
  const activity = events.findLast((event) => event.k === 'activity');
  /** Модель и агент текущей сессии — из последнего события сессии, а не из настроек по умолчанию */
  const sessionEvent = events.findLast((event) => event.k === 'session');
  const sessionModel = sessionEvent?.model ?? null;
  const sessionAgent = sessionEvent?.agent ?? null;
  const connected = online === true && !error;
  const active =
    follow && connected && !end && ['starting', 'generating', 'reasoning', 'tool'].includes(activity?.status ?? '');
  const state = error
    ? `Нет связи: ${error}`
    : end
      ? `Попытка завершена — ${fmtOutcome(end.outcome)}`
      : !follow
        ? 'Сохранённый отчёт'
        : !connected
          ? 'Нет связи с воркером'
          : (SESSION_STATUS[activity?.status ?? ''] ?? 'Ожидает события OpenCode');
  useEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [events]);
  const last = () => {
    stick.current = true;
    setFollowing(true);
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  };
  return (
    <div className={styles.terminal} data-live={follow} data-error={Boolean(error) || end?.outcome === 'failed'}>
      <div className={styles.terminalHead}>
        <span className={styles.identity}>
          <TerminalSquare size={16} />
          <b>OpenCode</b>
          <span>/ сессия воркера</span>
          {sessionModel && <span>{sessionModel}</span>}
          {sessionAgent && <span>{sessionAgent}</span>}
        </span>
        <span className={styles.connection} data-online={connected}>
          {follow ? (connected ? 'На связи' : 'Нет связи') : 'Архив'}
        </span>
      </div>
      <div className={styles.activity} data-active={active} role="status">
        <AgentStatus
          active={active}
          status={activity?.status}
          label={state}
          tool={events.findLast((event) => event.k === 'tool' && event.status === 'running')}
        />
      </div>
      {cut > 0 && <p className={styles.notice}>Ранние события не вошли в этот фрагмент ({cut}).</p>}
      <ol
        ref={ref}
        className={styles.transcript}
        tabIndex={0}
        aria-label="Транскрипт сессии"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = follow && el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          setFollowing(stick.current);
        }}
      >
        {events.filter((event) => event.k !== 'activity').length === 0 && (
          <li className={styles.empty}>Вывод появится после начала сессии.</li>
        )}
        {events
          .filter((event) => event.k !== 'activity')
          .map((event, index) => (
            <li key={event.id ?? index} className={styles.row} data-kind={event.k} data-status={event.status}>
              <TranscriptBlock event={event} animate={Boolean(follow && connected && !end)} />
              {event.truncated && (
                <p className={styles.notice}>Вывод сокращён по размеру. Подробности — в журнале попытки.</p>
              )}
            </li>
          ))}
      </ol>
      {follow && !following && (
        <div className={styles.follow}>
          <Button size="sm" variant="ghost" onClick={last}>
            <ArrowDown size={14} /> К последнему
          </Button>
        </div>
      )}
    </div>
  );
}

function TranscriptBlock({ event: e, animate }: { event: SessionEvent; animate: boolean }) {
  const time = <time className={styles.time}>{fmtTime(e.t)}</time>;
  if (e.k === 'session')
    return (
      <div className={styles.sessionInfo} data-child={Boolean(e.parentID)}>
        <div className={styles.messageHead}>
          <TerminalSquare size={14} />
          <b>{e.parentID ? 'Исполнитель' : 'Ведущий'}</b>
          <span>{e.agent || 'OpenCode'}</span>
          {time}
        </div>
        {e.model && <div className={styles.model}>{e.model}</div>}
        {e.title && <p className={styles.muted}>{e.title}</p>}
        {e.tierNotice && <p className={styles.tierNotice}>{e.tierNotice}</p>}
      </div>
    );
  if (e.k === 'tool')
    return (
      <details className={styles.tool}>
        <summary>
          <DotMatrix active={animate && e.status === 'running'} pattern="scan" size={16} />
          <b>{e.name ?? 'Инструмент'}</b>
          {e.parentID && e.agent && <span className={styles.source}>{e.agent}</span>}
          <span className={styles.toolTitle}>{e.title}</span>
          <span className={styles.toolStatus}>{SESSION_STATUS[e.status ?? ''] ?? e.status}</span>
          {time}
        </summary>
        {e.input && (
          <div className={styles.toolSection}>
            <span>Вход</span>
            <pre>{e.input}</pre>
          </div>
        )}
        {e.output && (
          <div className={styles.toolSection}>
            <span>Вывод</span>
            <pre>{e.output}</pre>
          </div>
        )}
        {e.error && (
          <div className={cx(styles.toolSection, styles.failure)}>
            <span>Ошибка</span>
            <pre>{e.error}</pre>
          </div>
        )}
        {!e.input && !e.output && !e.error && (
          <p className={styles.muted}>Подробный вывод недоступен в этом транскрипте.</p>
        )}
      </details>
    );
  if (e.k === 'reasoning')
    return (
      <details className={styles.reasoning}>
        <summary>
          <DotMatrix active={animate && e.status === 'running'} pattern="pulse" size={16} />
          Рассуждения
          {time}
        </summary>
        <pre>{e.text}</pre>
      </details>
    );
  if (e.k === 'step')
    return (
      <div className={styles.step}>
        <span>{e.title}</span>
        {e.tokens !== undefined && <span>{e.tokens.toLocaleString('ru-RU')} токенов</span>}
        {time}
      </div>
    );
  if (e.k === 'end')
    return (
      <div className={styles.end} data-outcome={e.outcome}>
        {e.outcome === 'completed' ? <Check size={14} /> : <CircleAlert size={14} />}
        <span>Попытка завершена — {fmtOutcome(e.outcome)}</span>
        {time}
      </div>
    );
  if (e.k === 'error')
    return (
      <div className={styles.failure}>
        <div className={styles.messageHead}>
          <CircleAlert size={14} />
          <b>Ошибка</b>
          {time}
        </div>
        <pre>{e.text}</pre>
      </div>
    );
  return (
    <div className={styles.message}>
      <div className={styles.messageHead}>
        <span>{e.agent || 'OpenCode'}</span>
        {e.status === 'running' && <span className={styles.muted}>Ответ поступает</span>}
        {time}
      </div>
      <div className={styles.markdown}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            img: ({ alt }) => <span>[Изображение: {alt ?? 'вложение'}]</span>,
            a: ({ children, href }) => (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
              </a>
            ),
          }}
        >
          {e.text ?? ''}
        </ReactMarkdown>
      </div>
    </div>
  );
}
