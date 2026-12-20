import { useEffect, useState } from 'react';
import { Clock, Loader2, AlertCircle, ChevronRight } from 'lucide-react';
import { Button, ErrorBox } from '@/shared/ui';
import { timeAgo } from '@/shared/lib';
import type { DailyReport } from '../../model/api';
import { dailyReportApi } from '../../model/api';
import styles from './DailyReportList.module.css';

interface Props {
  /** ?daily=<id> — подсветить и открыть детали */
  focusId: string | null;
  /** Переключить на детали дня */
  onOpen: (id: string) => void;
}

const OUTCOME_LABEL: Record<NonNullable<DailyReport['outcome']>, string> = {
  passed: 'пройден',
  failed: 'провален',
  unknown: 'неизвестен',
};

const ACCEPTANCE_LABEL: Record<NonNullable<DailyReport['acceptance']>, string> = {
  passed: 'приёмка пройдена',
  failed: 'приёмка провалена',
  pending: 'приёмка в ожидании',
  unknown: 'итог приёмки неизвестен',
};

/** Список daily report v1: дата, период, счётчики задач/попыток, исход, приёмка, метки частичности. */
export function DailyReportList({ focusId, onOpen }: Props) {
  const [reports, setReports] = useState<DailyReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    dailyReportApi
      .list()
      .then((data) => {
        if (active) setReports(data);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <section className={styles.root}>
        <p className={styles.note}>
          <AlertCircle size={14} /> Ежедневные сводки недоступны — попробуйте позже.
        </p>
        <ErrorBox>{error}</ErrorBox>
      </section>
    );
  }

  if (reports === null) {
    return (
      <section className={styles.root}>
        <p className={styles.note}>
          <Loader2 size={16} /> Загружаю сводки…
        </p>
      </section>
    );
  }

  if (reports.length === 0) {
    return (
      <section className={styles.root}>
        <div className={styles.empty}>
          <p>Ежедневных сводок пока нет.</p>
          <p className="faint small">Сводки pojawятся после первой доставки отчёта.</p>
        </div>
      </section>
    );
  }

  const latest = reports[0];
  const focused = focusId ? reports.find((r) => r.id === focusId) : null;

  return (
    <section className={styles.root}>
      <p className={styles.note}>
        <Clock size={14} /> Ежедневные сводки — за день: задачи, попытки, исход, приёмка. Последняя:
        <strong>{latest.date}</strong> ({timeAgo(latest.createdAt)}).
      </p>
      <ul className={styles.list}>
        {reports.map((r) => {
          const isFocus = r.id === focusId;
          return (
            <li
              key={r.id}
              className={styles.row}
              onClick={() => void onOpen(r.id)}
              ref={isFocus ? undefined : undefined}
            >
              <div className={styles.date}>{r.date}</div>
              <div className={styles.period}>
                <span>
                  {new Date(r.periodStart).toLocaleDateString('ru-RU', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  })}
                </span>
                {' — '}
                <span>
                  {new Date(r.periodEnd).toLocaleDateString('ru-RU', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  })}
                </span>
                <span className={styles.tz}>· {r.timeZone}</span>
              </div>
              <div className={styles.counts}>
                <div className={styles.count}>
                  <span className={styles.countLabel}>Задачи</span>
                  <span>{r.tasksCount}</span>
                </div>
                <div className={styles.count}>
                  <span className={styles.countLabel}>Попытки</span>
                  <span>{r.attemptsCount}</span>
                </div>
              </div>
              <div className={styles.outcome}>{r.outcome ? OUTCOME_LABEL[r.outcome] : '—'}</div>
              <div className={styles.acceptance}>{r.acceptance ? ACCEPTANCE_LABEL[r.acceptance] : '—'}</div>
              {r.partial && <span className={styles.partial}>частичные данные</span>}
              {r.missingData && <span className={styles.missing}>пропущены данные</span>}
              <div className={styles.devIds}>{r.devIds.length > 0 ? r.devIds.map((d) => `#${d}`).join(', ') : '—'}</div>
              <div className={styles.actions}>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onOpen(r.id);
                  }}
                >
                  <ChevronRight size={13} />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {focused && (
        <p className={styles.note}>
          Выбрано: <strong>{focused.date}</strong> · исход: {focused.outcome ?? '—'} · приёмка:{' '}
          {focused.acceptance ?? '—'}
        </p>
      )}
    </section>
  );
}
