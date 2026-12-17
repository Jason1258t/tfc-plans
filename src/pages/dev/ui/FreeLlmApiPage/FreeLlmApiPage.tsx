import { Link } from 'react-router-dom';
import { EmptyState, ErrorBox } from '@/shared/ui';
import { useWorkerSnapshot, workerStale } from '../../model/useWorkerSnapshot';
import { quotaOf } from '../../model/freellmapi';
import { fmtDateTime } from '../../model/workerFormat';
import styles from './FreeLlmApiPage.module.css';

/** Шлюзы FreeLLMAPI и опубликованный учёт квоты без предположений о подключении. */
export function FreeLlmApiPage() {
  const { snapshot, loaded, error } = useWorkerSnapshot();
  const fl = snapshot?.freellmapi;
  const stale = snapshot ? workerStale(snapshot) : false;
  const gateways = fl?.gateways ?? [];
  const quota = fl ? quotaOf(fl) : null;
  const status: ConnectionState = !fl
    ? 'Нет данных'
    : !fl.enabled
      ? 'Выключен'
      : fl.failed
        ? 'Ошибка проверки'
        : fl.ready === true
          ? 'Готов'
          : 'Готовность не подтверждена';
  const count = (value: number | null | undefined) =>
    value == null ? 'Не опубликовано' : value.toLocaleString('ru-RU');

  return (
    <section className={styles.root} aria-label="Шлюзы FreeLLMAPI">
      <header className={styles.head}>
        <h1>Шлюзы FreeLLMAPI</h1>
        <p>Опубликованные шлюзы, модели каталога и учёт квоты по последнему состоянию воркера.</p>
        <nav className={styles.links} aria-label="Связанные страницы FreeLLMAPI">
          <Link to="/dev/providers/freellmapi">Провайдер FreeLLMAPI →</Link>
          <Link to="/dev/models?provider=freellmapi">Модели FreeLLMAPI →</Link>
        </nav>
      </header>
      {!loaded && <p role="status">Загружаю состояние шлюзов…</p>}
      {error && <ErrorBox>Не удалось обновить состояние FreeLLMAPI: {error}</ErrorBox>}
      {loaded && !fl && (
        <EmptyState>
          Воркер ещё не опубликовал сведения о FreeLLMAPI. Это не подтверждает отсутствие подключённых шлюзов.
        </EmptyState>
      )}
      {fl && (
        <>
          {stale && (
            <p className={styles.notice}>Свежего состояния нет. Доступность шлюзов и остаток квоты могли измениться.</p>
          )}
          <section className={styles.card} aria-label="Состояние FreeLLMAPI">
            <h2>Состояние и квота</h2>
            <dl className={styles.metrics}>
              <div>
                <dt>{stale ? 'Последний известный статус' : 'Статус'}</dt>
                <dd data-tone={!stale && fl.ready && !fl.failed && fl.enabled ? 'ok' : 'neutral'}>{status}</dd>
              </div>
              <div>
                <dt>Выбранная модель</dt>
                <dd>{fl.model ?? 'Не опубликована'}</dd>
              </div>
              <div>
                <dt>Последняя проверка</dt>
                <dd>{fl.checkedAt ? fmtDateTime(fl.checkedAt) : 'Не опубликована'}</dd>
              </div>
              <div>
                <dt>Лимит токенов</dt>
                <dd>{count(quota?.limit)}</dd>
              </div>
              <div>
                <dt>Остаток токенов</dt>
                <dd>{quota?.unknownRemaining ? 'Неизвестен' : count(quota?.remaining)}</dd>
              </div>
              <div>
                <dt>Зарезервировано токенов</dt>
                <dd>{count(quota?.reservedTokens)}</dd>
              </div>
            </dl>
            <p className={styles.hint}>Квота — опубликованный учёт воркера. Резерв показан отдельно от остатка.</p>
            {fl.error && <ErrorBox>{fl.error}</ErrorBox>}
            {fl.cooldownUntil != null && fl.cooldownUntil > Date.now() && (
              <p className={styles.hint}>Пауза после проверки до {fmtDateTime(fl.cooldownUntil)}.</p>
            )}
          </section>
          <section aria-label="Опубликованные шлюзы">
            <h2 className={styles.sectionTitle}>Шлюзы · {gateways.length}</h2>
            {!gateways.length ? (
              <EmptyState>
                В снимке нет списка шлюзов. Старые версии воркера могут публиковать только общую квоту и модель.
              </EmptyState>
            ) : (
              <div className={styles.gateways}>
                {gateways.map((gateway) => (
                  <article className={styles.card} key={gateway.id}>
                    <header className={styles.gatewayHead}>
                      <h3>{gateway.name || gateway.id}</h3>
                      <span
                        className={styles.badge}
                        data-tone={!stale && gateway.available === true ? 'ok' : 'neutral'}
                      >
                        {stale
                          ? 'Статус устарел'
                          : gateway.available === true
                            ? 'Доступен'
                            : gateway.available === false
                              ? 'Недоступен'
                              : 'Нет данных'}
                      </span>
                    </header>
                    {gateway.reason && <p className={styles.hint}>{gateway.reason}</p>}
                    <dl className={styles.metrics}>
                      <div>
                        <dt>Лимит токенов</dt>
                        <dd>{count(gateway.limits?.limit)}</dd>
                      </div>
                      <div>
                        <dt>Остаток токенов</dt>
                        <dd>{count(gateway.limits?.remaining)}</dd>
                      </div>
                      <div>
                        <dt>Зарезервировано токенов</dt>
                        <dd>{count(gateway.limits?.reserved)}</dd>
                      </div>
                    </dl>
                    {gateway.quotaPoolId && (
                      <p className={styles.hint}>
                        Пул квоты: {gateway.quotaPoolId}. Несколько шлюзов могут использовать общий пул.
                      </p>
                    )}
                    <details className={styles.models}>
                      <summary>Модели в каталоге · {gateway.models.length}</summary>
                      {gateway.models.length ? (
                        <ul>
                          {gateway.models.map((model) => (
                            <li key={model}>{model}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className={styles.hint}>Модели этого шлюза не опубликованы.</p>
                      )}
                    </details>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
      <section className={styles.card} aria-label="Подключение шлюзов">
        <h2>Подключение шлюза</h2>
        <p className={styles.hint}>
          Хозяин подключает шлюзы на стороне FreeLLMAPI. После подключения опубликованные сведения появятся здесь при
          обновлении состояния воркера.
        </p>
      </section>
    </section>
  );
}

export type ConnectionState = 'Нет данных' | 'Выключен' | 'Ошибка проверки' | 'Готов' | 'Готовность не подтверждена';
