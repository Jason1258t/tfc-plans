import { useMemo } from 'react';
import { Tag } from '@/shared/ui';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import { Table, TableWrap } from '@/shared/ui/Table';
import type { FreellmapiGateway, WorkerFreellmapi, WorkerFreellmapiQuota, WorkerSnapshot } from '@/pages/dev/model/api';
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

/** Использование одного шлюза FreeLLMAPI (агрегировано по его моделям). */
interface GatewayUsage {
  gatewayId: string;
  attempts: number;
  completed: number;
  failed: number;
  durationMs: number;
  tokensOut: number | null;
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

/** Причина, по которой слот FreeLLMAPI недоступен (или null, если доступен). */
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

/** Причина недоступности шлюза (или null, если доступен). */
function gatewayUnavailableReason(g: FreellmapiGateway): string | null {
  if (!g.available) return g.reason || 'Шлюз недоступен';
  return null;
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
  const gateways = fl?.gateways ?? [];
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

  // Использование по шлюзам: агрегируем статистику моделей, ключ которых начинается с «freellmapi:<шлюз>::».
  const usageByGateway = useMemo(() => {
    const map = new Map<string, GatewayUsage>();
    if (!stats) return map;
    for (const row of stats) {
      if (typeof row.model !== 'string' || !row.model.startsWith(PREFIX)) continue;
      const rest = row.model.slice(PREFIX.length);
      const doubleColon = rest.indexOf('::');
      if (doubleColon === -1) continue;
      const gatewayId = rest.slice(0, doubleColon);
      const cur = map.get(gatewayId) ?? {
        gatewayId,
        attempts: 0,
        completed: 0,
        failed: 0,
        durationMs: 0,
        tokensOut: null,
      };
      cur.attempts += row.attempts;
      cur.completed += row.completed;
      cur.failed += row.failed;
      cur.durationMs += row.durationMs;
      if (row.tokens?.output != null) cur.tokensOut = (cur.tokensOut ?? 0) + row.tokens.output;
      map.set(gatewayId, cur);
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
          <div className={styles.row}>
            <dt>Шлюзов</dt>
            <dd>{gateways.length}</dd>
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

      {/* Шлюзы FreeLLMAPI (подпровайдеры) — модели, доступность, причина, квота, скорость */}
      <section className={styles.gateways} aria-label="Шлюзы FreeLLMAPI">
        <h3>Шлюзы</h3>
        <p className={styles.hint}>
          Шлюз — провайдер, за которым стоит FreeLLMAPI. У каждого шлюза свои модели, доступность, причина
          недоступности, квота и скорость генерации по завершённым попыткам воркера.
        </p>
        {gateways.length === 0 ? (
          <p className={styles.empty}>В снимке воркера нет шлюзов FreeLLMAPI.</p>
        ) : (
          <>
            <TableWrap className={styles.wrap}>
              <Table className={styles.table} aria-label="Шлюзы FreeLLMAPI">
                <thead>
                  <tr>
                    <th>Шлюз</th>
                    <th className={styles.num}>Доступность</th>
                    <th className={styles.num}>Моделей</th>
                    <th className={styles.num}>Попыток</th>
                    <th className={styles.num}>Успешно</th>
                    <th className={styles.num}>Ошибок</th>
                    <th className={styles.tokens}>Токены на попытку</th>
                    <th className={styles.time}>Время</th>
                    <th className={styles.reason}>Причина недоступности</th>
                  </tr>
                </thead>
                <tbody>
                  {gateways.map((g) => {
                    const usage = usageByGateway.get(g.id) ?? null;
                    const gwReason = gatewayUnavailableReason(g);
                    const okRate = usage
                      ? usage.attempts
                        ? Math.round((usage.completed / usage.attempts) * 100)
                        : 0
                      : 0;
                    return (
                      <tr key={g.id} className={styles.row} data-unavailable={Boolean(gwReason)}>
                        <td className={styles.model} title={g.name}>
                          <span className={styles.mono}>{g.name}</span>{' '}
                          <span className={cx(styles.badge, gwReason ? styles.bad : styles.ok)}>
                            {gwReason ? 'недоступен' : 'доступен'}
                          </span>
                        </td>
                        <td className={styles.num}>{g.models.length}</td>
                        <td className={styles.num}>{usage?.attempts ?? '—'}</td>
                        <td className={styles.num}>
                          <span
                            className={cx(styles.badge, okRate === 100 && usage?.attempts ? styles.ok : styles.bad)}
                          >
                            {usage?.completed ?? '—'}
                          </span>
                        </td>
                        <td className={styles.num}>{usage?.failed ?? '—'}</td>
                        <td className={styles.tokens}>
                          {usage?.tokensOut != null && usage?.attempts
                            ? Math.round(usage.tokensOut / usage.attempts)
                            : '—'}
                        </td>
                        <td className={styles.time}>{usage ? fmtDuration(usage.durationMs) : '—'}</td>
                        <td className={styles.reason}>{gwReason ?? '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableWrap>
            <section className={styles.gatewayModels} aria-label="Модели шлюзов FreeLLMAPI">
              <h4>Модели по шлюзам</h4>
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
    </section>
  );
}

function cx(...classes: Array<string | boolean | undefined | null>): string {
  return classes.filter(Boolean).join(' ');
}
