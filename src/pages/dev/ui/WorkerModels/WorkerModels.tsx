import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Modal } from '@/shared/ui';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { WorkerModel, WorkerSnapshot } from '@/pages/dev/model/api';
import { formatWorkerError } from '@/shared/ui/WorkerError/workerError';
import { fmtSince } from '@/pages/dev/model/workerFormat';
import styles from './WorkerModels.module.css';

const TIERS: { value: WorkerModel['tier']; label: string }[] = [
  { value: 'S', label: 'S' },
  { value: 'A', label: 'A' },
  { value: 'B', label: 'B' },
  { value: 'C', label: 'C' },
];

interface WorkerModelsProps {
  /** Снимок воркера с полем models */
  snapshot?: WorkerSnapshot;
  /** Прямой список моделей (альтернатива снимку) */
  models?: WorkerModel[];
  /** Компактный вид: только список моделей и ссылка на каталог */
  compact?: boolean;
}

type Tone = 'ok' | 'bad' | 'unknown';

/** Русское склонение по числу: 1 модель / 2 модели / 5 моделей. */
function plural(n: number, [one, few, many]: [string, string, string]): string {
  const tail = Math.abs(n) % 100;
  const last = tail % 10;
  if (tail > 10 && tail < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

/**
 * Статус доступности модели: подпись, тон и причина. Статус приходит от воркера
 * (каталог провайдера + контрольный запрос); у снимка старого воркера его нет — тогда
 * смотрим короткий признак enabled.
 */
function statusInfo(model: WorkerModel): { label: string; tone: Tone; reason: string | null } {
  const reason = model.reason ?? null;
  switch (model.status) {
    case 'available':
      return { label: 'Доступна', tone: 'ok', reason };
    case 'unavailable':
      return { label: 'Недоступна', tone: 'bad', reason };
    case 'unverified':
      return { label: 'Не проверена', tone: 'unknown', reason };
    case 'disabled':
      return { label: 'Провайдер выключен', tone: 'unknown', reason };
    case 'unsupported':
      return { label: 'Нет в каталоге', tone: 'unknown', reason };
    default:
      return model.enabled
        ? { label: 'Доступна', tone: 'ok', reason }
        : { label: 'Отключена', tone: 'unknown', reason };
  }
}

/**
 * Владельцы каталога парами «владелец — сколько моделей». Воркер 0.12.1 и новее присылает
 * плоский объект, 0.12.0 — массив объектов: снимок того воркера ещё может лежать на сервере.
 */
function catalogOwners(owners: unknown): Array<[string, number]> {
  if (Array.isArray(owners)) {
    return owners
      .filter((o): o is { owner: string; count: number } => Boolean(o) && typeof o === 'object')
      .map((o) => [String(o.owner ?? ''), Number(o.count ?? 0)]);
  }
  if (owners && typeof owners === 'object') {
    return Object.entries(owners as Record<string, number>).map(([owner, count]) => [owner, Number(count)]);
  }
  return [];
}

/** Точка-индикатор статуса: цвет и форма отражают тон, подсказка — статус и причину. */
function StatusDot({ model }: { model: WorkerModel }) {
  const { label, tone, reason } = statusInfo(model);
  const color = tone === 'ok' ? 'var(--success)' : tone === 'bad' ? 'var(--destructive)' : 'var(--text-3)';
  // Подсказка не эхоит сырой текст: для технических причин берём короткое сообщение форматтера,
  // иначе — только метку статуса без развёрнутой причины.
  const formatted = reason ? formatWorkerError(reason) : null;
  const title = formatted ? `${label} — ${formatted.message}` : label;
  return (
    <span className={styles.modelIndicator} title={title}>
      <DotMatrix
        active
        pattern={tone === 'ok' ? 'pulse' : 'scan'}
        shape={tone === 'ok' ? 'circle' : 'square'}
        size={16}
        color={color}
      />
    </span>
  );
}

/** Виджет со списком моделей воркера: реальная доступность и каталоги провайдеров/агрегаторов. */
export function WorkerModels({ snapshot, models: modelsProp, compact }: WorkerModelsProps) {
  const navigate = useNavigate();
  const models = modelsProp ?? snapshot?.models ?? [];
  const catalog = snapshot?.availability?.catalog ?? [];
  const availability = snapshot?.availability ?? null;
  const [open, setOpen] = useState(false);

  if (compact) {
    return (
      <section className={styles.models} aria-label="Модели воркера">
        <div className={styles.head}>
          <h2>Модели воркера</h2>
          {availability?.checkedAt && (
            <p className={styles.sub}>Доступность проверена {fmtSince(availability.checkedAt)} назад</p>
          )}
        </div>
        <ul className={styles.modelsList}>
          {models.map((m) => (
            <li key={m.id} className={styles.modelItem}>
              <StatusDot model={m} />
              <span className={styles.modelName} title={m.name}>
                {m.name}
              </span>
            </li>
          ))}
          {!models.length && <li className={styles.empty}>Нет моделей в снимке воркера.</li>}
        </ul>
        {models.length > 0 && (
          <Button size="sm" variant="ghost" className={styles.catalogBtn} onClick={() => navigate('/dev/models')}>
            Все модели
          </Button>
        )}
      </section>
    );
  }

  return (
    <section className={styles.models} aria-label="Модели воркера">
      <div className={styles.head}>
        <h2>Модели воркера</h2>
        {availability?.checkedAt && (
          <p className={styles.sub}>Доступность проверена {fmtSince(availability.checkedAt)} назад</p>
        )}
      </div>
      <ul className={styles.modelsList}>
        {models.map((m) => (
          <li key={m.id} className={styles.modelItem}>
            <StatusDot model={m} />
            <span className={styles.modelName} title={m.name}>
              {m.name}
            </span>
          </li>
        ))}
        {!models.length && <li className={styles.empty}>Нет моделей в снимке воркера.</li>}
      </ul>
      {models.length > 0 && (
        <Button size="sm" variant="ghost" className={styles.detailBtn} onClick={() => setOpen(true)}>
          Подробно
        </Button>
      )}
      {open && models.length > 0 && (
        <Modal onClose={() => setOpen(false)} title="Модели воркера" label="Модели воркера">
          <div className={styles.panel}>
            {availability?.error && <p className={styles.note}>Ошибка проверки доступности: {availability.error}</p>}
            {TIERS.map((tier) => {
              const tierModels = models.filter((m) => m.tier === tier.value);
              if (!tierModels.length) return null;
              return (
                <div key={tier.value} className={styles.tier}>
                  <div className={styles.tierHead}>Тир {tier.label}</div>
                  <ul className={styles.tierList}>
                    {tierModels.map((m) => {
                      const { label, tone, reason } = statusInfo(m);
                      return (
                        <li key={m.id} className={styles.tierItem}>
                          <StatusDot model={m} />
                          <div className={styles.modelNameWrap}>
                            <span className={styles.modelName} title={m.name}>
                              {m.name}
                            </span>
                            <span className={styles.modelMeta}>
                              <span className={styles.status} data-tone={tone}>
                                {label}
                              </span>
                              {reason ? ` · ${reason}` : ''}
                              {m.checkedAt ? ` · проверено ${fmtSince(m.checkedAt)} назад` : ''}
                              {m.durationMs != null ? ` · ${m.durationMs} мс` : ''}
                            </span>
                            {m.offered && m.offered.length > 0 && (
                              <span className={styles.modelMeta}>предлагают: {m.offered.join(', ')}</span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
            {catalog.length > 0 && (
              <div className={styles.tier} aria-label="Каталоги провайдеров">
                <div className={styles.tierHead}>Каталоги провайдеров и агрегаторов</div>
                <ul className={styles.tierList}>
                  {catalog.map((c) => (
                    <li key={c.provider} className={styles.tierItem}>
                      <div className={styles.modelNameWrap}>
                        <span className={styles.modelName}>
                          {c.provider} — {c.count} {plural(c.count, ['модель', 'модели', 'моделей'])}
                        </span>
                        <span className={styles.modelMeta}>
                          {c.enabled ? 'слот включён' : 'слот выключен'}
                          {c.key ? '' : ' · нет ключа'}
                        </span>
                        <span className={styles.owners}>
                          {catalogOwners(c.owners)
                            .slice(0, 16)
                            .map(([owner, count]) => (
                              <span key={owner} className={styles.ownerChip}>
                                {owner || 'без владельца'} · {count}
                              </span>
                            ))}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}

export type { WorkerModel };
