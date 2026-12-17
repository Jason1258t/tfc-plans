import { Link } from 'react-router-dom';
import { PROVIDERS, PROVIDER_LABEL, type ProviderId } from '../../model/agents';
import { providerSummaries } from '../../model/providers';
import { useWorkerSnapshot, workerStale } from '../../model/useWorkerSnapshot';
import styles from './ProvidersList.module.css';

const gatewayCards = {
  nvidia: {
    description: 'Прямое подключение к каталогу NVIDIA. Готовность, модели и история попыток.',
    to: '/dev/providers/nvidia',
  },
  freellmapi: {
    description: 'Отдельный шлюз со своими провайдерами и аккаунтами. Квоты, состояние и настройка подключения.',
    to: '/dev/freellmapi',
  },
} satisfies Record<ProviderId, { description: string; to: string }>;

/** Галерея шлюзов верхнего уровня. Внутренние провайдеры остаются на странице FreeLLMAPI. */
export function ProvidersList() {
  const { snapshot, loaded, error } = useWorkerSnapshot();
  const summaries = providerSummaries(snapshot);
  const stale = snapshot ? workerStale(snapshot) : false;

  return (
    <section className={styles.root} aria-labelledby="gateways-title">
      <header className={styles.head}>
        <h1 id="gateways-title">Шлюзы</h1>
        <p>Два способа подключения моделей к воркеру. Выберите шлюз, чтобы открыть его страницу.</p>
      </header>
      <ul className={styles.gallery}>
        {PROVIDERS.map((id) => {
          const { description, to } = gatewayCards[id];
          const summary = summaries.find((item) => item.provider === id);
          const status = stale
            ? 'Состояние устарело'
            : summary
              ? summary.statusText
              : loaded || error
                ? 'Нет данных'
                : 'Состояние загружается';
          return (
            <li key={id} className={styles.item}>
              <Link to={to} className={styles.card}>
                <span className={styles.status} data-ready={!stale && summary?.ready === true}>
                  {status}
                </span>
                <h2>{PROVIDER_LABEL[id]}</h2>
                <p>{description}</p>
                {!stale && summary?.problems[0] && <span className={styles.status}>{summary.problems[0]}</span>}
                {summary?.hasStats && (
                  <span className={styles.stats}>
                    Попыток: {summary.attempts.toLocaleString('ru-RU')} · Сбоев:{' '}
                    {summary.failed.toLocaleString('ru-RU')}
                  </span>
                )}
                <span className={styles.open}>
                  Открыть шлюз <span aria-hidden="true">→</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className={styles.source}>Состояние и накопленная статистика берутся из опубликованного снимка воркера.</p>
    </section>
  );
}
