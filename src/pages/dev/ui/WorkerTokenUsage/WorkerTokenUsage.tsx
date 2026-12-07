import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { WorkerTokens } from '../../model/api';
import { fmtCount } from '../../model/workerFormat';
import styles from './WorkerTokenUsage.module.css';

export interface WorkerTokenUsageProps {
  /** Расход из снимка воркера; область учёта задаётся tokenUsageScope; null — данных ещё нет */
  tokens: WorkerTokens | null;
  contextTokens?: WorkerTokens | null;
  tokenUsageScope?: 'session';
  /** Лимит контекста модели (из данных opencode); null/undefined — показывать только расход */
  contextLimit?: number | null;
}

const sumDefined = (...values: (number | undefined)[]): number => values.reduce<number>((acc, v) => acc + (v ?? 0), 0);

/** Токены текущей сессии воркера: сводка расхода, полоса контекста против лимита модели. */
export function WorkerTokenUsage({
  tokens,
  contextTokens,
  tokenUsageScope,
  contextLimit = null,
}: WorkerTokenUsageProps) {
  const cumulative = tokenUsageScope === 'session';
  const context = cumulative ? contextTokens : tokens;
  const cache = sumDefined(tokens?.cacheRead, tokens?.cacheWrite);
  const total = sumDefined(tokens?.input, tokens?.output, tokens?.reasoning, tokens?.cacheRead, tokens?.cacheWrite);
  // Размер последнего запроса не складывается с предыдущими запросами сессии.
  const contextUsed = context ? sumDefined(context.input, context.cacheRead, context.cacheWrite) : null;
  const hasLimit = typeof contextLimit === 'number' && contextLimit > 0;
  const ratio = hasLimit && contextUsed !== null ? contextUsed / contextLimit : null;
  const percent = ratio === null ? null : Math.round(ratio * 100);
  const high = ratio !== null && ratio >= 0.75;

  const rows: { label: string; value: number | undefined }[] = [
    { label: 'Вход без кэша', value: tokens?.input },
    { label: 'Выход', value: tokens?.output },
    { label: 'Рассуждения', value: tokens?.reasoning },
    { label: 'Кэш (чтение)', value: tokens?.cacheRead },
    { label: 'Кэш (запись)', value: tokens?.cacheWrite },
  ];

  return (
    <section className={styles.usage} aria-label={cumulative ? 'Токены текущей сессии' : 'Токены последнего шага'}>
      <div className={styles.head}>
        <h3>{cumulative ? 'Токены сессии' : 'Токены последнего шага'}</h3>
        <DotMatrix active={high} pattern={high ? 'pulse' : 'breathe'} lattice="circle" grid={5} size={16} />
      </div>
      {!tokens ? (
        <p className={styles.empty}>Данные о токенах ещё не поступили от воркера.</p>
      ) : (
        <>
          {!cumulative && (
            <p className={styles.hint}>
              Воркер передаёт расход одного шага. Сумма сессии появится после его обновления.
            </p>
          )}
          <dl className={styles.grid}>
            {rows.map(({ label, value }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd title={value?.toLocaleString('ru-RU')}>{value === undefined ? '—' : fmtCount(value)}</dd>
              </div>
            ))}
          </dl>
          <div className={styles.barRow}>
            <div className={styles.barText}>
              <span className={styles.barLabel}>Контекст последнего запроса</span>
              <span className={styles.barValue}>
                {fmtCount(contextUsed) ?? '—'}
                {hasLimit && ` из ${fmtCount(contextLimit)}`}
                {percent !== null && ` · ${percent}%`}
              </span>
            </div>
            <div
              className={styles.bar}
              role="progressbar"
              aria-valuemin={hasLimit ? 0 : undefined}
              aria-valuemax={hasLimit ? contextLimit : undefined}
              aria-valuenow={hasLimit && contextUsed !== null ? Math.min(contextUsed, contextLimit) : undefined}
              aria-label="Заполнение контекста модели"
              data-high={high || undefined}
              data-limit={hasLimit || undefined}
            >
              <span className={styles.barFill} style={{ width: `${Math.min(1, ratio ?? 0) * 100}%` }} />
            </div>
            {!hasLimit && <p className={styles.hint}>Лимит контекста модели не передан — показан только расход.</p>}
          </div>
          <p className={styles.total}>
            {cumulative ? 'Всего за сессию:' : 'За последний шаг:'} <strong>{fmtCount(total)}</strong>
            {cache > 0 && ` · из них кэш ${fmtCount(cache)}`}
            {percent !== null && ` · занято ${percent}% контекста`}
          </p>
        </>
      )}
    </section>
  );
}
