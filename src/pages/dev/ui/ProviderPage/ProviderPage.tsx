import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, EmptyState, ErrorBox, Table } from '@/shared/ui';
import { cx } from '@/shared/lib';
import { providerDetail, type ProviderDetail, fmtStabilityPct, fmtTokensPerSecond } from '../../model/providers';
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
  const provider = isProviderId(providerParam) ? providerParam : 'nvidia';
  const label = PROVIDER_LABEL[provider];

  const { snapshot, loaded, error: snapshotError } = useWorkerSnapshot();
  const [detail, setDetail] = useState<ProviderDetail | null>(null);

  useEffect(() => {
    if (!snapshot) {
      setDetail(null);
      return;
    }
    setDetail(providerDetail(snapshot, provider));
  }, [snapshot, provider]);

  if (!loaded && !snapshotError) {
    return (
      <section className={styles.root} aria-label={`Страница провайдера ${label}`}>
        <p className={styles.hint}>Загружаю страницу провайдера…</p>
      </section>
    );
  }
  if (snapshotError) {
    return (
      <section className={styles.root} aria-label={`Страница провайдера ${label}`}>
        <ErrorBox>Не удалось загрузить страницу провайдера: {snapshotError}</ErrorBox>
      </section>
    );
  }
  if (!detail) {
    return (
      <section className={styles.root} aria-label={`Страница провайдера ${label}`}>
        <EmptyState>Провайдер «{label}» не найден в снимке воркера.</EmptyState>
      </section>
    );
  }

  return (
    <section className={styles.root} aria-label={`Страница провайдера ${label}`}>
      <div className={styles.head}>
        <Button size="sm" variant="ghost" onClick={() => navigate(-1)} aria-label="Назад к списку провайдеров">
          ← Назад к провайдерам
        </Button>
        <div className={styles.titleWrap}>
          <h1>{label}</h1>
          <p className={styles.sub}>Страница провайдера: готовность, объём, скорость, модели, квота.</p>
        </div>
      </div>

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
          {detail.checkedAt != null && (
            <div className={styles.row}>
              <dt>Каталог проверен</dt>
              <dd>{fmtSince(detail.checkedAt)} назад</dd>
            </div>
          )}
        </dl>
        {detail.problems.length > 0 && (
          <p className={styles.note}>
            <span aria-hidden="true">⚠</span> {detail.problems.join(' · ')}
          </p>
        )}
      </section>

      {/* Объём работы */}
      <section className={styles.section} aria-label="Объём работы провайдера">
        <h2>Объём работы</h2>
        <div className={styles.metricsGrid}>
          <CardStat label="Попыток за сутки" value={String(detail.usage.attemptsDay)} />
          <CardStat label="Попыток за неделю" value={String(detail.usage.attemptsWeek)} />
          <CardStat label="Успешно за сутки" value={String(detail.usage.completedDay)} />
          <CardStat label="Успешно за неделю" value={String(detail.usage.completedWeek)} />
          <CardStat label="Ошибок за сутки" value={String(detail.usage.failedDay)} />
          <CardStat label="Ошибок за неделю" value={String(detail.usage.failedWeek)} />
          <CardStat label="Задач за сутки" value={String(detail.tasks.tasksDay)} />
          <CardStat label="Задач за неделю" value={String(detail.tasks.tasksWeek)} />
        </div>
        <h3>Токены по категориям</h3>
        <div className={styles.tokenGrid}>
          <CardStat label="Вход (сутки)" value={formatTokens(detail.usage.tokensDay.input)} />
          <CardStat label="Выход (сутки)" value={formatTokens(detail.usage.tokensDay.output)} />
          <CardStat label="Вход (неделя)" value={formatTokens(detail.usage.tokensWeek.input)} />
          <CardStat label="Выход (неделя)" value={formatTokens(detail.usage.tokensWeek.output)} />
        </div>
      </section>

      {/* Скорость */}
      <section className={styles.section} aria-label="Скорость провайдера">
        <h2>Скорость генерации</h2>
        <div className={styles.metricsGrid}>
          <CardStat label="Токенов в секунду (сутки)" value={fmtTokensPerSecond(detail.usage.tokensPerSecondDay)} />
          <CardStat label="Токенов в секунду (неделя)" value={fmtTokensPerSecond(detail.usage.tokensPerSecondWeek)} />
          <CardStat
            label="Время выполнения (сутки)"
            value={detail.usage.durationMsDay > 0 ? `${(detail.usage.durationMsDay / 1000).toFixed(1)} с` : '—'}
          />
          <CardStat
            label="Время выполнения (неделя)"
            value={detail.usage.durationMsWeek > 0 ? `${(detail.usage.durationMsWeek / 1000).toFixed(1)} с` : '—'}
          />
        </div>
        <p className={styles.hint}>
          Скорость считается из завершённых попыток воркера (выходные токены ÷ время). Время до первого токена (TTFT)
          показывает зонд скорости (#673) — доступен, если провайдер публиковал замеры.
        </p>
      </section>

      {/* Модели */}
      <section className={styles.section} aria-label="Модели провайдера">
        <h2>Модели</h2>
        <p className={styles.hint}>
          Доступность определяется снимком воркера (каталог провайдера + контрольный запрос). Тир — из каталога моделей
          (#677).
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
                  <th className={styles.num}>Скорость</th>
                  <th className={styles.num}>Стабильность</th>
                  <th className={styles.num}>Качество</th>
                  <th className={styles.num}>Проверено</th>
                </tr>
              </thead>
              <tbody>
                {detail.models.map((m) => (
                  <tr key={m.id} className={styles.linkRow} onClick={() => void navigate(m.link)}>
                    <td className={styles.modelCell} title={m.name}>
                      {m.name}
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
                    <td className={styles.num}>{m.attempts}</td>
                    <td className={styles.num}>{m.completed}</td>
                    <td className={styles.num}>{m.failed}</td>
                    <td className={styles.num}>
                      {m.speedMsPerAttempt != null ? `${(1000 / m.speedMsPerAttempt).toFixed(1)} токен/с` : '—'}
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

      {/* Квота */}
      <section className={styles.section} aria-label="Квота провайдера">
        <h2>Лимиты и квота</h2>
        <p className={styles.hint}>
          Лимит и остаток квоты провайдера за период. Значение «неизвестно» не означает бесконечность — квота просто не
          отслеживается снимком воркера для этого провайдера.
        </p>
        <dl className={styles.quotaList}>
          <div className={styles.row}>
            <dt>Квота за сутки</dt>
            <dd>не отслеживается снимком</dd>
          </div>
          <div className={styles.row}>
            <dt>Квота за неделю</dt>
            <dd>не отслеживается снимком</dd>
          </div>
          <div className={styles.row}>
            <dt>Зарезервировано</dt>
            <dd>—</dd>
          </div>
          <div className={styles.row}>
            <dt>Источник</dt>
            <dd>снимок воркера (GET /dev/worker)</dd>
          </div>
        </dl>
      </section>

      <p className={styles.source}>
        Данные: снимок воркера (GET /dev/worker) и статистика попыток (GET /dev/stats). Ключи, адрес прокси и содержимое
        worker.env в ответы API не попадают.
      </p>
    </section>
  );
}

function formatTokens(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v) || v <= 0) return '—';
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
