import { useState } from 'react';
import type { SessionTokenUsage } from '../../model/api';
import { fmtCount, fmtDateTime, fmtOutcome } from '../../model/workerFormat';
import styles from './TokenUsageWidget.module.css';

const CATS: { key: keyof SessionTokenUsage['tokens']; label: string }[] = [
  { key: 'input', label: 'Вход без кэша' },
  { key: 'output', label: 'Выход' },
  { key: 'reasoning', label: 'Рассуждения' },
  { key: 'cacheRead', label: 'Кэш (чтение)' },
  { key: 'cacheWrite', label: 'Кэш (запись)' },
];

/** Сумма токенов и шагов по итогу сервера (usage[] одной попытки). */
function sumServerUsage(usage: SessionTokenUsage[]) {
  const totals = { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 };
  let steps = 0;
  for (const u of usage) {
    for (const c of CATS) totals[c.key] += u.tokens[c.key];
    steps += u.steps;
  }
  const total = Object.values(totals).reduce((a, b) => a + b, 0);
  return { totals, steps, total };
}

/**
 * Виджет подсчёта токенов в стиле сводки Claude Code.
 * В свёрнутом показывает общую сумму токенов и долю от итога задачи.
 * При разворачивании — таблица по сессиям дерева с пятью категориями и долей каждой.
 */
export function TokenUsageWidget({
  usage,
  total: totalOverride,
  open = false,
  onToggle,
}: {
  /** Итог по сессиям дерева одной попытки от сервера; null — данных нет */
  usage?: SessionTokenUsage[] | null;
  /** Общая сумма токенов всей задачи (для доли); без неё доля считается от суммы widget'а */
  total?: number | null;
  /** Развёрнут ли отчёт по категориям */
  open?: boolean;
  onToggle?: () => void;
}) {
  const [isOpen, setIsOpen] = useState(open);
  const list = usage ?? [];
  const { totals, steps: widgetSteps, total: widgetTotal } = sumServerUsage(list);
  const taskTotal = totalOverride ?? null;
  const share = taskTotal !== null && taskTotal > 0 ? widgetTotal / taskTotal : widgetTotal > 0 ? 1 : null;

  const handleToggle = () => {
    const next = !isOpen;
    setIsOpen(next);
    onToggle?.();
  };

  if (!list.length) {
    return (
      <section className={styles.widget} aria-label="Токены сессий">
        <div className={styles.head}>
          <span className={styles.label}>Токены сессий</span>
          <span className={styles.value}>нет данных</span>
        </div>
      </section>
    );
  }

  return (
    <details open={isOpen} onToggle={handleToggle} className={styles.details} aria-label="Отчёт по токенам сессий">
      <summary className={styles.summary}>
        <span className={styles.arrow}>{isOpen ? '▼' : '▶'}</span>
        <span className={styles.label}>Токены сессий</span>
        <span className={styles.value}>{fmtCount(widgetTotal)} токенов</span>
        {share !== null && <span className={styles.share}>· {Math.round(share * 100)}% от задачи</span>}
      </summary>
      {isOpen && (
        <section className={styles.body}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.titleCell}>Сессия</th>
                <th className={styles.roleCell}>Роль</th>
                <th className={styles.modelCell}>Модель</th>
                <th className={styles.outcomeCell}>Статус</th>
                <th className={styles.timeCell}>Время</th>
                {CATS.map((c) => (
                  <th key={c.key} className={styles.numCell} title={c.label}>
                    {c.label.charAt(0)}
                  </th>
                ))}
                <th className={styles.numCell} title="Шаги">
                  Шаги
                </th>
                <th className={styles.numCell} title="Доля от итога задачи">
                  Доля
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((u) => {
                const uTotal = Object.values(u.tokens).reduce((a, b) => a + b, 0);
                const uShare = taskTotal !== null && taskTotal > 0 ? uTotal / taskTotal : null;
                return (
                  <tr key={u.title + '|' + u.startedAt + '|' + u.finishedAt} className={styles.row}>
                    <td className={styles.titleCell}>{u.title || '—'}</td>
                    <td className={styles.roleCell}>{u.role || '—'}</td>
                    <td className={styles.modelCell}>{u.model ?? '—'}</td>
                    <td className={styles.outcomeCell}>{fmtOutcome(u.status ?? undefined)}</td>
                    <td className={styles.timeCell}>
                      {u.startedAt && u.finishedAt ? `${fmtDateTime(u.startedAt)} → ${fmtDateTime(u.finishedAt)}` : '—'}
                    </td>
                    {CATS.map((c) => (
                      <td key={c.key} className={styles.numCell}>
                        {fmtCount(u.tokens[c.key]) ?? '—'}
                      </td>
                    ))}
                    <td className={styles.numCell}>{u.steps}</td>
                    <td className={styles.numCell}>{uShare !== null ? `${Math.round(uShare * 100)}%` : '—'}</td>
                  </tr>
                );
              })}
              <tr className={styles.totalRow}>
                <td colSpan={5} className={styles.totalLabel}>
                  Итого по попытке
                </td>
                {CATS.map((c) => (
                  <td key={c.key} className={styles.numCell}>
                    {fmtCount(totals[c.key])}
                  </td>
                ))}
                <td className={styles.numCell}>{widgetSteps}</td>
                <td className={styles.numCell}>{share !== null ? `${Math.round(share * 100)}%` : '100%'}</td>
              </tr>
            </tbody>
          </table>
          <p className={styles.hint}>
            Пять категорий: вход без кэша, выход, рассуждения, кэш чтения и записи. Доля — от итога всей задачи.
          </p>
        </section>
      )}
    </details>
  );
}

/** Компактный мини-виджет: только сумма токенов и доля, без таблицы. */
export function TokenUsageMini({
  usage,
  total: totalOverride,
}: {
  usage?: SessionTokenUsage[] | null;
  total?: number | null;
}) {
  const list = usage ?? [];
  const { total } = sumServerUsage(list);
  const taskTotal = totalOverride ?? null;
  const share = taskTotal !== null && taskTotal > 0 ? total / taskTotal : total > 0 ? 1 : null;

  if (!list.length) return <span className={styles.miniValue}>—</span>;

  return (
    <span className={styles.mini}>
      {fmtCount(total)} токенов
      {share !== null && ` · ${Math.round(share * 100)}%`}
    </span>
  );
}
