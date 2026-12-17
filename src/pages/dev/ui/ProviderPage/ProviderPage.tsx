import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button, EmptyState, ErrorBox, Table } from '@/shared/ui';
import { cx } from '@/shared/lib';
import { providerDetail, type ProviderDetail, fmtStabilityPct } from '../../model/providers';
import { useWorkerSnapshot } from '../../model/useWorkerSnapshot';
import { fmtSince } from '../../model/workerFormat';
import { isProviderId, PROVIDER_LABEL } from '../../model/agents';
import styles from './ProviderPage.module.css';

/** Страница провайдера (/dev/providers/:provider) — ровно под одного провайдера:
 * готовность и причина, объём, скорость, модели с доступностью, лимиты и квота за период.
 * Ключи и адреса прокси в ответах API не показываются.
 */
export function ProviderPage() {
  const { provider: providerParam } = useParams<{ provider: string }>();
  const navigate = useNavigate();
  const provider = isProviderId(providerParam) ? providerParam : null;
  const nvidia = provider === 'nvidia';
  const label = provider ? PROVIDER_LABEL[provider] : providerParam;

  const { snapshot, loaded, error: snapshotError } = useWorkerSnapshot();
  const detail = provider ? providerDetail(snapshot, provider) : null;

  return (
    <section className={styles.root} aria-label={`Страница шлюза ${label}`}>
      <header className={styles.head}>
        <Link to="/dev/providers">← К галерее шлюзов</Link>
        <div className={styles.titleWrap}>
          <h1>{label}</h1>
          <p className={styles.sub}>
            {nvidia
              ? 'Прямое подключение воркера к NVIDIA API: готовность слота, результаты попыток и модели.'
              : 'Накопленная статистика и доступность моделей FreeLLMAPI.'}
          </p>
        </div>
      </header>
      {nvidia && (
        <section className={styles.section} aria-label="Подключение NVIDIA API">
          <h2>Подключение</h2>
          <p className={styles.hint}>
            Этот шлюз использует каталог NVIDIA напрямую, без FreeLLMAPI. Ключ хранится у воркера и не показывается на
            сайте. Статус ниже отражает опубликованные проверки, а не остаток квоты аккаунта NVIDIA.
          </p>
          <p>
            <Link to="/dev/models?provider=nvidia">Каталог моделей NVIDIA →</Link>
          </p>
        </section>
      )}
      {provider === 'freellmapi' && (
        <p>
          <Link to="/dev/freellmapi">← На страницу FreeLLMAPI</Link>
        </p>
      )}
      {!loaded && !snapshotError && (
        <p className={styles.hint} role="status">
          Загружаю статистику…
        </p>
      )}
      {snapshotError && !snapshot && <ErrorBox>Не удалось загрузить состояние шлюза: {snapshotError}</ErrorBox>}
      {loaded && !snapshotError && !detail && <EmptyState>Состояние шлюза не опубликовано.</EmptyState>}
      {detail && (
        <>
          {/* Готовность */}
          <section className={styles.section} aria-label="Готовность провайдера">
            <h2>Готовность провайдера</h2>
            <dl className={styles.readinessList}>
              <div className={styles.row}>
                <dt>Состояние</dt>
                <dd className={cx(detail.ready ? styles.valueOk : styles.valueBad)}>
                  {detail.ready ? 'Готов к работе' : 'Не готов'}
                  {detail.problems.length > 0 && ` — ${detail.problems.join(' · ')}`}
                </dd>
              </div>
              <div className={styles.row}>
                <dt>Модель</dt>
                <dd className={styles.mono}>{detail.model ?? '—'}</dd>
              </div>
              <div className={styles.row}>
                <dt>Тир</dt>
                <dd>{detail.tier ?? '—'}</dd>
              </div>
              <div className={styles.row}>
                <dt>Моделей в каталоге</dt>
                <dd>{detail.modelsCount}</dd>
              </div>
              {snapshot?.availability?.checkedAt != null && (
                <div className={styles.row}>
                  <dt>Каталог проверен</dt>
                  <dd>{fmtSince(snapshot?.availability?.checkedAt)} назад</dd>
                </div>
              )}
            </dl>
            {detail.problems.length > 0 && (
              <p className={styles.note}>
                <span aria-hidden="true">⚠</span> {detail.problems.join(' · ')}
              </p>
            )}
          </section>

          <section className={styles.section} aria-label="Объём работы провайдера">
            <h2>За всё время сбора</h2>
            <div className={styles.metricsGrid}>
              <CardStat label="Попыток" value={detail.hasStats ? String(detail.attempts) : '—'} />
              <CardStat label="Завершено" value={detail.hasStats ? String(detail.completed) : '—'} />
              <CardStat label="Сбоев" value={detail.hasStats ? String(detail.failed) : '—'} />
              <CardStat label="Входные токены" value={detail.hasTokens ? formatTokens(detail.input) : '—'} />
              <CardStat label="Выходные токены" value={detail.hasTokens ? formatTokens(detail.output) : '—'} />
            </div>
            <p className={styles.hint}>
              Сумма накопленных показателей моделей с однозначным провайдером. Разбивка по суткам и неделям не
              опубликована.
            </p>
          </section>

          {/* Модели */}
          <section className={styles.section} aria-label="Модели провайдера">
            <h2>Модели</h2>
            <p className={styles.hint}>
              Доступность определяется снимком воркера (каталог провайдера + контрольный запрос). Тир — назначение в
              каталоге, а не измеренная оценка качества.
            </p>
            {detail.models.length === 0 ? (
              <p className={styles.empty}>У провайдера нет моделей в снимке воркера.</p>
            ) : (
              <div className={styles.tableWrap}>
                <Table className={styles.table} aria-label="Модели провайдера">
                  <thead>
                    <tr>
                      <th>Модель</th>
                      <th className={styles.num}>Тир</th>
                      <th>Доступность</th>
                      <th className={styles.num}>Попыток</th>
                      <th className={styles.num}>Успешно</th>
                      <th className={styles.num}>Ошибок</th>
                      <th className={styles.num}>Длительность попытки</th>
                      <th className={styles.num}>Завершено, %</th>
                      <th className={styles.num}>Выходных токенов / попытку</th>
                      <th className={styles.num}>Проверено</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.models.map((m) => (
                      <tr key={m.id}>
                        <td className={styles.modelCell} title={m.name}>
                          <Button size="sm" variant="ghost" onClick={() => navigate(m.link)}>
                            {m.name}
                          </Button>
                        </td>
                        <td className={styles.num}>{m.tier ?? '—'}</td>
                        <td className={styles.statusCell}>
                          <span className={m.enabled && m.status === 'available' ? styles.badgeOk : styles.badgeBad}>
                            {m.status === 'available'
                              ? 'Доступна'
                              : m.status === 'unavailable'
                                ? 'Недоступна'
                                : m.status === 'unverified'
                                  ? 'Не проверена'
                                  : m.status === 'disabled'
                                    ? 'Провайдер выключен'
                                    : m.status === 'unsupported'
                                      ? 'Нет в каталоге'
                                      : '—'}
                          </span>
                          {m.reason && <span className={styles.reason}>{m.reason}</span>}
                        </td>
                        <td className={styles.num}>{m.hasStats ? m.attempts : '—'}</td>
                        <td className={styles.num}>{m.hasStats ? m.completed : '—'}</td>
                        <td className={styles.num}>{m.hasStats ? m.failed : '—'}</td>
                        <td className={styles.num}>
                          {m.speedMsPerAttempt != null ? `${Math.round(m.speedMsPerAttempt)} мс` : '—'}
                        </td>
                        <td className={styles.num}>{fmtStabilityPct(m.stability)}</td>
                        <td className={styles.num}>
                          {m.qualityTokensPerAttempt != null ? Math.round(m.qualityTokensPerAttempt) : '—'}
                        </td>
                        <td className={styles.num}>{m.checkedAt != null ? fmtSince(m.checkedAt) + ' назад' : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </section>

          <p className={styles.source}>Источник: опубликованный снимок воркера и накопленная статистика.</p>
        </>
      )}
    </section>
  );
}

function formatTokens(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v) || v < 0) return '—';
  return v.toLocaleString('ru-RU');
}

function CardStat({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.cardStat}>
      <div className={styles.cardStatValue}>{value}</div>
      <div className={styles.cardStatLabel}>{label}</div>
    </div>
  );
}

export type { ProviderDetail };
