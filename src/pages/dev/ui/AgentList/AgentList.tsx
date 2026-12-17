import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cx } from '@/shared/lib';
import { Button, ErrorBox } from '@/shared/ui';
import type { DevTask, ModelCatalogRow, WorkerSnapshot } from '../../model/api';
import { modelCatalog } from '../../model/api';
import { fmtSince } from '../../model/workerFormat';
import { instanceViews, type InstanceView } from '../../model/agents';
import styles from './AgentList.module.css';

interface AgentListProps {
  /** Живой снимок воркера (с реестром инстансов или без) */
  snapshot: WorkerSnapshot | null;
  /** Задачи сайта — для названий текущих задач исполнителей */
  tasks: DevTask[] | null;
}

/** Скорость модели одной строкой: «872 мс/попытка» или «—». */
function fmtSpeed(ms: number | null): string {
  if (ms === null || ms <= 0) return '—';
  return `${Math.round(ms)} мс/попытка`;
}

/** Стабильность: доля успешных попыток в процентах или «—». */
function fmtStability(v: number | null): string {
  if (v === null) return '—';
  return `${Math.round(v * 100)} %`;
}

/** Качество: среднее число выходных токенов на попытку или «—». */
function fmtQuality(v: number | null): string {
  if (v === null) return '—';
  return `${Math.round(v)} токен/попытку`;
}

/** Название текущей задачи по devId. */
function titleOf(tasks: DevTask[] | null, devId: number): string | null {
  return tasks?.find((t) => t.id === devId)?.title ?? null;
}

/** Роль инстанса одной строкой. */
function roleLabel(role: InstanceView['role']): string {
  return role === 'test' ? 'Тестовый' : 'Основной';
}

/** Индикатор статуса инстанса: цвет и текст. */
function statusBadge(view: InstanceView): { label: string; tone: 'ok' | 'bad' | 'muted' | 'warn' } {
  if (view.status === 'offline') return { label: 'Нет связи', tone: 'muted' };
  if (view.status === 'paused') return { label: 'Пауза', tone: 'warn' };
  if (view.status === 'busy') return { label: 'Работает', tone: 'bad' };
  return { label: 'Готов к работе', tone: 'ok' };
}

/** Сводка исполнителей: все инстансы из снимка в одном списке. */
export function AgentList({ snapshot, tasks }: AgentListProps) {
  const navigate = useNavigate();
  const [catalog, setCatalog] = useState<ModelCatalogRow[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    modelCatalog()
      .then((models) => {
        if (!cancelled) {
          setCatalog(models);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setCatalogError(e instanceof Error ? e.message : 'Не удалось загрузить каталог моделей');
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const views = snapshot ? instanceViews(snapshot, catalog) : [];
  const [stale, setStale] = useState<boolean>(false);
  useEffect(() => {
    const update = () => setStale(snapshot ? Date.now() - snapshot.publishedAt > 90_000 : false);
    update();
    const t = setInterval(update, 10_000);
    return () => clearInterval(t);
  }, [snapshot]);

  if (!snapshot) {
    return (
      <section className={styles.root} aria-label="Исполнители воркера">
        <p className={styles.empty}>Загружаю состояние воркера…</p>
      </section>
    );
  }
  if (!loaded && catalogError === null) {
    return (
      <section className={styles.root} aria-label="Исполнители воркера">
        <p className={styles.empty}>Загружаю сводку исполнителей…</p>
      </section>
    );
  }
  if (catalogError) {
    return (
      <section className={styles.root} aria-label="Исполнители воркера">
        <ErrorBox>Не удалось загрузить каталог моделей: {catalogError}</ErrorBox>
      </section>
    );
  }
  if (!views.length) {
    return (
      <section className={styles.root} aria-label="Исполнители воркера">
        <p className={styles.empty}>Исполнителей нет — в снимке воркера нет инстансов реестра.</p>
      </section>
    );
  }

  return (
    <section className={styles.root} aria-label="Исполнители воркера">
      <div className={styles.head}>
        <h2>Исполнители воркера</h2>
        <p className={styles.sub}>
          Сnapshot опубликован {fmtSince(snapshot.publishedAt)}
          {stale ? ' — нет свежих данных' : ''}.
        </p>
      </div>
      <table className={styles.table} aria-label="Сводка исполнителей">
        <thead>
          <tr>
            <th>Исполнитель</th>
            <th>Роль</th>
            <th>Статус</th>
            <th>Текущая задача</th>
            <th>Очередь</th>
            <th>Модель</th>
            <th className={styles.num}>Скорость</th>
            <th className={styles.num}>Стабильность</th>
            <th className={styles.num}>Качество</th>
          </tr>
        </thead>
        <tbody>
          {views.map((view) => {
            const badge = statusBadge(view);
            const current = view.current;
            const currentTitle = titleOf(tasks, current == null ? 0 : current.devId);
            const modelRow = catalog.find((c) => c.id === (view.model ?? ''));
            return (
              <tr
                key={view.id}
                className={styles.row}
                onClick={() => void navigate(`/dev/providers/${view.provider}`)}
                aria-label={`Исполнитель ${view.name}, ${badge.label}`}
              >
                <td className={styles.name}>
                  <span className={styles.instName}>{view.name}</span>
                  {view.problems.length > 0 && <span className={styles.problemDot} title={view.problems.join(' · ')} />}
                </td>
                <td className={styles.role}>
                  <span className={styles.roleText}>{roleLabel(view.role)}</span>
                </td>
                <td className={styles.status}>
                  <span className={cx(styles.badge, styles[`badge${badge.tone}`])}>{badge.label}</span>
                </td>
                <td className={styles.currentTask}>
                  {current ? (
                    <button
                      className={styles.taskLink}
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/dev?task=${current.devId}`);
                      }}
                      aria-label={`Открыть задачу #${current.devId}`}
                    >
                      #{current.devId} {currentTitle ? `· ${currentTitle}` : ''}
                    </button>
                  ) : (
                    <span className={styles.none}>—</span>
                  )}
                </td>
                <td className={cx(styles.num, styles.queue)}>{view.queueLen > 0 ? String(view.queueLen) : '—'}</td>
                <td className={styles.model}>
                  {view.model ? (
                    <span className={styles.modelName} title={view.model}>
                      {view.model}
                    </span>
                  ) : (
                    <span className={styles.none}>—</span>
                  )}
                  {modelRow?.tier && <span className={styles.tierChip}>Тир {modelRow.tier}</span>}
                </td>
                <td className={styles.num}>{fmtSpeed(view.speedMsPerAttempt)}</td>
                <td className={styles.num}>{fmtStability(view.stability)}</td>
                <td className={styles.num}>{fmtQuality(view.qualityTokensPerAttempt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {views.some((v) => v.problems.length > 0) && (
        <p className={styles.hint}>Проблемы исполнителей показаны точками у имён — наведите, чтобы увидеть причину.</p>
      )}
      <Button size="sm" variant="ghost" onClick={() => void navigate('/dev/models')}>
        Все модели
      </Button>
    </section>
  );
}

export type { AgentListProps, InstanceView };
