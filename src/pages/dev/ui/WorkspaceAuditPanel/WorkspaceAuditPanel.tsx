import type { WorkerSnapshot } from '../../model/api';
import {
  observationTime,
  workspaceAudit,
  workspaceFindings,
  workspaceAdvice,
  type WorkspaceObservation,
} from '../../model/workspaceAudit';
import styles from './WorkspaceAuditPanel.module.css';

function Observations({ title, rows, now }: { title: string; rows: WorkspaceObservation[]; now: number }) {
  return (
    <section>
      <h3>{title}</h3>
      {rows.length ? (
        <ul className={styles.observations}>
          {rows.map((row) => (
            <li key={`${row.queueId}:${row.attemptNumber}:${row.observedAt}`}>
              <strong>{workspaceFindings[row.finding] ?? 'Причина не опубликована'}</strong>
              <p>
                {row.project} · попытка {row.attemptNumber} · поколение {row.queueGeneration ?? 'неизвестно'}
              </p>
              <p>Очередь: {row.queueId}</p>
              <p>
                Наблюдение: {observationTime(row.observedAt)}
                {now - row.observedAt > 300_000 ? ' · устарело' : ''}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p>Данные не опубликованы</p>
      )}
    </section>
  );
}
/** Только чтение опубликованных контроллером результатов, без запуска проверок. */
export function WorkspaceAuditPanel({ snapshot, now = Date.now() }: { snapshot: WorkerSnapshot | null; now?: number }) {
  const data = workspaceAudit(snapshot);
  const weekly = data?.weekly;
  const audit = weekly?.lastAudit;
  return (
    <section className={styles.panel} aria-label="Рабочая среда">
      <h2>Рабочая среда</h2>
      {snapshot && now - snapshot.publishedAt > 300_000 && <p>Снимок устарел. Текущее состояние не подтверждено.</p>}
      {!data ? (
        <p>Данные не опубликованы</p>
      ) : (
        <>
          <Observations title="До попытки" rows={data.pre} now={now} />
          <Observations title="После попытки" rows={data.post} now={now} />
          <Observations title="Консультация" rows={data.consultation} now={now} />
          {data.consultation.map((row) => (
            <p key={`${row.queueId}:${row.attemptNumber}`}>
              {workspaceAdvice[row.nextAction] ?? 'Рекомендация не опубликована'}
            </p>
          ))}
          {data.consultation.length > 0 && <p>Рекомендация требует отдельного допуска. Исправление не подтверждено.</p>}
          <section>
            <h3>Еженедельный аудит</h3>
            {weekly ? (
              <>
                <p>Задание: {weekly.jobId}</p>
                <p>
                  Состояние задания:{' '}
                  {
                    {
                      scheduled: 'Запланировано',
                      running: 'Выполняется',
                      done: 'Завершено',
                      failed: 'Ошибка',
                      cancelled: 'Отменено',
                      unknown: 'Неизвестно',
                    }[weekly.status]
                  }
                </p>
                <p>
                  Интервал: {weekly.intervalMs ? `${weekly.intervalMs / 86_400_000} дн.` : 'Данные не опубликованы'}
                </p>
                <p>Следующий запуск: {observationTime(weekly.nextRunAt)}</p>
                <p>Последний запуск: {observationTime(weekly.lastRunAt)}</p>
                <p>
                  Результат:{' '}
                  {
                    { unknown: 'Неизвестен', succeeded: 'Успешно', failed: 'Ошибка', partial: 'Неполный отчёт' }[
                      weekly.lastRunStatus
                    ]
                  }
                </p>
                {audit ? (
                  <>
                    <p>
                      Наблюдение: {observationTime(audit.observedAt)}
                      {now - audit.observedAt > 300_000 ? ' · устарело' : ''}
                    </p>
                    <p>
                      Проектов: {audit.projectCount} · {audit.complete ? 'Полный отчёт' : 'Неполный отчёт'}
                    </p>
                    {audit.unknownCounts ? (
                      <p>Часть счётчиков неизвестна</p>
                    ) : (
                      <ul>
                        {Object.entries(audit.counts).map(([key, value]) => (
                          <li key={key}>
                            {
                              {
                                active: 'Активные',
                                protected: 'Защищённые',
                                resumable: 'Для продолжения',
                                dirty: 'С изменениями',
                                unmerged: 'Не влиты',
                                cleanMerged: 'Чистые влитые',
                                unavailable: 'Недоступные',
                              }[key]
                            }
                            : {value}
                          </li>
                        ))}
                      </ul>
                    )}
                    <p>Недоступных проектов: {audit.unavailableProjects}. Отчёт не разрешает удаление.</p>
                  </>
                ) : (
                  <p>Данные аудита не опубликованы</p>
                )}
              </>
            ) : (
              <p>Данные не опубликованы</p>
            )}
          </section>
          <section>
            <h3>Ремонт</h3>
            <p>Данные не опубликованы</p>
          </section>
          <section>
            <h3>Архив и карантин</h3>
            <p>Данные не опубликованы</p>
          </section>
        </>
      )}
    </section>
  );
}
