import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Tag } from '@/shared/ui';
import { useWorkerSnapshot } from '@/pages/dev/model/useWorkerSnapshot';
import { fmtSince } from '@/pages/dev/model/workerFormat';
import { DISCONNECTED_GATEWAYS, NOT_RECOMMENDED_GATEWAYS, RECOMMENDED_ORDER } from './freellmapi-disconnected';
import styles from './FreeLlmApiPage.module.css';

/** Состояние подключения шлюза, отображаемое на странице. */
type ConnectionState = 'не подключён' | 'отправлено' | 'проверяется' | 'готово' | 'ошибка';

interface ConnectionInfo {
  state: ConnectionState;
  reason: string | null;
  updatedAt: number | null;
}

/** Страница FreeLLMAPI: шлюзы и их модели, квота, скорость, неподключённые шлюзы по рекомендованности,
 * инструкция подключения нового шлюза и состояние подключения.
 *
 * Управление шлюзами через API воркера не доказано контрактом #671: шлюз добавляет хозяин на стороне
 * FreeLLMAPI, поэтому форма подключения — это инструкция, ключ в форму не вводится и не уходит на сервер.
 */
export function FreeLlmApiPage() {
  const navigate = useNavigate();
  const { snapshot, loaded, error: snapshotError } = useWorkerSnapshot();
  const fl = snapshot?.freellmapi ?? null;
  const gateways = fl?.gateways ?? [];

  const connection = useMemo<ConnectionInfo>(() => {
    if (!fl) return { state: 'не подключён', reason: null, updatedAt: null };
    if (fl.failed) return { state: 'ошибка', reason: fl.error ?? null, updatedAt: fl.checkedAt ?? null };
    if (fl.enabled && fl.ready) return { state: 'готово', reason: null, updatedAt: fl.checkedAt ?? null };
    if (fl.enabled && !fl.ready) return { state: 'проверяется', reason: null, updatedAt: fl.checkedAt ?? null };
    return { state: 'не подключён', reason: null, updatedAt: null };
  }, [fl]);

  const byId = new Map(DISCONNECTED_GATEWAYS.map((g) => [g.id, g]));
  const ordered = RECOMMENDED_ORDER.map((id) => byId.get(id)!).filter(Boolean);

  return (
    <section className={styles.root} aria-label="Страница FreeLLMAPI">
      <div className={styles.head}>
        <h1>FreeLLMAPI — шлюзы и подключение</h1>
        <p className={styles.sub}>
          Второй слот воркера: все шлюзы и их модели, доступность и причина, квота, скорость. Неподключённые шлюзы — по
          рекомендованности с условиями подключения. Исследования #641.
        </p>
      </div>

      {snapshotError && <div className={styles.errorBox}>Не удалось загрузить снимок воркера: {snapshotError}</div>}

      {/* Состояние подключения текущего слота */}
      <section className={styles.section} aria-label="Состояние подключения FreeLLMAPI">
        <h2>Состояние подключения</h2>
        <dl className={styles.statusList}>
          <div className={styles.row}>
            <dt>Состояние</dt>
            <dd className={connectionStateClass(connection.state)}>
              {connectionLabel(connection.state)}
              {connection.reason ? ` — ${connection.reason}` : ''}
            </dd>
          </div>
          <div className={styles.row}>
            <dt>Слот</dt>
            <dd>{fl ? (fl.enabled ? 'включён' : 'выключен в конфигурации') : 'нет данных'}</dd>
          </div>
          <div className={styles.row}>
            <dt>Модель слота</dt>
            <dd className={styles.mono}>{fl?.model ?? '—'}</dd>
          </div>
          <div className={styles.row}>
            <dt>Тир слота</dt>
            <dd>{fl?.tier ?? '—'}</dd>
          </div>
          <div className={styles.row}>
            <dt>Каталог проверен</dt>
            <dd>{fl?.checkedAt != null ? fmtSince(fl.checkedAt) + ' назад' : '—'}</dd>
          </div>
        </dl>
        <p className={styles.hint}>
          Состояние отражает снимок воркера (GET /dev/worker). «Проверяется» — слот включён, но модель ещё не прошла
          контрольный запрос; «ошибка» — сбой проверки с причиной.
        </p>
      </section>

      {/* Шлюзы и модели (из снимка воркера) */}
      <section className={styles.section} aria-label="Шлюзы FreeLLMAPI">
        <h2>Шлюзы и модели</h2>
        <p className={styles.hint}>
          Шлюз — провайдер за спиной FreeLLMAPI. Доступность, причина, квота и скорость берутся из снимка воркера;
          использование — по завершённым попыткам.
        </p>
        {!loaded ? (
          <p className={styles.hint}>Загружаю шлюзы FreeLLMAPI…</p>
        ) : gateways.length === 0 ? (
          <p className={styles.empty}>В снимке воркера нет шлюзов FreeLLMAPI.</p>
        ) : (
          <>
            <table className={styles.table} aria-label="Шлюзы FreeLLMAPI">
              <thead>
                <tr>
                  <th>Шлюз</th>
                  <th className={styles.num}>Доступность</th>
                  <th className={styles.num}>Моделей</th>
                  <th className={styles.num}>Лимит квоты</th>
                  <th className={styles.num}>Остаток</th>
                  <th className={styles.reason}>Причина недоступности</th>
                </tr>
              </thead>
              <tbody>
                {gateways.map((g) => {
                  const limit = g.limits?.limit == null ? 'не задан' : String(g.limits.limit);
                  const remaining = g.limits?.remaining == null ? '—' : String(g.limits.remaining);
                  return (
                    <tr key={g.id} className={styles.row}>
                      <td className={styles.model} title={g.name}>
                        <span className={styles.mono}>{g.name}</span>{' '}
                        <span className={cx(styles.badge, g.available ? styles.ok : styles.bad)}>
                          {g.available ? 'доступен' : 'недоступен'}
                        </span>
                      </td>
                      <td className={styles.num}>{g.models.length}</td>
                      <td className={styles.num}>{limit}</td>
                      <td className={styles.num}>{remaining}</td>
                      <td className={styles.reason}>{g.available ? '—' : (g.reason ?? '—')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <section className={styles.gatewayModels} aria-label="Модели шлюзов">
              <h3>Модели по шлюзам</h3>
              {gateways.map((g) => (
                <div key={g.id} className={styles.gatewayBlock}>
                  <div className={styles.gatewayHead}>
                    <span className={styles.mono}>{g.name}</span>
                    <span className={cx(styles.badge, g.available ? styles.ok : styles.bad)}>
                      {g.available ? 'доступен' : 'недоступен'}
                    </span>
                  </div>
                  <p className={styles.modelsList}>{g.models.length === 0 ? 'нет моделей' : g.models.join(', ')}</p>
                  {g.quotaPoolId && (
                    <p className={styles.pool}>
                      Пул квоты: <span className={styles.mono}>{g.quotaPoolId}</span>
                    </p>
                  )}
                </div>
              ))}
            </section>
          </>
        )}
      </section>

      {/* Неподключённые шлюзы — порядок по рекомендованности */}
      <section className={styles.section} aria-label="Неподключённые шлюзы">
        <h2>Неподключённые шлюзы — по рекомендованности</h2>
        <p className={styles.hint}>
          Шлюзы, которые ещё не подключены к FreeLLMAPI, в порядке рекомендованности из исследований #641: что это, на
          каких условиях бесплатно и как подключать. Ключи хранятся только у хозяина, не вводятся на сайте и не уходят
          на сервер.
        </p>
        {ordered.map((g) => (
          <article key={g.id} className={styles.gatewayCard}>
            <div className={styles.cardHead}>
              <span className={styles.cardRank}>#{g.rank}</span>
              <h3>{g.label}</h3>
              <Tag>бесплатный tier</Tag>
              {g.cardRequired && <Tag>требуется карта</Tag>}
            </div>
            <p className={styles.cardWhat}>{g.what}</p>
            <dl className={styles.cardMeta}>
              <div className={styles.cardRow}>
                <dt>Бесплатный tier</dt>
                <dd>{g.freeTier}</dd>
              </div>
              <div className={styles.cardRow}>
                <dt>Платёжная карта</dt>
                <dd>{g.cardRequired ? 'требуется' : 'не требуется'}</dd>
              </div>
              <div className={styles.cardRow}>
                <dt>Endpoint (OpenAI API)</dt>
                <dd className={styles.mono}>{g.endpoint}</dd>
              </div>
            </dl>
            <h4>Шаги подключения</h4>
            <ol className={styles.steps}>
              {g.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
            <p className={styles.checkCommand}>
              Проверка (замените $… на свой ключ, ключ не вводите на сайте):{' '}
              <span className={styles.mono}>{g.checkCommand}</span>
            </p>
            {g.notes?.length && (
              <>
                <h4>Примечания</h4>
                <ul className={styles.notes}>
                  {g.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </>
            )}
          </article>
        ))}
        {NOT_RECOMMENDED_GATEWAYS.length > 0 && (
          <>
            <h3>Не рекомендованы для бесплатного подключения</h3>
            <p className={styles.hint}>
              Требуют платёжную карту, предоплату или не имеют документально подтверждённого бесплатного API tier.
              Подробнее — задача #663 (скам- и подозрительные проекты).
            </p>
            <ul className={styles.notRecommended}>
              {NOT_RECOMMENDED_GATEWAYS.map((g) => (
                <li key={g.id}>
                  <span className={styles.mono}>{g.label}</span> — {g.reason}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {/* Инструкция подключения нового шлюза */}
      <section className={styles.section} aria-label="Подключить новый шлюз">
        <h2>Подключить новый шлюз</h2>
        <p className={styles.hint}>
          Управление шлюзами через API воркера не доказано клиентским контрактом #671: шлюз добавляет хозяин на стороне
          FreeLLMAPI (конфигурация роутера), а не через форму на сайте. Ниже — подготовленная инструкция, ключ в форму
          не вводится и не уходит на сервер.
        </p>
        <div className={styles.instructionBox}>
          <h3>Как подключить шлюз FreeLLMAPI</h3>
          <ol>
            <li>Выберите шлюз из списка выше (рекомендованный порядок: {RECOMMENDED_ORDER.join(' → ')}).</li>
            <li>
              Зарегистрируйте аккаунт на стороне провайдера (действие хозяина на своём устройстве; не от имени воркера и
              не скриптом массовой регистрации — см. #641, п.3).
            </li>
            <li>
              Получите API-ключ в личном кабинете провайдера и сохраните его только в переменной окружения — не кладите
              в репозиторий и не вводите на этом сайте.
            </li>
            <li>
              Добавьте провайдера в конфиг OpenCode
              <span className={styles.mono}>~/.config/opencode/opencode.json</span>: блок{' '}
              <span className={styles.mono}>providers</span> с <span className={styles.mono}>baseUrl</span>и{' '}
              <span className={styles.mono}>apiKey</span> из переменной окружения.
            </li>
            <li>
              Проверьте ключ командой <span className={styles.mono}>curl</span> с заголовком
              <span className={styles.mono}>Authorization: Bearer</span> на endpoint провайдера (список моделей должен
              вернуться без ключа в ответе).
            </li>
            <li>
              После добавления шлюза на стороне FreeLLMAPI снимок воркера обновится — появятся доступность, причина,
              квота и скорость шлюза.
            </li>
          </ol>
          <p className={styles.securityNote}>
            <strong>Безопасность ключа:</strong> API-ключ не попадает в логи сайта, снимки состояния и ответы API. Ключ
            передаётся только одним запросом от хозяина напрямую к провайдеру.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => void navigate('/dev/providers')}>
          К списку провайдеров
        </Button>
      </section>
    </section>
  );
}

function connectionLabel(state: ConnectionState): string {
  switch (state) {
    case 'готово':
      return 'Готово';
    case 'проверяется':
      return 'Проверяется';
    case 'ошибка':
      return 'Ошибка';
    case 'не подключён':
      return 'Не подключён';
    case 'отправлено':
      return 'Отправлено';
  }
}

function connectionStateClass(state: ConnectionState): string {
  switch (state) {
    case 'готово':
      return styles.stateOk;
    case 'проверяется':
      return styles.statePending;
    case 'ошибка':
      return styles.stateError;
    default:
      return styles.stateUnknown;
  }
}

function cx(...classes: Array<string | boolean | undefined | null>): string {
  return classes.filter(Boolean).join(' ');
}

export type { ConnectionState };
