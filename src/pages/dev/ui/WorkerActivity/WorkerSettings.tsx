import { Cpu, Layers, MemoryStick } from 'lucide-react';
import type { WorkerSnapshot } from '../../model/api';
import { fmtGiB } from '../../model/workerFormat';
import styles from './WorkerSettings.module.css';

interface Props {
  snapshot: WorkerSnapshot;
  onClose: () => void;
}

const TIERS = ['S', 'A', 'B', 'C'] as const;

/** Текст и тон статуса готовности ключа модели */
function modelReadyState(ready: boolean | undefined): { text: string; state: 'ok' | 'bad' | 'unknown' } {
  if (ready === true) return { text: 'ключ доступен', state: 'ok' };
  if (ready === false) return { text: 'ключ недоступен', state: 'bad' };
  return { text: 'не проверена', state: 'unknown' };
}

/** Содержимое оверлея «Настройки воркера»: модель, провайдер, лимиты памяти, скиллы. */
export function WorkerSettings({ snapshot }: Props) {
  const resources = snapshot.resources;
  const ready = modelReadyState(snapshot.modelReady);
  const models = snapshot.models ?? [];
  const modelsByTier = TIERS.map((tier) => ({
    tier,
    items: models.filter((m) => m.tier === tier),
  })).filter((group) => group.items.length > 0);

  return (
    <div className={styles.settings}>
      <section className={styles.section} aria-labelledby="worker-settings-model">
        <h3 id="worker-settings-model" className={styles.sectionTitle}>
          <Cpu size={14} aria-hidden /> Модель
        </h3>
        <dl className={styles.rows}>
          <div className={styles.row}>
            <dt>Модель по умолчанию</dt>
            <dd>
              <span className={styles.mono}>{snapshot.model ?? 'не выбрана'}</span>{' '}
              <span className={styles.status} data-state={ready.state}>
                {ready.text}
              </span>
            </dd>
          </div>
          <div className={styles.row}>
            <dt>Провайдер</dt>
            <dd>Nvidia</dd>
          </div>
          <div className={styles.row}>
            <dt>Активная версия</dt>
            <dd className={styles.mono}>{snapshot.version ?? 'неизвестна'}</dd>
          </div>
        </dl>
      </section>

      <section className={styles.section} aria-labelledby="worker-settings-memory">
        <h3 id="worker-settings-memory" className={styles.sectionTitle}>
          <MemoryStick size={14} aria-hidden /> Лимиты памяти
        </h3>
        {resources ? (
          <dl className={styles.rows}>
            <div className={styles.row}>
              <dt>Бюджет воркера</dt>
              <dd>{fmtGiB(resources.memoryHighMiB) ?? 'не задан'}</dd>
            </div>
            <div className={styles.row}>
              <dt>Занято воркером</dt>
              <dd>{fmtGiB(resources.memoryUsedMiB) ?? '—'}</dd>
            </div>
            <div className={styles.row}>
              <dt>Свободно в системе</dt>
              <dd>{fmtGiB(resources.availableMiB) ?? '—'}</dd>
            </div>
          </dl>
        ) : (
          <p className={styles.note}>Снимок ресурсов недоступен.</p>
        )}
      </section>

      <section className={styles.section} aria-labelledby="worker-settings-skills">
        <h3 id="worker-settings-skills" className={styles.sectionTitle}>
          <Layers size={14} aria-hidden /> Скиллы
        </h3>
        <p className={styles.note}>
          Список скилов управляется профилями OpenCode (ocw-advisor / ocw-tier-*), смотрите в конфигурации агента
        </p>
        {modelsByTier.length > 0 && (
          <div className={styles.tiers}>
            {modelsByTier.map((group) => (
              <div key={group.tier} className={styles.tierGroup}>
                <div className={styles.tierLabel}>Тир {group.tier}</div>
                <ul className={styles.models}>
                  {group.items.map((m) => (
                    <li key={m.id} className={styles.model} data-enabled={m.enabled}>
                      <span className={styles.modelName}>{m.name}</span>
                      <span className={styles.mono}>{m.id}</span>
                      {!m.enabled && <span className={styles.disabledBadge}>отключена</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
