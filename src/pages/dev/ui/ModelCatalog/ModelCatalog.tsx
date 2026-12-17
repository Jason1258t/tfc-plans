import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, Select, Tag } from '@/shared/ui';
import { type ModelCatalogRow, modelCatalog, type WorkerModelStatus } from '../../model/api';
import { modelLink } from '@/pages/dev/model/models';
import { fmtSince } from '../../model/workerFormat';
import styles from './ModelCatalog.module.css';

const PROVIDERS: { value: string; label: string }[] = [
  { value: '', label: 'Все провайдеры' },
  { value: 'nvidia', label: 'NVIDIA' },
  { value: 'freellmapi', label: 'FreeLLMAPI (шлюз)' },
];

const SORT_LABELS: Record<string, string> = {
  speedMsPerAttempt: 'Скорость',
  stability: 'Стабильность',
  qualityTokensPerAttempt: 'Качество',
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
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<ModelCatalogRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [providerFilter, setProviderFilter] = useState(params.get('provider') ?? '');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await modelCatalog();
      setRows(data);
    } catch (e) {
      setError((e as Error).message);
      setRows([]);
    }
  }, []);

  // Загрузка при монтировании; повторная — по кнопке «Обновить»
  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const list = rows ?? [];
    if (!providerFilter) return list;
    return list.filter((r) => r.provider === providerFilter);
  }, [rows, providerFilter]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = (a as unknown as Record<string, unknown>)[sortKey];
      const bv = (b as unknown as Record<string, unknown>)[sortKey];
      if (av == null && bv == null) return 0;
      if (av == null) return dir;
      if (bv == null) return -dir;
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

  if (!rows && !error) {
    return (
      <section className={styles.root} aria-label="Каталог моделей">
        <div className={styles.head}>
          <div className={styles.titleWrap}>
            <div className={styles.title}>Каталог моделей</div>
            <div className={styles.sub}>
              Провайдер · подпровайдер · модель · скорость · стабильность · качество · тир
            </div>
          </div>
          <p className={styles.sub}>Загружаю модели…</p>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className={styles.root} aria-label="Каталог моделей">
        <div className={styles.head}>
          <div className={styles.titleWrap}>
            <div className={styles.title}>Каталог моделей</div>
          </div>
        </div>
        <div className={styles.empty}>Не удалось загрузить каталог моделей: {error}</div>
      </section>
    );
  }

  if (sorted.length === 0) {
    return (
      <section className={styles.root} aria-label="Каталог моделей">
        <div className={styles.head}>
          <div className={styles.titleWrap}>
            <div className={styles.title}>Каталог моделей</div>
          </div>
        </div>
        <EmptyState>Моделей не найдено.</EmptyState>
      </section>
    );
  }

  const checkedAt = rows?.[0]?.source.checkedAt;
  const sourceLabel =
    checkedAt != null
      ? `Данные из снимка воркера · проверено ${fmtSince(checkedAt)} назад`
      : 'Данные из снимка воркера · время проверки неизвестно';

  return (
    <section className={styles.root} aria-label="Каталог моделей">
      <div className={styles.head}>
        <div className={styles.titleWrap}>
          <div className={styles.title}>Каталог моделей</div>
          <div className={styles.sub}>{sourceLabel}</div>
        </div>
        <div className={styles.controls}>
          <Select
            value={providerFilter}
            onChange={(e) => handleProviderChange(e.target.value)}
            aria-label="Фильтр по провайдеру"
          >
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="ghost" onClick={() => void load()}>
            <ArrowRight size={14} /> Обновить
          </Button>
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
      <div className={styles.tableWrap}>
        <table className={styles.table} aria-label="Каталог моделей">
          <thead>
            <tr>
              <th>Провайдер</th>
              <th>Подпровайдер</th>
              <th>Модель</th>
              <th className={styles.numeric} onClick={() => handleSort('speedMsPerAttempt')} role="button" tabIndex={0}>
                {SORT_LABELS.speedMsPerAttempt}
                {sortKey === 'speedMsPerAttempt' ? ` (${sortDir === 'asc' ? '↑' : '↓'})` : ''}
              </th>
              <th className={styles.numeric} onClick={() => handleSort('stability')} role="button" tabIndex={0}>
                {SORT_LABELS.stability}
                {sortKey === 'stability' ? ` (${sortDir === 'asc' ? '↑' : '↓'})` : ''}
              </th>
              <th
                className={styles.numeric}
                onClick={() => handleSort('qualityTokensPerAttempt')}
                role="button"
                tabIndex={0}
              >
                {SORT_LABELS.qualityTokensPerAttempt}
                {sortKey === 'qualityTokensPerAttempt' ? ` (${sortDir === 'asc' ? '↑' : '↓'})` : ''}
              </th>
              <th onClick={() => handleSort('tier')} role="button" tabIndex={0}>
                {SORT_LABELS.tier}
                {sortKey === 'tier' ? ` (${sortDir === 'asc' ? '↑' : '↓'})` : ''}
              </th>
              <th className={styles.numeric}>Статус</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const tone = statusTone(r.status);
              const dotColor =
                tone === 'ok' ? 'var(--success)' : tone === 'bad' ? 'var(--destructive)' : 'var(--text-3)';
              return (
                <tr
                  key={r.id}
                  className={styles.linkRow}
                  onClick={() => navigate(modelLink(r.provider, r.subProvider, r.id))}
                  title={`Открыть страницу модели ${r.name}`}
                >
                  <td className={styles.providerCell}>{r.provider}</td>
                  <td className={styles.subProviderCell}>{r.subProvider ?? '—'}</td>
                  <td className={styles.modelCell} title={r.name}>
                    {r.name}
                  </td>
                  <td className={styles.numeric}>{fmtMsPerAttempt(r.speedMsPerAttempt)}</td>
                  <td className={styles.numeric}>{fmtRate(r.stability)}</td>
                  <td className={styles.numeric}>{fmtTokens(r.qualityTokensPerAttempt)}</td>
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
      <div className={styles.controls}>
        <Tag>Попыток: {sorted.reduce((s, r) => s + r.attempts, 0)}</Tag>
        <Tag>Успешно: {sorted.reduce((s, r) => s + r.completed, 0)}</Tag>
        <Tag>Ошибок: {sorted.reduce((s, r) => s + r.failed, 0)}</Tag>
        <span className={styles.sub}>{sourceLabel}</span>
      </div>
    </section>
  );
}

export type { ModelCatalogRow };
