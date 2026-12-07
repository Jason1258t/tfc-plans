import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { WorkerTokens } from '../../model/api';
import { fmtCount } from '../../model/workerFormat';
import styles from './WorkerTokenUsage.module.css';

export interface WorkerTokenUsageProps {
  /** Суммарные токены текущей сессии из снимка воркера; null — данных ещё нет */
  tokens: WorkerTokens | null;
  /** Лимит контекста модели (из данных opencode); null/undefined — показывать только расход */
  contextLimit?: number | null;
}

const sumDefined = (...values: (number | undefined)[]): number => values.reduce<number>((acc, v) => acc + (v ?? 0), 0);

/** Токены текущей сессии воркера: сводка расхода, полоса контекста против лимита модели. */
export function WorkerTokenUsage({ tokens, contextLimit = null }: WorkerTokenUsageProps) {
  const input = tokens?.input ?? 0;
  const cacheRead = tokens?.cacheRead ?? 0;
  const cache = sumDefined(tokens?.cacheRead, tokens?.cacheWrite);
  const total = sumDefined(tokens?.input, tokens?.output, tokens?.reasoning, tokens?.cacheRead, tokens?.cacheWrite);
  // Текущий контекст — то, что модель держит во входе (включая прочитанное из кэша)
  const contextUsed = input + cacheRead;
  const hasLimit = typeof contextLimit === 'number' && contextLimit > 0;
  const ratio = hasLimit ? Math.min(1, contextUsed / contextLimit) : null;
  const percent = ratio === null ? null : Math.round(ratio * 100);
  const high = ratio !== null && ratio >= 0.75;

  const rows: { label: string; value: number | undefined }[] = [
    { label: 'Вход', value: tokens?.input },
    { label: 'Выход', value: tokens?.output },
    { label: 'Рассуждения', value: tokens?.reasoning },
    { label: 'Кэш (чтение)', value: tokens?.cacheRead },
    { label: 'Кэш (запись)', value: tokens?.cacheWrite },
  ];

  return (
    <section className={styles.usage} aria-label="Токены текущей сессии">
      <div className={styles.head}>
        <h3>Токены сессии</h3>
        <DotMatrix active={high} pattern={high ? 'pulse' : 'breathe'} lattice="circle" grid={5} size={16} />
      </div>
      {!tokens ? (
        <p className={styles.empty}>Данные о токенах ещё не поступили от воркера.</p>
      ) : (
        <>
          <dl className={styles.grid}>
            {rows.map(({ label, value }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value === undefined ? '—' : fmtCount(value)}</dd>
              </div>
            ))}
          </dl>
          <div className={styles.barRow}>
            <div className={styles.barText}>
              <span className={styles.barLabel}>Контекст</span>
              <span className={styles.barValue}>
                {fmtCount(contextUsed)}
                {hasLimit && ` из ${fmtCount(contextLimit)}`}
                {percent !== null && ` · ${percent}%`}
              </span>
            </div>
            <div
              className={styles.bar}
              role="progressbar"
              aria-valuemin={hasLimit ? 0 : undefined}
              aria-valuemax={hasLimit ? contextLimit : undefined}
              aria-valuenow={hasLimit ? contextUsed : undefined}
              aria-label="Заполнение контекста модели"
              data-high={high || undefined}
              data-limit={hasLimit || undefined}
            >
              <span className={styles.barFill} style={{ width: hasLimit ? `${(ratio ?? 0) * 100}%` : '100%' }} />
            </div>
            {!hasLimit && <p className={styles.hint}>Лимит контекста модели не передан — показан только расход.</p>}
          </div>
          <p className={styles.total}>
            Всего израсходовано: <strong>{fmtCount(total)}</strong>
            {cache > 0 && ` · из них кэш ${fmtCount(cache)}`}
            {percent !== null && ` · занято ${percent}% контекста`}
          </p>
        </>
      )}
    </section>
  );
}
