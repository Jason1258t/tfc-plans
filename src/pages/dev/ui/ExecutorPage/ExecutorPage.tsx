import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, EmptyState, ErrorBox } from '@/shared/ui';
import { useExecutor } from '../../model/useExecutor';
import { workerStale } from '../../model/useWorkerSnapshot';
import {
  fmtCount,
  fmtDateTime,
  fmtDuration,
  fmtSince,
  fmtTokens,
  presentWorkerHistory,
} from '../../model/workerFormat';
import { WorkerAttemptReport, WorkerSession } from '../WorkerSession';
import { WorkerProgressBar } from '../WorkerProgressBar';
import styles from './ExecutorPage.module.css';

const STATUS = { idle: 'Готов к работе', busy: 'Работает', paused: 'Пауза', offline: 'Нет связи' };

/** Страница исполнителя показывает только подтверждённые данные его записи очереди. */
export function ExecutorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { instance, snapshot, current, active, tasks, loaded, error } = useExecutor();
  const [report, setReport] = useState<string | null>(null);
  const back = (
    <Button size="sm" variant="ghost" onClick={() => navigate('/dev/executors')}>
      ← К исполнителям
    </Button>
  );

  if (!loaded)
    return (
      <section className={styles.page}>
        <p role="status">Загружаю исполнителя…</p>
      </section>
    );
  if (!instance || !snapshot)
    return (
      <section className={styles.page}>
        {back}
        {error ? (
          <ErrorBox>{error}</ErrorBox>
        ) : (
          <EmptyState>
            Исполнитель «{id}» не найден. Откройте список воркера и выберите доступного исполнителя.
          </EmptyState>
        )}
      </section>
    );

  const stale = workerStale(snapshot);
  const taskId = instance.current?.devId;
  const queueId = instance.current?.queueId;
  const taskTitle = tasks?.find((task) => task.id === taskId)?.title;
  const attempt = current?.attempt;
  const progress = current?.progress;
  const startedAt = attempt?.startedAt ?? current?.startedAt ?? active?.startedAt;
  const history = presentWorkerHistory(snapshot.history ?? [], tasks)
    .filter((entry) => !!queueId && entry.queueId === queueId && entry.devId === taskId)
    .sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0));
  const selected = history.find((entry) => `${entry.queueId}#${entry.number}` === report);
  const status = stale ? 'Нет свежих данных' : snapshot.paused ? 'Воркер на паузе' : STATUS[instance.status];

  return (
    <section className={styles.page} aria-label={`Исполнитель ${instance.name}`}>
      <header className={styles.head}>
        <div>
          {back}
          <h1>{instance.name}</h1>
          <p className={styles.subtitle}>
            {instance.role === 'test' ? 'Тестовый исполнитель' : 'Основной исполнитель'} · {instance.provider}
          </p>
        </div>
        <span className={styles.status} data-state={stale ? 'offline' : snapshot.paused ? 'paused' : instance.status}>
          {status}
        </span>
      </header>
      {error && <ErrorBox>Не удалось обновить состояние: {error}. Показан последний полученный снимок.</ErrorBox>}
      {stale && (
        <p className={styles.notice}>
          Состояние получено {fmtSince(snapshot.publishedAt)}. Текущая работа и готовность исполнителя не подтверждены.
        </p>
      )}
      <section className={styles.card} aria-label="Состояние исполнителя">
        <h2>Сейчас</h2>
        <dl className={styles.metrics}>
          <div>
            <dt>Задач в очереди</dt>
            <dd>{instance.queueLen}</dd>
          </div>
          <div>
            <dt>Модель текущей попытки</dt>
            <dd>{active?.model ?? 'Не опубликована'}</dd>
          </div>
          {active?.tier && (
            <div>
              <dt>Тир модели</dt>
              <dd>{active.tier}</dd>
            </div>
          )}
          {startedAt && (
            <div>
              <dt>Начало попытки</dt>
              <dd>{fmtDateTime(startedAt)}</dd>
            </div>
          )}
        </dl>
        {taskId ? (
          <Button className={styles.taskLink} variant="ghost" onClick={() => navigate(`/dev?task=${taskId}`)}>
            #{taskId}
            {taskTitle ? ` · ${taskTitle}` : ''} →
          </Button>
        ) : (
          <p className={styles.hint}>
            {stale ? 'В последнем снимке текущей задачи нет.' : 'Текущая задача не назначена.'}
          </p>
        )}
        {taskId && !current && (
          <p className={styles.hint}>Подробности этой попытки не опубликованы. Доступна карточка назначенной задачи.</p>
        )}
      </section>
      {current && (
        <section className={styles.card} aria-label="Прогресс текущей попытки">
          <h2>{stale ? 'Последний известный прогресс' : 'Текущая попытка'}</h2>
          <dl className={styles.metrics}>
            <div>
              <dt>Попытка</dt>
              <dd>{attempt?.number ?? '—'}</dd>
            </div>
            <div>
              <dt>Шагов</dt>
              <dd>{fmtCount(progress?.steps) ?? '—'}</dd>
            </div>
            <div>
              <dt>Вызовов инструментов</dt>
              <dd>{fmtCount(progress?.toolCalls) ?? '—'}</dd>
            </div>
            <div>
              <dt>Активное время</dt>
              <dd>{fmtDuration(attempt?.activeMs) ?? '—'}</dd>
            </div>
            <div>
              <dt>{progress?.tokenUsageScope === 'session' ? 'Токены сессии' : 'Токены последнего шага'}</dt>
              <dd>{progress?.tokens ? fmtTokens(progress.tokens) : '—'}</dd>
            </div>
          </dl>
          <WorkerProgressBar progress={progress ?? null} plan={progress?.plan ?? null} />
          {progress?.error && <ErrorBox>{progress.error}</ErrorBox>}
          {progress?.updatedAt && <p className={styles.hint}>Обновлено {fmtSince(progress.updatedAt)}</p>}
          {!stale && attempt && (
            <details className={styles.details}>
              <summary>Живой журнал попытки</summary>
              <LiveSession
                key={`${current.queueId}#${attempt.number}`}
                taskId={current.devId}
                attempt={attempt.number}
              />
            </details>
          )}
        </section>
      )}
      <section className={styles.card} aria-label="Попытки текущей записи очереди">
        <h2>Попытки текущей записи очереди</h2>
        {history.length ? (
          <ul className={styles.history}>
            {history.map((entry) => {
              const key = `${entry.queueId}#${entry.number}`;
              return (
                <li key={key}>
                  <div>
                    <strong>Попытка {entry.number}</strong>
                    <span
                      className={styles.outcome}
                      data-outcome={entry.presentation.outcome}
                      title={entry.presentation.note}
                    >
                      {' '}
                      {entry.presentation.label}
                    </span>
                  </div>
                  <p className={styles.hint}>
                    {fmtDateTime(entry.startedAt)} ·{' '}
                    {entry.finishedAt ? fmtDuration(entry.finishedAt - entry.startedAt) : 'Ещё не завершена'}
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-expanded={report === key}
                    onClick={() => setReport(report === key ? null : key)}
                  >
                    {report === key ? 'Скрыть отчёт' : 'Открыть отчёт'}
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.hint}>
            Нет сохранённых попыток, связанных с текущей записью очереди. История всех задач доступна на панели воркера.
          </p>
        )}
        {selected && report && <WorkerAttemptReport key={report} taskId={selected.devId} attempt={report} />}
      </section>
      <section className={styles.card} aria-label="Очередь исполнителя">
        <h2>Очередь · {instance.queueLen}</h2>
        <p className={styles.hint}>
          Снимок сообщает число ожидающих задач. Список задач и их назначение можно посмотреть в общей очереди.
        </p>
        <Button size="sm" onClick={() => navigate('/dev?section=queue')}>
          Открыть очередь воркера
        </Button>
      </section>
    </section>
  );
}

/** Подписка на живой журнал открывается только по запросу пользователя. */
function LiveSession({ taskId, attempt }: { taskId: number; attempt: number }) {
  const [shown, setShown] = useState(false);
  return shown ? (
    <WorkerSession taskId={taskId} attempt={attempt} />
  ) : (
    <Button size="sm" onClick={() => setShown(true)}>
      Подключить журнал
    </Button>
  );
}
