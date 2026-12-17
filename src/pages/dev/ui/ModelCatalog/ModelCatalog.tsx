import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, ErrorBox, Input, Select, TableWrap, Tag } from '@/shared/ui';
import { type ModelCatalogRow, modelCatalog, type WorkerModelStatus } from '../../model/api';
import { modelLink } from '@/pages/dev/model/models';
import { useWorkerSnapshot } from '../../model/useWorkerSnapshot';
import { fmtSince } from '../../model/workerFormat';
import styles from './ModelCatalog.module.css';

const PROVIDERS: { value: string; label: string }[] = [
  { value: '', label: 'Все провайдеры' },
  { value: 'nvidia', label: 'NVIDIA' },
  { value: 'freellmapi', label: 'FreeLLMAPI (шлюз)' },
];

const SORT_LABELS: Record<string, string> = {
  speedMsPerAttempt: 'Длительность попытки',
  stability: 'Завершено, %',
  qualityTokensPerAttempt: 'Выходных токенов / попытку',
  tier: 'Тир',
};

type SortDir = 'asc' | 'desc';

function fmtMsPerAttempt(v: number | null): string {
  if (v == null || !Number.isFinite(v) || v <= 0) return '—';
  return `${v.toFixed(0)} мс/попытка`;
}

function fmtRate(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return `${(v * 100).toFixed(0)}%`;
}

function fmtTokens(v: number | null): string {
  if (v == null || !Number.isFinite(v) || v <= 0) return '—';
  return `${v.toFixed(0)}`;
}

function fmtTier(tier: ModelCatalogRow['tier']): string {
  return tier;
}

function statusTone(status: WorkerModelStatus | null): 'ok' | 'bad' | 'unknown' {
  switch (status) {
    case 'available':
      return 'ok';
    case 'unavailable':
      return 'bad';
    default:
      return 'unknown';
  }
}

function statusLabel(status: WorkerModelStatus | null, reason: string | null): string {
  switch (status) {
    case 'available':
      return 'Доступна';
    case 'unavailable':
      return 'Недоступна';
    case 'unverified':
      return 'Не проверена';
    case 'disabled':
      return 'Провайдер выключен';
    case 'unsupported':
      return 'Нет в каталоге';
    default:
      return reason ?? '—';
  }
}

export function ModelCatalog() {
  const navigate = useNavigate();
  const { snapshot, loaded, error: snapshotError } = useWorkerSnapshot();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<ModelCatalogRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [providerFilter, setProviderFilter] = useState(params.get('provider') ?? '');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(params.get('sort'));
  const [sortDir, setSortDir] = useState<SortDir>(params.get('dir') === 'desc' ? 'desc' : 'asc');

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await modelCatalog(snapshot);
      setRows(data);
    } catch (e) {
      setError((e as Error).message);
      setRows([]);
    }
  }, [snapshot]);

  // Загрузка при монтировании; повторная — по кнопке «Обновить»
  useEffect(() => {
    if (loaded && snapshot) void load();
  }, [load, loaded, snapshot]);

  const filtered = useMemo(() => {
    const list = rows ?? [];
    const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return list.filter(
      (r) =>
        (!providerFilter || r.provider === providerFilter) &&
        words.every((word) => `${r.name} ${r.id} ${r.provider} ${r.owner}`.toLowerCase().includes(word)),
    );
  }, [rows, providerFilter, query]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = (a as unknown as Record<string, unknown>)[sortKey];
      const bv = (b as unknown as Record<string, unknown>)[sortKey];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === 'string' && typeof bv === 'string') {
        return av.localeCompare(bv, 'ru') * dir;
      }
      return (Number(av) - Number(bv)) * dir;
    });
  }, [filtered, sortKey, sortDir]);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
    setParams((p) => {
      p.set('sort', key);
      p.set('dir', sortKey === key ? (sortDir === 'asc' ? 'desc' : 'asc') : 'asc');
      return p;
    });
  };

  const handleProviderChange = (value: string) => {
    setProviderFilter(value);
    setParams((p) => {
      if (value) p.set('provider', value);
      else p.delete('provider');
      return p;
    });
  };

  if (!rows && !error && !snapshotError && (!loaded || snapshot)) {
    return (
      <section className={styles.root} aria-label="Каталог моделей">
        <div className={styles.head}>
          <div className={styles.titleWrap}>
            <h1 className={styles.title}>Каталог моделей</h1>
            <div className={styles.sub}>Доступность, накопленные результаты попыток и расход токенов</div>
          </div>
          <p className={styles.sub}>Загружаю модели…</p>
        </div>
      </section>
    );
  }

  if (error || !snapshot) {
    return (
      <section className={styles.root} aria-label="Каталог моделей">
        <div className={styles.head}>
          <div className={styles.titleWrap}>
            <h1 className={styles.title}>Каталог моделей</h1>
          </div>
        </div>
        <ErrorBox>
          Не удалось загрузить каталог моделей: {error ?? snapshotError ?? 'Снимок ещё не опубликован'}
        </ErrorBox>
        <Button onClick={() => void load()}>Повторить загрузку</Button>
      </section>
    );
  }

  if (rows?.length === 0 && !providerFilter) {
    return (
      <section className={styles.root} aria-label="Каталог моделей">
        <div className={styles.head}>
          <div className={styles.titleWrap}>
            <h1 className={styles.title}>Каталог моделей</h1>
          </div>
        </div>
        <EmptyState>Моделей не найдено.</EmptyState>
      </section>
    );
  }

  const matchedKeys = new Set((rows ?? []).map((row) => row.statsKey));
  const unmatched = (snapshot.stats ?? []).filter((entry) => !matchedKeys.has(entry.model));
  const checkedAt = rows?.[0]?.source.checkedAt;
  const sourceLabel =
    checkedAt != null
      ? `Данные из снимка воркера · проверено ${fmtSince(checkedAt)} назад`
      : 'Данные из снимка воркера · время проверки неизвестно';

  return (
    <section className={styles.root} aria-label="Каталог моделей">
      <div className={styles.head}>
        <div className={styles.titleWrap}>
          <h1 className={styles.title}>Каталог моделей</h1>
          <div className={styles.sub}>{sourceLabel}</div>
        </div>
        <div className={styles.controls}>
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Поиск модели"
            placeholder="Название или id модели"
          />
          <Select
            value={providerFilter}
            onChange={(e) => handleProviderChange(e.target.value)}
            aria-label="Фильтр по провайдеру"
          >
            {[
              ...PROVIDERS,
              ...[...new Set((rows ?? []).map((r) => r.provider))]
                .filter((value) => !PROVIDERS.some((p) => p.value === value))
                .map((value) => ({ value, label: value })),
            ].map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>

          {providerFilter && (
            <Button
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                void navigate(`/dev/providers/${providerFilter}`);
              }}
            >
              Страница провайдера
            </Button>
          )}
        </div>
      </div>
      <p className={styles.sub}>
        За всё время сбора. Длительность включает инструменты и ожидания; объём ответа не является оценкой качества.
      </p>
      {!sorted.length && <EmptyState>У выбранного провайдера моделей нет. Выберите другой фильтр.</EmptyState>}
      <div className={styles.tableWrap}>
        <table className={styles.table} aria-label="Каталог моделей">
          <thead>
            <tr>
              <th>Сервис доступа</th>
              <th>Модель</th>
              <th className={styles.numeric}>Попыток</th>
              <th
                className={styles.numeric}
                onClick={() => handleSort('speedMsPerAttempt')}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
              >
                {SORT_LABELS.speedMsPerAttempt}
                {sortKey === 'speedMsPerAttempt' ? ` (${sortDir === 'asc' ? '↑' : '↓'})` : ''}
              </th>
              <th
                className={styles.numeric}
                onClick={() => handleSort('stability')}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
              >
                {SORT_LABELS.stability}
                {sortKey === 'stability' ? ` (${sortDir === 'asc' ? '↑' : '↓'})` : ''}
              </th>
              <th
                className={styles.numeric}
                onClick={() => handleSort('qualityTokensPerAttempt')}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
              >
                {SORT_LABELS.qualityTokensPerAttempt}
                {sortKey === 'qualityTokensPerAttempt' ? ` (${sortDir === 'asc' ? '↑' : '↓'})` : ''}
              </th>
              <th
                onClick={() => handleSort('tier')}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
              >
                {SORT_LABELS.tier}
                {sortKey === 'tier' ? ` (${sortDir === 'asc' ? '↑' : '↓'})` : ''}
              </th>
              <th className={styles.numeric}>Статус</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const tone = statusTone(r.status);
              const dotColor = tone === 'ok' ? 'var(--success)' : tone === 'bad' ? 'var(--danger)' : 'var(--text-3)';
              return (
                <tr
                  key={`${r.provider}/${r.subProvider ?? ''}/${r.id}`}
                  className={styles.linkRow}
                  title={`Открыть страницу модели ${r.name}`}
                >
                  <td className={styles.providerCell}>{r.provider}</td>
                  <td className={styles.modelCell} title={r.name}>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => navigate(modelLink(r.provider, r.subProvider, r.id))}
                    >
                      {r.name}
                      {r.subProvider ? ` · ${r.subProvider}` : ''}
                    </Button>
                    {r.owner !== r.provider && <div className={styles.sub}>Автор: {r.owner}</div>}
                  </td>
                  <td className={styles.numeric}>{r.hasStats ? r.attempts : '—'}</td>
                  <td className={styles.numeric}>{r.hasStats ? fmtMsPerAttempt(r.speedMsPerAttempt) : '—'}</td>
                  <td className={styles.numeric}>{r.hasStats ? fmtRate(r.stability) : '—'}</td>
                  <td className={styles.numeric}>{r.hasStats ? fmtTokens(r.qualityTokensPerAttempt) : '—'}</td>
                  <td className={styles.tierCell}>{fmtTier(r.tier)}</td>
                  <td className={styles.numeric}>
                    <span className={styles.statusDot} style={{ backgroundColor: dotColor }} />
                    {statusLabel(r.status, r.reason)}
                    {r.reason ? ` · ${r.reason}` : ''}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {unmatched.length > 0 && (
        <details className={styles.unmatched}>
          <summary>Другие записи статистики · {unmatched.length}</summary>
          <p className={styles.sub}>
            Эти записи не удалось однозначно связать с маршрутом модели из текущего каталога. Они показаны отдельно и не
            входят в сводные показатели.
          </p>
          <TableWrap>
            <table className={styles.table} aria-label="Несопоставленная статистика">
              <thead>
                <tr>
                  <th>Ключ записи</th>
                  <th>Попыток</th>
                  <th>Завершено</th>
                  <th>Сбоев</th>
                </tr>
              </thead>
              <tbody>
                {unmatched.map((entry, index) => (
                  <tr key={`${entry.model}/${index}`}>
                    <td>{entry.model}</td>
                    <td>{entry.attempts}</td>
                    <td>{entry.completed}</td>
                    <td>{entry.failed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </details>
      )}
      <div className={styles.controls}>
        <Tag>Учтено попыток: {sorted.reduce((s, r) => s + (r.hasStats ? r.attempts : 0), 0)}</Tag>
        <Tag>Успешно: {sorted.reduce((s, r) => s + (r.hasStats ? r.completed : 0), 0)}</Tag>
        <Tag>Ошибок: {sorted.reduce((s, r) => s + (r.hasStats ? r.failed : 0), 0)}</Tag>
        <span className={styles.sub}>{sourceLabel}</span>
      </div>
    </section>
  );
}

export type { ModelCatalogRow };
