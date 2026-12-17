import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, EmptyState, Table } from '@/shared/ui';
import { providerSummaries, type ProviderSummary } from '../../model/providers';
import { useWorkerSnapshot } from '../../model/useWorkerSnapshot';
import styles from './ProvidersList.module.css';

/** Страница списка интегрированных провайдеров (/dev/providers).
 * Провайдер, состояние (готов или причина), число моделей, объём за день и неделю.
 * Вход — из панели воркера и из каталога моделей.
 */
export function ProvidersList() {
  const navigate = useNavigate();
  const { snapshot, loaded, error: snapshotError } = useWorkerSnapshot();
  const summaries = useMemo(() => {
    if (!snapshot) return [];
    return providerSummaries(snapshot);
  }, [snapshot]);

  if (!loaded && !snapshotError) {
    return (
      <section className={styles.root} aria-label="Список провайдеров">
        <p className={styles.hint}>Загружаю список провайдеров…</p>
      </section>
    );
  }
  if (snapshotError && !snapshot) {
    return (
      <section className={styles.root} aria-label="Список провайдеров">
        <EmptyState>Не удалось загрузить данные провайдеров: {snapshotError}</EmptyState>
      </section>
    );
  }
  if (!summaries.length) {
    return (
      <section className={styles.root} aria-label="Список провайдеров">
        <EmptyState>Провайдеры не найдены в снимке воркера.</EmptyState>
      </section>
    );
  }

  return (
    <section className={styles.root} aria-label="Список провайдеров">
      <div className={styles.head}>
        <h1>Провайдеры</h1>
        <p className={styles.sub}>
          Интегрированные провайдеры воркера: состояние, число моделей и объём работы. Данные из снимка воркера и
          статистики попыток.
        </p>
      </div>
      <div className={styles.tableWrap}>
        <Table className={styles.table} aria-label="Список провайдеров">
          <thead>
            <tr>
              <th>Провайдер</th>
              <th>Состояние</th>
              <th className={styles.num}>Моделей</th>
              <th className={styles.num}>Попыток накоплено</th>
              <th className={styles.num}>Сбоев</th>
              <th>Действие</th>
            </tr>
          </thead>
          <tbody>
            {summaries.map((s) => (
              <tr key={s.provider} className={styles.row} onClick={() => void navigate(`/dev/providers/${s.provider}`)}>
                <td className={styles.name}>{s.label}</td>
                <td className={styles.status}>
                  <span
                    className={s.ready ? styles.badgeOk : styles.badgeBad}
                    title={s.problems.length > 0 ? s.problems.join(' · ') : undefined}
                  >
                    {s.ready ? 'Готов' : 'Не готов'}
                  </span>
                  {s.problems.length > 0 && <span className={styles.reason}>{s.problems[0]}</span>}
                </td>
                <td className={styles.num}>{s.modelsCount}</td>
                <td className={styles.num}>{s.hasStats ? s.attempts : '—'}</td>
                <td className={styles.num}>{s.hasStats ? s.failed : '—'}</td>
                <td className={styles.action}>
                  <Button
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      void navigate(`/dev/providers/${s.provider}`);
                    }}
                  >
                    Открыть
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
      <p className={styles.source}>
        Источник: опубликованный снимок воркера. Показатели накоплены за всё время сбора; разбивка по датам не
        опубликована.
      </p>
    </section>
  );
}

export type { ProviderSummary };
