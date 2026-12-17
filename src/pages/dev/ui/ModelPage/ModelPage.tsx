import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, EmptyState, ErrorBox, Table } from '@/shared/ui';
import { cx } from '@/shared/lib';
import { devApi, type WorkerModelStat } from '@/pages/dev/model/api';
import { modelDetail, modelWindow, type ModelDetail, WEEK_MS, DAY_MS } from '@/pages/dev/model/models';
import { useWorkerSnapshot } from '@/pages/dev/model/useWorkerSnapshot';
import { fmtDuration, fmtSince } from '@/pages/dev/model/workerFormat';
import styles from './ModelPage.module.css';

function fmtMsPerAttempt(v: number | null): string {
  if (v == null || !Number.isFinite(v) || v <= 0) return '—';
  return `${v.toFixed(0)} мс/попытка`;
}

function fmtTokens(v: number | null): string {
  if (v == null || !Number.isFinite(v) || v <= 0) return '—';
  return v.toLocaleString('ru-RU');
}

/** Токенов в секунду (выходные токены ÷ время, с). */
function fmtTokensPerSecond(v: number | null): string {
  if (v == null || !Number.isFinite(v) || v <= 0) return '—';
  return `${v.toFixed(1)} токен/с`;
}

/** Доля успешных попыток в процентах. */
function fmtStabilityPct(v: number | null): string {
  if (v === null) return '—';
  return `${Math.round(v * 100)} %`;
}

function missing(label: string): string {
  return `— ${label}`;
}

export function ModelPage() {
  const { provider: providerRaw, model: modelRaw } = useParams<{
    provider: string;
    subProvider: string;
    model: string;
  }>();
  const navigate = useNavigate();
  const provider = decodeURIComponent(providerRaw ?? '');
  const modelId = decodeURIComponent(modelRaw ?? '');

  const { snapshot, loaded, error: snapshotError } = useWorkerSnapshot();
  const [stats, setStats] = useState<WorkerModelStat[]>([]);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [period, setPeriod] = useState<'day' | 'week'>('day');

  useEffect(() => {
    let cancelled = false;
    devApi
      .workerStats()
      .then((list) => {
        if (!cancelled) setStats(Array.isArray(list) ? list : []);
      })
      .catch((e) => {
        if (!cancelled) {
          setStatsError((e as Error).message);
          setStats([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const detail = useMemo(() => modelDetail(snapshot, stats, provider, modelId), [snapshot, stats, provider, modelId]);

  const providerLink = `/dev/providers/${encodeURIComponent(provider)}`;

  const instances = useMemo(
    () => (snapshot?.instances ?? []).filter((inst) => inst.provider === provider),
    [snapshot, provider],
  );

  const history = useMemo(() => (snapshot?.history ?? []).slice(0, 8), [snapshot]);

  if (!loaded && !snapshotError && statsError === null) {
    return (
      <section className={styles.root} aria-label="Страница модели">
        <p className={styles.hint}>Загружаю страницу модели…</p>
      </section>
    );
  }
  if (snapshotError || statsError) {
    return (
      <section className={styles.root} aria-label="Страница модели">
        <ErrorBox>Не удалось загрузить страницу модели {snapshotError ?? statsError ?? ''}.</ErrorBox>
      </section>
    );
  }
  if (!detail) {
    return (
      <section className={styles.root} aria-label="Страница модели">
        <EmptyState>
          Модель «{modelRaw}» провайдера «{provider}» не найдена в снимке воркера.
        </EmptyState>
      </section>
    );
  }

  const day = modelWindow(detail, DAY_MS);
  const week = modelWindow(detail, WEEK_MS);
  const tokensPerSecond =
    detail.durationMs > 0 && detail.tokens.output > 0 ? detail.tokens.output / (detail.durationMs / 1000) : null;

  const tierLabel: Record<string, string> = {
    S: 'Ведущая модель — сложные и ответственные задачи.',
    A: 'Надёжная модель — основные задачи.',
    B: 'Модель для рутинных задач.',
    C: 'Базовая модель — простые задачи.',
  };

  return (
    <section className={styles.root} aria-label={`Страница модели ${detail.name}`}>
      <div className={styles.head}>
        <div className={styles.titleWrap}>
          <h1>{detail.name}</h1>
          <p className={styles.sub}>
            Страница модели: провайдер · подпровайдер · модель · статистика за сутки и неделю.
          </p>
        </div>
        <div className={styles.actions}>
          <Button size="sm" variant="ghost" onClick={() => navigate('/dev/models')}>
            ← К каталогу моделей
          </Button>
          <Button size="sm" variant="ghost" onClick={() => navigate(providerLink)}>
            Страница провайдера
          </Button>
        </div>
      </div>

      {/* Шапка */}
      <section className={styles.section} aria-label="Шапка модели">
        <dl className={styles.readinessList}>
          <div className={styles.row}>
            <dt>Провайдер</dt>
            <dd className={styles.mono}>{detail.provider}</dd>
          </div>
          <div className={styles.row}>
            <dt>Подпровайдер</dt>
            <dd className={styles.mono}>{detail.subProvider ?? '—'}</dd>
          </div>
          <div className={styles.row}>
            <dt>Модель</dt>
            <dd className={styles.mono} title={detail.name}>
              {detail.name}
            </dd>
          </div>
          <div className={styles.row}>
            <dt>Тир</dt>
            <dd>
              <span className={styles.tier}>{detail.tier ?? '—'}</span>
              {detail.tier ? ` — ${tierLabel[detail.tier]}` : ''}
            </dd>
          </div>
          <div className={styles.row}>
            <dt>Доступность</dt>
            <dd className={cx(detail.status === 'available' ? styles.valueOk : styles.valueBad)}>
              {detail.status === 'available'
                ? 'Доступна'
                : detail.status === 'unavailable'
                  ? 'Недоступна'
                  : detail.status === 'unverified'
                    ? 'Не проверена'
                    : detail.status === 'disabled'
                      ? 'Провайдер выключен'
                      : detail.status === 'unsupported'
                        ? 'Нет в каталоге'
                        : '—'}
              {detail.reason ? ` · ${detail.reason}` : ''}
            </dd>
          </div>
          {detail.checkedAt != null && (
            <div className={styles.row}>
              <dt>Каталог проверен</dt>
              <dd>{fmtSince(detail.checkedAt)} назад</dd>
            </div>
          )}
        </dl>
        <p className={styles.source}>
          Данные: снимок воркера (GET /dev/worker) и статистика попыток (GET /dev/stats). Ключи, адрес прокси и
          содержимое worker.env в ответы API не попадают.
        </p>
      </section>

      {/* Объём работы */}
      <section className={styles.section} aria-label="Объём работы модели">
        <h2>Объём работы</h2>
        <div className={styles.metricsGrid}>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{detail.attempts}</div>
            <div className={styles.cardStatLabel}>Попыток всего</div>
          </div>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{detail.completed}</div>
            <div className={styles.cardStatLabel}>Завершено успешно</div>
          </div>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{detail.failed}</div>
            <div className={styles.cardStatLabel}>Ошибок</div>
          </div>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{detail.toolCalls}</div>
            <div className={styles.cardStatLabel}>Шагов (вызовов инструментов)</div>
          </div>
        </div>
        <h3>Токены по категориям</h3>
        <div className={styles.tokenGrid}>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{fmtTokens(detail.tokens.input)}</div>
            <div className={styles.cardStatLabel}>Вход</div>
          </div>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{fmtTokens(detail.tokens.output)}</div>
            <div className={styles.cardStatLabel}>Выход</div>
          </div>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{fmtTokens(detail.tokens.reasoning)}</div>
            <div className={styles.cardStatLabel}>Рассуждения</div>
          </div>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{fmtTokens(detail.tokens.cacheRead)}</div>
            <div className={styles.cardStatLabel}>Чтение кэша</div>
          </div>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{fmtTokens(detail.tokens.cacheWrite)}</div>
            <div className={styles.cardStatLabel}>Запись кэша</div>
          </div>
        </div>
        <div className={styles.row}>
          <dt>Время выполнения</dt>
          <dd className={styles.mono}>{detail.durationMs > 0 ? fmtDuration(detail.durationMs) : '—'}</dd>
        </div>
        {detail.lastAt != null && (
          <div className={styles.row}>
            <dt>Последняя попытка</dt>
            <dd className={styles.mono}>{fmtSince(detail.lastAt)} назад</dd>
          </div>
        )}
        <p className={styles.source}>
          Источник: снимок воркера и агрегированная статистика попыток модели. Новых измерений на этой странице не
          появляется — цифры из каталога моделей (#677).
        </p>
      </section>

      {/* Скорость */}
      <section className={styles.section} aria-label="Скорость модели">
        <h2>Скорость генерации</h2>
        <div className={styles.metricsGrid}>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{fmtTokensPerSecond(tokensPerSecond)}</div>
            <div className={styles.cardStatLabel}>Токенов в секунду</div>
          </div>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{fmtMsPerAttempt(detail.speedMsPerAttempt)}</div>
            <div className={styles.cardStatLabel}>Мс на попытку</div>
          </div>
        </div>
        <div className={styles.row}>
          <dt>Время до первого токена (TTFT)</dt>
          <dd className={styles.mono}>{missing('нет замеров зонда скорости (#673)')}</dd>
        </div>
        <div className={styles.row}>
          <dt>Задержки</dt>
          <dd className={styles.mono}>{detail.delays > 0 ? `${detail.delays} мс` : '—'}</dd>
        </div>
        <p className={styles.hint}>
          Скорость считается из завершённых попыток воркера (выходные токены ÷ время). TTFT и замеры зонда скорости
          (#673) появляются здесь только после публикации замера этой моделью.
        </p>
      </section>

      {/* Стабильность */}
      <section className={styles.section} aria-label="Стабильность модели">
        <h2>Стабильность</h2>
        <div className={styles.metricsGrid}>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{fmtStabilityPct(detail.stability)}</div>
            <div className={styles.cardStatLabel}>Доля завершённых попыток</div>
          </div>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>
              {detail.attempts > 0 ? fmtStabilityPct(detail.failed / detail.attempts) : '—'}
            </div>
            <div className={styles.cardStatLabel}>Доля сбоев</div>
          </div>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>
              {detail.attempts > 0 ? fmtStabilityPct(detail.errors / detail.attempts) : '—'}
            </div>
            <div className={styles.cardStatLabel}>Ошибок на попытку</div>
          </div>
        </div>
        <div className={styles.row}>
          <dt>Ошибки 429 (лимит запросов)</dt>
          <dd className={styles.mono}>{missing('снимок воркера не выделяет 429 отдельно')}</dd>
        </div>
        <div className={styles.row}>
          <dt>Доступность за период</dt>
          <dd className={styles.mono}>
            {detail.status === 'available'
              ? 'Доступна'
              : detail.status === 'unavailable'
                ? 'Недоступна'
                : detail.status === 'unverified'
                  ? 'Не проверена'
                  : detail.status === 'disabled'
                    ? 'Провайдер выключен'
                    : detail.status === 'unsupported'
                      ? 'Нет в каталоге'
                      : '—'}
          </dd>
        </div>
        <p className={styles.hint}>
          Доступность определяется снимком воркера (каталог провайдера + контрольный запрос). 429 не выделяется снимком
          отдельно — показываются ошибки попыток в整.
        </p>
      </section>

      {/* Качество */}
      <section className={styles.section} aria-label="Качество модели">
        <h2>Качество ответов</h2>
        <div className={styles.bench}>
          <h4>Рейтинг Q/R/S</h4>
          <p>Нет данных — полная аналитика (breakdown Q/R/S) доступна только через OCW сервер (#761).</p>
        </div>
        <div className={styles.bench}>
          <h4>Доверие и охват</h4>
          <p>
            Confidence / coverage / freshness оценки модели недоступны без настроенного OCW сервера и его учётных данных
            (VITE_OCW_API).
          </p>
        </div>
      </section>

      {/* Бенчмарки */}
      <section className={styles.section} aria-label="Бенчмарки модели">
        <h2>Бенчмарки</h2>
        <div className={styles.bench}>
          <h4>Зонд скорости (#673)</h4>
          <p>Нет замеров зонда скорости для этой модели. TTFT и задержки появятся здесь после публикации замеров.</p>
        </div>
        <div className={styles.bench}>
          <h4>Оценка качества (#674)</h4>
          <p>Нет данных — локальные кейсы и открытые данные оценки качества недоступны без OCW сервера.</p>
        </div>
      </section>

      {/* Лимиты и квота */}
      <section className={styles.section} aria-label="Лимиты и квота модели">
        <h2>Лимиты и квота</h2>
        <dl className={styles.readinessList}>
          <div className={styles.row}>
            <dt>Квота модели</dt>
            <dd>не отслеживается снимком воркера на уровне модели</dd>
          </div>
          {detail.provider === 'freellmapi' && (
            <div className={styles.row}>
              <dt>Квота шлюза FreeLLMAPI</dt>
              <dd className={styles.mono}>см. страницу провайдера</dd>
            </div>
          )}
          <div className={styles.row}>
            <dt>Источник</dt>
            <dd>снимок воркера (GET /dev/worker)</dd>
          </div>
        </dl>
        <p className={styles.hint}>
          Лимит и остаток квоты модели не отслеживаются снимком воркера. Значение «не отслеживается» не означает
          бесконечность.
        </p>
      </section>

      {/* Тир и рекомендация */}
      <section className={styles.section} aria-label="Тир и рекомендация модели">
        <h2>Тир и рекомендация</h2>
        <div className={styles.metricsGrid}>
          <div className={styles.cardStat}>
            <div className={styles.cardStatValue}>{detail.tier ?? '—'}</div>
            <div className={styles.cardStatLabel}>Внутренний тир модели</div>
          </div>
        </div>
        <p>{detail.tier ? tierLabel[detail.tier] : 'Тир модели не определён в каталоге воркера.'}</p>
        <p className={styles.hint}>
          Тир — внутренняя оценка воркера (#675). Персонализированная рекомендация по применению формируется после
          оценки качества #765 — сейчас показана общая характеристика тира.
        </p>
      </section>

      {/* История за период */}
      <section className={styles.section} aria-label="История модели за период">
        <h2>История за период</h2>
        <div className={styles.periodToggle}>
          <button
            className={cx(period === 'day' ? styles.active : undefined)}
            onClick={() => setPeriod('day')}
            aria-pressed={period === 'day'}
          >
            Сутки
          </button>
          <button
            className={cx(period === 'week' ? styles.active : undefined)}
            onClick={() => setPeriod('week')}
            aria-pressed={period === 'week'}
          >
            Неделя
          </button>
        </div>
        {(period === 'day' ? day : week).hasData ? (
          <div className={styles.metricsGrid}>
            <div className={styles.cardStat}>
              <div className={styles.cardStatValue}>{(period === 'day' ? day : week).attempts}</div>
              <div className={styles.cardStatLabel}>{period === 'day' ? 'Попыток за сутки' : 'Попыток за неделю'}</div>
            </div>
            <div className={styles.cardStat}>
              <div className={styles.cardStatValue}>{(period === 'day' ? day : week).completed}</div>
              <div className={styles.cardStatLabel}>{period === 'day' ? 'Успешно за сутки' : 'Успешно за неделю'}</div>
            </div>
            <div className={styles.cardStat}>
              <div className={styles.cardStatValue}>{(period === 'day' ? day : week).failed}</div>
              <div className={styles.cardStatLabel}>{period === 'day' ? 'Ошибок за сутки' : 'Ошибок за неделю'}</div>
            </div>
          </div>
        ) : (
          <p className={styles.empty}>Нет попыток модели за выбранный период.</p>
        )}
        <p className={styles.hint}>
          Переключатель между сутками и неделей. Попытки считаются за период, если последняя попытка модели попала в
          окно; иначе — пустое состояние. Данные: статистика попыток (#672).
        </p>
      </section>

      {/* Связанные данные */}
      <section className={styles.section} aria-label="Связанные данные модели">
        <h2>Связанные данные</h2>
        <div className={styles.row}>
          <dt>Исполнители этой модели</dt>
          <dd>
            {instances.length === 0 ? (
              <span className={styles.empty}>В снимке воркера нет исполнителей этого провайдера.</span>
            ) : (
              <Table className={styles.table} aria-label="Исполнители модели">
                <thead>
                  <tr>
                    <th>Исполнитель</th>
                    <th>Роль</th>
                    <th>Статус</th>
                    <th className={styles.num}>Очередь</th>
                    <th>Текущая задача</th>
                    <th className={styles.num}>Модель</th>
                  </tr>
                </thead>
                <tbody>
                  {instances.map((inst) => (
                    <tr key={inst.id} className={styles.linkRow} onClick={() => navigate(`/dev/executor/${inst.id}`)}>
                      <td className={styles.modelCell}>{inst.name}</td>
                      <td>{inst.role === 'primary' ? 'Основной' : 'Тестовый'}</td>
                      <td>
                        {inst.status === 'idle'
                          ? 'Готов к работе'
                          : inst.status === 'busy'
                            ? 'Работает'
                            : inst.status === 'paused'
                              ? 'Пауза'
                              : 'Нет связи'}
                      </td>
                      <td className={styles.num}>{inst.queueLen}</td>
                      <td>{inst.current ? `#${inst.current.devId}` : '—'}</td>
                      <td className={styles.mono}>
                        {snapshot?.models?.find((m) => m.provider === inst.provider && m.enabled)?.name ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </dd>
        </div>
        {history.length > 0 ? (
          <div className={styles.row}>
            <dt>Последние попытки воркера</dt>
            <dd>
              <Table className={styles.table} aria-label="Последние попытки">
                <thead>
                  <tr>
                    <th>Задача</th>
                    <th className={styles.num}>Попытка</th>
                    <th>Исход</th>
                    <th className={styles.num}>Начато</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((a) => (
                    <tr key={`${a.devId}#${a.number}`}>
                      <td>#{a.devId}</td>
                      <td className={styles.num}>{a.number}</td>
                      <td>{a.outcome === 'completed' ? 'готово' : a.outcome === 'failed' ? 'сбой' : a.outcome}</td>
                      <td className={styles.num}>{a.startedAt != null ? fmtSince(a.startedAt) + ' назад' : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <p className={styles.hint}>
                Последние попытки этого провайдера из снимка воркера. История по конкретной модели — через страницу
                провайдера и страницы задач.
              </p>
            </dd>
          </div>
        ) : null}
        <p className={styles.source}>
          Исполнители из живого снимка воркера (реестр инстансов). Ссылки ведут на страницы исполнителей и провайдера.
        </p>
      </section>
    </section>
  );
}

export type { ModelDetail };
