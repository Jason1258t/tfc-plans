import { Link } from 'react-router-dom';
import { EmptyState, ErrorBox } from '@/shared/ui';
import { useWorkerSnapshot, workerStale } from '../../model/useWorkerSnapshot';
import { quotaOf } from '../../model/freellmapi';
import { useFreellmapiAdminConfig } from '../../model/useFreellmapiAdminConfig';
import { fmtDateTime } from '../../model/workerFormat';
import styles from './FreeLlmApiPage.module.css';

/** Внутренние провайдеры FreeLLMAPI и опубликованный учёт квоты без предположений о подключении. */
export function FreeLlmApiPage() {
  const { snapshot, loaded, error } = useWorkerSnapshot();
  const fl = snapshot?.freellmapi;
  const admin = useFreellmapiAdminConfig();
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
    <section className={styles.root} aria-label="Шлюз FreeLLMAPI">
      <header className={styles.head}>
        <Link to="/dev/providers">← К галерее шлюзов</Link>
        <h1>FreeLLMAPI</h1>
        <p>Подключённые провайдеры, модели и учёт квоты по последнему состоянию воркера.</p>
        <nav className={styles.links} aria-label="Связанные страницы FreeLLMAPI">
          <Link to="/dev/providers/freellmapi">Статистика попыток →</Link>
          <Link to="/dev/models?provider=freellmapi">Модели FreeLLMAPI →</Link>
        </nav>
      </header>
      {admin && (
        <section className={styles.card} aria-label="Админка FreeLLMAPI">
          <h2>Панель администратора</h2>
          <p>
            <a href={admin.url} target="_blank" rel="noreferrer">
              Открыть админку FreeLLMAPI ↗
            </a>
          </p>
          <p className={styles.hint}>Доступ только из сети Tailscale. Для входа нужен отдельный аккаунт FreeLLMAPI.</p>
          {admin.recoveryCommand && (
            <details>
              <summary>Забыли пароль FreeLLMAPI?</summary>
              <p>Запросите сброс на странице входа FreeLLMAPI, затем выполните команду в своём терминале.</p>
              <pre className={styles.recoveryCommand}>
                <code>{admin.recoveryCommand}</code>
              </pre>
              <p className={styles.hint}>Код из журнала введите только на странице сброса. Не отправляйте его в чат.</p>
            </details>
          )}
        </section>
      )}
      {!loaded && <p role="status">Загружаю состояние шлюзов…</p>}
      {error && <ErrorBox>Не удалось обновить состояние FreeLLMAPI: {error}</ErrorBox>}
      {loaded && !fl && (
        <EmptyState>
          Воркер ещё не опубликовал сведения о FreeLLMAPI. Это не подтверждает отсутствие подключённых шлюзов.
        </EmptyState>
      )}
      {fl && !fl.enabled && (
        <p className={styles.notice}>
          {stale ? 'По последним данным слот выключен.' : 'Слот выключен в настройках воркера.'} Для запуска нужны
          настроенный сервис, ключ исполнителя и успешная проверка модели. Этот статус не сообщает, какие аккаунты уже
          добавлены в сервис. Порядок подключения — ниже.
        </p>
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
          <section aria-label="Внутренние провайдеры">
            <h2 className={styles.sectionTitle}>Внутренние провайдеры · {gateways.length}</h2>
            {!gateways.length ? (
              <EmptyState>
                В снимке нет списка внутренних провайдеров. Это не означает, что они не подключены.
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
        <h2>Как включить второй слот</h2>
        <p className={styles.hint}>
          FreeLLMAPI — отдельный сервис, который объединяет ваши ключи провайдеров. Сначала хозяин настраивает его,
          затем подключает к нему воркер. Наличие этой страницы не означает, что сервис уже установлен.
        </p>
        <ol className={styles.steps}>
          <li>
            Разверните{' '}
            <a href="https://github.com/tashfeenahmed/freellmapi/blob/main/docs/en/install/01-install.md">
              FreeLLMAPI по инструкции проекта
            </a>{' '}
            на хосте, доступном воркеру, и откройте его панель управления.
          </li>
          <li>
            Создайте ключ хотя бы у одного провайдера из вариантов ниже и добавьте его на странице Keys в FreeLLMAPI.
          </li>
          <li>
            В Keys → Client profiles создайте отдельный профиль исполнителя и получите его ключ с префиксом{' '}
            <code>sk-cp-</code>.
          </li>
          <li>
            Проверьте доступные модели, ответ выбранной модели и вызов инструмента. Список моделей сам по себе ещё не
            подтверждает работу агента.
          </li>
          <li>
            Задайте адрес сервиса и ключ профиля в настройках воркера, включите слот и примените настройки между
            попытками. После обновления состояния здесь должны появиться выбранная модель и статус «Готов».
          </li>
        </ol>
        <details className={styles.models}>
          <summary>Параметры подключения для администратора</summary>
          <div className={styles.hint}>
            <p>
              В закрытом <code>config.json</code> воркера задайте <code>freellmapiUrl</code> без суффикса{' '}
              <code>/v1</code> и <code>freellmapiKey</code> — ключ профиля исполнителя. Файл хранится вне Git с правами
              0600. Только после успешной живой проверки установите <code>freellmapiEnabled: true</code>.
            </p>
            <p>
              Адрес <code>http://127.0.0.1:3001</code> подходит, только если сервис и воркер на одной машине. Для
              другого хоста нужен его доступный HTTPS-адрес.
            </p>
            <p>
              Ключ исполнителя также задаётся как <code>FREELLMAPI_API_KEY</code> в закрытом <code>worker.env</code>{' '}
              (0600). Одной переменной окружения текущей версии недостаточно: ключ нужен и в конфигурации.
            </p>
            <p>
              Проверки с ключом профиля: <code>GET /v1/models?available=true&amp;execution_status=ready</code>,{' '}
              <code>GET /v1/gateways</code>, <code>POST /v1/chat/completions</code> и выполнение вызова инструмента.
              Отсутствие доступа к списку шлюзов не подтверждает отсутствие моделей.
            </p>
            <p>
              Для второго слота требуется отдельное окружение исполнителя с ключом профиля. Unified key диспетчера и
              ключ NVIDIA туда не передаются. Перезапуск установленного воркера выполняет владелец, когда нет активных
              попыток.
            </p>
          </div>
        </details>
      </section>
      <section aria-label="Аккаунты провайдеров">
        <h2 className={styles.sectionTitle}>Какие аккаунты добавить</h2>
        <p className={styles.hint}>
          Начать можно с одного провайдера. Это варианты подключения; доступность и лимиты своего аккаунта проверяйте в
          кабинете.
        </p>
        <div className={styles.gateways}>
          <article className={styles.card}>
            <h3>Groq</h3>
            <p className={styles.hint}>
              Для быстрых ответов открытых моделей. Создайте аккаунт в Groq Console, получите{' '}
              <a href="https://console.groq.com/keys">API-ключ</a> и добавьте его на Keys в FreeLLMAPI.
            </p>
            <p className={styles.hint}>
              У бесплатного плана есть лимиты запросов и токенов, разные для моделей.{' '}
              <a href="https://console.groq.com/docs/rate-limits">Условия и лимиты Groq</a>.
            </p>
          </article>
          <article className={styles.card}>
            <h3>Google AI Studio</h3>
            <p className={styles.hint}>
              Для моделей Gemini. Войдите с Google-аккаунтом, создайте{' '}
              <a href="https://aistudio.google.com/apikey">API-ключ проекта</a> и добавьте его на Keys в FreeLLMAPI.
            </p>
            <p className={styles.hint}>
              Бесплатный доступ зависит от модели и проекта. Данные бесплатного плана используются для улучшения
              продуктов Google. <a href="https://aistudio.google.com/docs/pricing">Тарифы и условия Gemini API</a>.
            </p>
          </article>
          <article className={styles.card}>
            <h3>OpenRouter</h3>
            <p className={styles.hint}>
              Для доступа к нескольким семействам моделей через один аккаунт. Создайте{' '}
              <a href="https://openrouter.ai/keys">API-ключ OpenRouter</a> и добавьте его на Keys в FreeLLMAPI.
            </p>
            <p className={styles.hint}>
              Для бесплатного режима выбирайте только модели <code>:free</code> или <code>openrouter/free</code>.
              Дневные лимиты запросов могут быстро закончиться в длинной агентской сессии.{' '}
              <a href="https://openrouter.ai/collections/free-models">Бесплатные модели и условия</a>.
            </p>
          </article>
        </div>
      </section>
    </section>
  );
}

export type ConnectionState = 'Нет данных' | 'Выключен' | 'Ошибка проверки' | 'Готов' | 'Готовность не подтверждена';
