import { useMemo } from 'react';
import { Tag } from '@/shared/ui';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import { Table, TableWrap } from '@/shared/ui/Table';
import type { WorkerFreellmapi, WorkerFreellmapiQuota, WorkerSnapshot } from '@/pages/dev/model/api';
import { fmtDuration, fmtSince, fmtTokens } from '@/pages/dev/model/workerFormat';
import styles from './WorkerFreellmapi.module.css';

const TIER_LABEL: Record<string, string> = {
  A: 'Тир A (базовый)',
  B: 'Тир B (повышенный)',
  C: 'Тир C (экономный)',
};

const PREFIX = 'freellmapi:';

/** Использование одной модели FreeLLMAPI, собранное обёрткой воркера по завершённым попыткам. */
interface ModelUsage {
  id: string;
  attempts: number;
  completed: number;
  failed: number;
  tokens: { input?: number; output?: number; reasoning?: number } | null;
  delays: number;
  durationMs: number;
  lastAt: number | null;
}

/** Статус доступности слота FreeLLMAPI в целом. */
function slotStatus(fl: WorkerFreellmapi): { label: string; state: 'ok' | 'bad' | 'unknown' } {
  if (!fl.enabled) return { label: 'Слот выключен', state: 'unknown' };
  if (fl.failed) return { label: 'Недоступен', state: 'bad' };
  if (fl.ready) return { label: 'Готов', state: 'ok' };
  return { label: 'Проверяется', state: 'unknown' };
}

/** Квота слота: в снимке новой версии — объект `quota`, в старой — плоские поля того же смысла. */
function quotaOf(fl: WorkerFreellmapi): WorkerFreellmapiQuota {
  if (fl.quota) return fl.quota;
  return {
    limit: fl.limit ?? null,
    reservedTokens: fl.reservedTokens ?? 0,
    remaining: fl.remaining ?? null,
    unknownRemaining: fl.unknownRemaining ?? fl.limit == null,
  };
}

/** Причина, по которой модель недоступна (или null, если доступна). */
function unavailableReason(fl: WorkerFreellmapi | null): string | null {
  if (!fl) return null;
  if (!fl.enabled) return 'Слот FreeLLMAPI выключен в конфигурации воркера';
  if (fl.failed) return fl.error || 'Сбой проверки слота FreeLLMAPI';
  const quota = quotaOf(fl);
  if (quota.limit != null && quota.remaining === 0 && !quota.unknownRemaining) return 'Лимит квоты исчерпан';
  return null;
}

/** Причина недоступности конкретной модели из каталога. */
function modelUnavailableReason(fl: WorkerFreellmapi | null, id: string): string | null {
  const reason = unavailableReason(fl);
  if (reason) return reason;
  if (fl?.ready && fl.model === id) return null;
  if (fl?.ready) return 'Не проверена контрольным запросом';
  return 'Слот ещё не готов';
}

export function WorkerFreellmapi({
  snapshot,
  loaded,
}: {
  /** Живой снимок воркера; null — воркер ещё не публиковал состояние */
  snapshot?: WorkerSnapshot | null;
  /** Снимок уже загружен */
  loaded: boolean;
}) {
  const fl = snapshot?.freellmapi ?? null;
  const stats = snapshot?.stats ?? null;
  const candidates = fl?.candidates ?? [];
  const reason = unavailableReason(fl);
  const status = fl ? slotStatus(fl) : { label: 'Нет данных', state: 'unknown' };

  // Использование по моделям FreeLLMAPI: ключ в stats — «freellmapi:<id>».
  const usageById = useMemo(() => {
    const map = new Map<string, ModelUsage>();
    if (stats) {
      for (const row of stats) {
        if (typeof row.model === 'string' && row.model.startsWith(PREFIX)) {
          const id = row.model.slice(PREFIX.length);
          map.set(id, {
            id,
            attempts: row.attempts,
            completed: row.completed,
            failed: row.failed,
            tokens: row.tokens ?? null,
            delays: row.delays,
            durationMs: row.durationMs,
            lastAt: row.lastAt,
          });
        }
      }
    }
    return map;
  }, [stats]);

  if (!loaded) {
    return (
      <section className={styles.root} aria-label="Информационная панель FreeLLMAPI">
        <p className={styles.hint}>
          <DotMatrix active pattern="pulse" size={16} /> Загружаю информацию о FreeLLMAPI…
        </p>
      </section>
    );
  }

  if (!snapshot) {
    return (
      <section className={styles.root} aria-label="Информационная панель FreeLLMAPI">
        <p className={styles.empty}>Нет снимка состояния воркера.</p>
      </section>
    );
  }

  if (!fl) {
    return (
      <section className={styles.root} aria-label="Информационная панель FreeLLMAPI">
        <p className={styles.empty}>Информация о слоте FreeLLMAPI отсутствует в снимке воркера.</p>
      </section>
    );
  }

  const tierText = fl.tier ? `${TIER_LABEL[fl.tier] ?? fl.tier}` : 'не задан';
  const quota = quotaOf(fl);
  const quotaText =
    quota.limit == null
      ? 'лимит не задан (остаток неизвестен)'
      : `${quota.remaining === null ? '?' : quota.remaining} из ${quota.limit} токенов` +
        (quota.reservedTokens ? ` · зарезервировано ${quota.reservedTokens}` : '');

  return (
    <section className={styles.root} aria-label="Информационная панель FreeLLMAPI">
      <div className={styles.slot}>
        <h2>FreeLLMAPI — второй слот воркера</h2>
        <dl className={styles.slotRows}>
          <div className={styles.row}>
            <dt>Состояние</dt>
            <dd>
              <DotMatrix active={status.state === 'ok'} pattern="pulse" size={16} />{' '}
              <span className={cx(styles.badge, status.state)}>{status.label}</span>
            </dd>
          </div>
          <div className={styles.row}>
            <dt>Модель</dt>
            <dd className={styles.mono}>{fl.model ?? 'не выбрана'}</dd>
          </div>
          <div className={styles.row}>
            <dt>Тир слота</dt>
            <dd>{tierText}</dd>
          </div>
          <div className={styles.row}>
            <dt>Квота</dt>
            <dd className={styles.mono}>{quotaText}</dd>
          </div>
          <div className={styles.row}>
            <dt>В каталоге</dt>
            <dd>{fl.catalogCount != null ? `${fl.catalogCount} моделей` : 'каталог не проверен'}</dd>
          </div>
          {fl.checkedAt && (
            <div className={styles.row}>
              <dt>Проверено</dt>
              <dd>{fmtSince(fl.checkedAt)} назад</dd>
            </div>
          )}
          {fl.cooldownUntil && (
            <div className={styles.row}>
              <dt>Пауза</dt>
              <dd>повтор контрольного запроса после сбоя</dd>
            </div>
          )}
        </dl>
        {reason && (
          <p className={styles.note}>
            <span aria-hidden="true">⚠</span> {reason}
          </p>
        )}
      </div>

      <section className={styles.models} aria-label="Модели FreeLLMAPI">
        <h3>Модели из каталога</h3>
        <p className={styles.hint}>
          Доступность определяется состоянием слота FreeLLMAPI в целом; использование — по завершённым попыткам воркера
          с этой моделью.
        </p>
        {candidates.length === 0 ? (
          <p className={styles.empty}>В каталоге FreeLLMAPI нет моделей.</p>
        ) : (
          <TableWrap className={styles.wrap}>
            <Table className={styles.table} aria-label="Модели FreeLLMAPI">
              <thead>
                <tr>
                  <th>Модель</th>
                  <th className={styles.num}>Доступность</th>
                  <th className={styles.num}>Попыток</th>
                  <th className={styles.num}>Успешно</th>
                  <th className={styles.num}>Ошибок</th>
                  <th className={styles.tokens}>Токены</th>
                  <th className={styles.time}>Время</th>
                  <th className={styles.num}>Последняя</th>
                  <th className={styles.reason}>Причина недоступности</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((id) => {
                  const usage = usageById.get(id) ?? null;
                  const modelReason = modelUnavailableReason(fl, id);
                  const okRate = usage
                    ? usage.attempts
                      ? Math.round((usage.completed / usage.attempts) * 100)
                      : 0
                    : 0;
                  return (
                    <tr key={id} className={styles.row} data-unavailable={Boolean(modelReason)}>
                      <td className={styles.model} title={id}>
                        <span className={styles.mono}>{id}</span> {fl.model === id && <Tag>активна</Tag>}
                      </td>
                      <td className={styles.num}>
                        <span className={cx(styles.badge, modelReason ? styles.bad : styles.ok)}>
                          {modelReason ? 'недоступна' : 'в каталоге'}
                        </span>
                      </td>
                      <td className={styles.num}>{usage?.attempts ?? '—'}</td>
                      <td className={styles.num}>
                        <span className={cx(styles.badge, okRate === 100 && usage?.attempts ? styles.ok : styles.bad)}>
                          {usage?.completed ?? '—'}
                        </span>
                      </td>
                      <td className={styles.num}>{usage?.failed ?? '—'}</td>
                      <td className={styles.tokens}>{usage ? fmtTokens(usage.tokens) : '—'}</td>
                      <td className={styles.time}>{usage ? fmtDuration(usage.durationMs) : '—'}</td>
                      <td
                        className={styles.num}
                        title={usage?.lastAt ? new Date(usage.lastAt).toLocaleString('ru-RU') : ''}
                      >
                        {usage?.lastAt ? fmtSince(usage.lastAt) + ' назад' : '—'}
                      </td>
                      <td className={styles.reason}>{modelReason ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </section>

      <section className={styles.providers} aria-label="Провайдеры и лимиты">
        <h3>Топовые модели: провайдеры и заявленные лимиты</h3>
        <p className={styles.hint}>
          FreeLLMAPI агрегирует модели нескольких провайдеров. Ниже — ориентировочные данные о доступных провайдерах и
          их заявленных лимитах для топовых моделей; сверяйте с каталогом провайдера (GET /v1/models), так как лимиты
          могут меняться.
        </p>
        <TableWrap className={styles.wrap}>
          <Table className={styles.table} aria-label="Провайдеры и лимиты топовых моделей">
            <thead>
              <tr>
                <th>Модель</th>
                <th>Провайдер</th>
                <th className={styles.num}>Заявленный лимит</th>
                <th className={styles.num}>Тип лимита</th>
              </tr>
            </thead>
            <tbody>
              {TOP_MODELS.map((m) => (
                <tr key={`${m.model}|${m.provider}`}>
                  <td className={styles.model} title={m.model}>
                    {m.model}
                  </td>
                  <td>{m.provider}</td>
                  <td className={styles.num}>{m.limit}</td>
                  <td className={styles.num}>{m.limitType}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      </section>
    </section>
  );
}

/** Ориентировочные данные о провайдерах и лимитах для топовых моделей FreeLLMAPI.
 * Подготовлено из открытых источников о каталоге FreeLLMAPI — не источник истины для живой приёмки. */
const TOP_MODELS: Array<{
  model: string;
  provider: string;
  limit: string;
  limitType: string;
}> = [
  {
    model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    provider: 'NVIDIA',
    limit: '1 млн',
    limitType: 'токенов/месяц (бесплатный уровень)',
  },
  {
    model: 'minimaxai/minimax-m3.1-flash',
    provider: 'MiniMax',
    limit: '100 тыс.',
    limitType: 'токенов/день (пробный)',
  },
  {
    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    provider: 'NVIDIA',
    limit: '1 млн',
    limitType: 'токенов/месяц (бесплатный уровень)',
  },
  {
    model: 'nvidia/nemotron-3.5-bolt-e4b',
    provider: 'NVIDIA',
    limit: '1 млн',
    limitType: 'токенов/месяц (бесплатный уровень)',
  },
];

function cx(...classes: Array<string | boolean | undefined | null>): string {
  return classes.filter(Boolean).join(' ');
}
