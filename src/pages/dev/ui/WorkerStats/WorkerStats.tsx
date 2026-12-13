import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button, ErrorBox } from '@/shared/ui';
import { cx } from '@/shared/lib';
import { devApi, type WorkerModelStat } from '../../model/api';
import styles from './WorkerStats.module.css';

function fmtMs(ms: number | null | undefined): string {
  const value = Number(ms ?? 0);
  if (!Number.isFinite(value)) return '—';
  if (value < 1000) return `${value} мс`;
  return `${(value / 1000).toFixed(1)} с`;
}

function fmtTokens(tokens: { input?: number; output?: number; reasoning?: number } | null | undefined): string {
  if (!tokens) return '—';
  const out = Number(tokens.output ?? 0);
  const total = out + Number(tokens.input ?? 0) + Number(tokens.reasoning ?? 0);
  return total ? `${total} (ответа ${out})` : '—';
}

/** Статистика по моделям воркера, собранная обёрткой воркера (не агентскими инструкциями).
 * Показывает попытки, ошибки, задержки и токены ответа по каждой модели Nvidia. */
export function WorkerStats({ snapshot }: { snapshot?: { stats?: WorkerModelStat[] } | null }) {
  const [stats, setStats] = useState<WorkerModelStat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  async function load() {
    if (snapshot?.stats) {
      setStats(snapshot.stats);
      setLoaded(true);
      return;
    }
    try {
      setError(null);
      const data = await devApi.workerStats();
      setStats(Array.isArray(data) ? data : []);
      setLoaded(true);
    } catch (e) {
      setError((e as Error).message);
      setLoaded(true);
    }
  }

  useEffect(() => {
    void load();
  }, [snapshot?.stats]);

  if (!loaded) {
    return (
      <section className={styles.root} aria-label="Статистика моделей воркера">
        <p className={styles.hint}>Загружаю статистику моделей…</p>
      </section>
    );
  }

  const list = stats ?? [];
  if (error) {
    return (
      <section className={styles.root} aria-label="Статистика моделей воркера">
        <ErrorBox>Не удалось загрузить статистику моделей: {error}</ErrorBox>
      </section>
    );
  }
  if (!list.length) {
    return (
      <section className={styles.root} aria-label="Статистика моделей воркера">
        <p className={styles.empty}>
          Статистики моделей ещё нет — она накапливается по мере выполнения задач воркером.
        </p>
      </section>
    );
  }

  return (
    <section className={styles.root} aria-label="Статистика моделей воркера">
      <div className={styles.head}>
        <h2>Статистика моделей</h2>
        <p className={styles.hint}>
          Собрано обёрткой воркера: генерация токенов ответа, задержки, ошибки и время выполнения по моделям Nvidia.
        </p>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table} aria-label="Статистика по моделям">
          <thead>
            <tr>
              <th>Модель</th>
              <th className="num">Попыток</th>
              <th className="num">Успешно</th>
              <th className="num">Ошибок</th>
              <th className="num">Задержек</th>
              <th className="tokens">Токены ответа</th>
              <th className="time">Время</th>
              <th className="num">Последняя</th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => {
              const okRate = s.attempts ? Math.round((s.completed / s.attempts) * 100) : 0;
              return (
                <tr key={s.model}>
                  <td className={styles.model} title={s.model}>
                    {s.model}
                  </td>
                  <td className={styles.num}>{s.attempts}</td>
                  <td className={styles.num}>
                    <span className={cx(styles.badge, okRate === 100 && s.attempts > 0 ? styles.ok : styles.bad)}>
                      {s.completed}
                    </span>
                  </td>
                  <td className={styles.num}>{s.failed}</td>
                  <td className={styles.num}>{s.delays}</td>
                  <td className={styles.tokens}>{fmtTokens(s.tokens)}</td>
                  <td className={styles.time}>{fmtMs(s.durationMs)}</td>
                  <td className={styles.num} title={new Date(s.lastAt).toLocaleString('ru-RU')}>
                    {s.lastAt
                      ? new Date(s.lastAt).toLocaleString('ru-RU', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          setStats(null);
          setLoaded(false);
          setError(null);
          void load();
        }}
      >
        <ArrowRight size={14} /> Обновить
      </Button>
    </section>
  );
}
