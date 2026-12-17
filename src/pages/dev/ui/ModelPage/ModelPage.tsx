import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, EmptyState, ErrorBox } from '@/shared/ui';
import { cx } from '@/shared/lib';
import { devApi, type WorkerModelStat } from '@/pages/dev/model/api';
import { modelDetail, type ModelDetail } from '@/pages/dev/model/models';
import { useWorkerSnapshot } from '@/pages/dev/model/useWorkerSnapshot';
import { fmtDuration, fmtSince } from '@/pages/dev/model/workerFormat';
import styles from './ModelPage.module.css';

function fmtMsPerAttempt(v: number | null): string {
  if (v == null || !Number.isFinite(v) || v < 0) return '—';
  return `${v.toFixed(0)} мс/попытка`;
}

function fmtTokens(v: number | null): string {
  if (v == null || !Number.isFinite(v) || v < 0) return '—';
  return v.toLocaleString('ru-RU');
}

/** Доля успешных попыток в процентах. */
function fmtStabilityPct(v: number | null): string {
  if (v === null) return '—';
  return `${Math.round(v * 100)} %`;
}

export function ModelPage() {
  const {
    provider: providerRaw,
    model: modelRaw,
    subprovider,
  } = useParams<{
    provider: string;
    subprovider: string;
    model: string;
  }>();
  const navigate = useNavigate();
  const provider = providerRaw ?? '';
  const modelId = modelRaw ?? '';
  const selectedSubprovider = subprovider === '_' || subprovider === 'шлюз' ? null : subprovider;

  const { snapshot, loaded, error: snapshotError } = useWorkerSnapshot();
  const [fallbackStats, setStats] = useState<WorkerModelStat[] | null>(null);
  const stats = snapshot?.stats ?? fallbackStats;
  const [statsError, setStatsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!snapshot) return;
    if (snapshot.stats) return;
    devApi
      .workerStats()
      .then((list) => {
        if (!cancelled) {
          setStats(Array.isArray(list) ? list : []);
          setStatsError(null);
        }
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
  }, [snapshot]);

  const detail = useMemo(
    () => modelDetail(snapshot, stats ?? [], provider, modelId, selectedSubprovider),
    [snapshot, stats, provider, modelId, selectedSubprovider],
  );

  const providerLink = `/dev/providers/${encodeURIComponent(provider)}`;

  if ((!loaded || (!stats && !!snapshot)) && !snapshotError && statsError === null) {
    return (
      <section className={styles.root} aria-label="Страница модели">
        <p className={styles.hint}>Загружаю страницу модели…</p>
      </section>
    );
  }
  if ((!snapshot && snapshotError) || (!snapshot?.stats && statsError)) {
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

  return (
    <section className={styles.root} aria-label={`Страница модели ${detail.name}`}>
      <div className={styles.head}>
        <div className={styles.titleWrap}>
          <h1>{detail.name}</h1>
          <p className={styles.sub}>Доступность, результаты попыток и расход токенов за всё время сбора.</p>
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
            <dt>Автор модели</dt>
            <dd>{detail.owner}</dd>
          </div>
          <div className={styles.row}>
            <dt>Сервис доступа</dt>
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
              <span className={styles.tier}>{detail.tier ?? '—'}</span>— из политики выбора моделей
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
        <p className={styles.hint}>
          Накопленные показатели без разбивки по датам. Длительность попытки включает работу инструментов и ожидания.
        </p>
        <p className={styles.hint}>Средняя длительность попытки: {fmtMsPerAttempt(detail.speedMsPerAttempt)}</p>
      </section>

      <section className={styles.section} aria-label="Объём работы модели">
        <h2>За всё время сбора</h2>
        {!detail.hasStats && (
          <p className={styles.hint}>Замеры модели не опубликованы или не имеют однозначного провайдера.</p>
        )}
        <dl className={styles.metricsGrid}>
          {[
            ['Попыток', detail.attempts, detail.hasStats],
            ['Завершено', detail.completed, detail.hasStats],
            ['Сбоев', detail.failed, detail.hasStats],
            ['Вызовов инструментов', detail.toolCalls, detail.hasStats],
            ['Входные токены', detail.tokens.input, detail.hasTokens],
            ['Выходные токены', detail.tokens.output, detail.hasTokens],
            ['Токены рассуждений', detail.tokens.reasoning, detail.hasTokens],
            ['Чтение кэша', detail.tokens.cacheRead, detail.hasTokens],
            ['Запись кэша', detail.tokens.cacheWrite, detail.hasTokens],
          ].map(([label, value, known]) => (
            <div key={String(label)} className={styles.cardStat}>
              <dt className={styles.cardStatLabel}>{label}</dt>
              <dd className={styles.cardStatValue}>{known ? fmtTokens(Number(value)) : '—'}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.hint}>Суммарная длительность: {detail.hasStats ? fmtDuration(detail.durationMs) : '—'}</p>
        {detail.lastAt != null && <p className={styles.hint}>Последняя попытка: {fmtSince(detail.lastAt)} назад</p>}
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
              {detail.attempts > 0 ? (detail.errors / detail.attempts).toFixed(2) : '—'}
            </div>
            <div className={styles.cardStatLabel}>Ошибок на попытку</div>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-label="Оценки и ограничения данных">
        <h2>Как читать показатели</h2>
        <p className={styles.hint}>
          Доля завершённых попыток описывает результат запуска. Она не оценивает качество кода. Оценки качества,
          скорость генерации и статистика за сутки или неделю в этих данных отсутствуют.
        </p>
        <Button size="sm" variant="ghost" onClick={() => navigate(providerLink)}>
          Модели и состояние провайдера
        </Button>
      </section>
    </section>
  );
}

export type { ModelDetail };
