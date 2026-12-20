import { useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Clock, Loader2, AlertCircle } from 'lucide-react';
import { Button, ErrorBox } from '@/shared/ui';
import { timeAgo } from '@/shared/lib';
import type { DailyReportDetail, DailyReportOutcome, DailyReportAcceptance } from '../../model/api';
import { dailyReportApi } from '../../model/api';
import styles from './DailyReportDetail.module.css';

const OUTCOME_LABEL: Record<DailyReportOutcome, string> = {
  passed: 'пройден',
  failed: 'провален',
  unknown: 'неизвестен',
};

const ACCEPTANCE_LABEL: Record<DailyReportAcceptance, string> = {
  passed: 'приёмка пройдена',
  failed: 'приёмка провалена',
  pending: 'приёмка в ожидании',
  unknown: 'итог приёмки неизвестен',
};

/** Детали выбранного дня daily report v1: период, счётчики, задачи, попытки, ссылки на свидетельства. */
export function DailyReportDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [report, setReport] = useState<DailyReportDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) {
      setError('Неизвестный идентификатор сводки.');
      return;
    }
    let active = true;
    dailyReportApi
      .get(id)
      .then((data) => {
        if (active) setReport(data);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (error) {
    return (
      <main className={styles.root}>
        <Button
          variant="ghost"
          size="sm"
          start={<ArrowLeft size={14} />}
          onClick={() => void navigate('/dev?section=daily-reports')}
        >
          ← К сводкам
        </Button>
        <p className={styles.note}>
          <AlertCircle size={14} /> Сводка недоступна — попробуйте позже.
        </p>
        <ErrorBox>{error}</ErrorBox>
      </main>
    );
  }

  if (report === null) {
    return (
      <main className={styles.root}>
        <p className={styles.note}>
          <Loader2 size={16} /> Загружаю сводку…
        </p>
      </main>
    );
  }

  const periodStart = new Date(report.periodStart).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone: report.timeZone,
  });
  const periodEnd = new Date(report.periodEnd).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone: report.timeZone,
  });

  return (
    <main className={styles.root}>
      <Button
        variant="ghost"
        size="sm"
        start={<ArrowLeft size={14} />}
        onClick={() => void navigate('/dev?section=daily-reports')}
      >
        ← К сводкам
      </Button>

      <h1>Ежедневная сводка · {report.date}</h1>

      <p className={styles.note}>
        <Clock size={14} /> Период: {periodStart} — {periodEnd} · час. пояс {report.timeZone} · создано{' '}
        {timeAgo(report.createdAt)}
      </p>

      <div className={styles.meta}>
        <div className={styles.metaItem}>
          <span className={styles.metaLabel}>Задач</span>
          <span className={styles.metaValue}>{report.tasksCount}</span>
        </div>
        <div className={styles.metaItem}>
          <span className={styles.metaLabel}>Попыток</span>
          <span className={styles.metaValue}>{report.attemptsCount}</span>
        </div>
        <div className={styles.metaItem}>
          <span className={styles.metaLabel}>Исход</span>
          <span className={styles.metaValue}>{report.outcome ? OUTCOME_LABEL[report.outcome] : '—'}</span>
        </div>
        <div className={styles.metaItem}>
          <span className={styles.metaLabel}>Приёмка</span>
          <span className={styles.metaValue}>{report.acceptance ? ACCEPTANCE_LABEL[report.acceptance] : '—'}</span>
        </div>
      </div>

      <div className={styles.badges}>
        {report.partial && <span className={styles.partial}>частичные данные</span>}
        {report.missingData && <span className={styles.missing}>пропущены данные</span>}
      </div>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.sectionTitle}>Задачи Dev</span>
          <span className={styles.sectionCount}>({report.tasks.length})</span>
        </div>
        {report.tasks.length === 0 ? (
          <div className={styles.empty}>Задач в периоде нет.</div>
        ) : (
          <div className={styles.tableWrap}>
            <table>
              <thead>
                <tr>
                  <th>Dev ID</th>
                  <th>Задача</th>
                  <th>Статус</th>
                  <th>Область</th>
                </tr>
              </thead>
              <tbody>
                {report.tasks.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <Link to={`/dev?task=${t.id}`} className={styles.devId}>
                        #{t.id}
                      </Link>
                    </td>
                    <td>{t.title}</td>
                    <td>{t.status}</td>
                    <td>{t.area ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.sectionTitle}>Попытки</span>
          <span className={styles.sectionCount}>({report.attempts.length})</span>
        </div>
        {report.attempts.length === 0 ? (
          <div className={styles.empty}>Попыток в периоде нет.</div>
        ) : (
          <div className={styles.tableWrap}>
            <table>
              <thead>
                <tr>
                  <th>ID попытки</th>
                  <th>Задача</th>
                  <th>Исход</th>
                  <th>Время</th>
                </tr>
              </thead>
              <tbody>
                {report.attempts.map((a) => (
                  <tr key={a.id}>
                    <td>{a.id}</td>
                    <td>#{a.taskId}</td>
                    <td>{a.outcome}</td>
                    <td>{timeAgo(a.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.sectionTitle}>Проверяемые свидетельства</span>
        </div>
        {report.evidence.length === 0 ? (
          <div className={styles.empty}>Свидетельств нет.</div>
        ) : (
          <ul className={styles.evidence}>
            {report.evidence.map((e) => (
              <li key={e.id}>
                <span className={styles.devId}>{e.id}</span> · {e.label} ({e.kind})
              </li>
            ))}
          </ul>
        )}
      </section>

      {report.note && (
        <section className={styles.section}>
          <div className={styles.noteText}>{report.note}</div>
        </section>
      )}
    </main>
  );
}
