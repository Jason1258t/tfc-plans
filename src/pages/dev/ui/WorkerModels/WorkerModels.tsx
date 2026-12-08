import { useState } from 'react';
import { Button, Modal } from '@/shared/ui';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import type { WorkerModel, WorkerSnapshot } from '@/pages/dev/model/api';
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
}

/** Виджет со списком моделей воркера (только Nvidia) с оверлеем по тирам. */
export function WorkerModels({ snapshot, models: modelsProp }: WorkerModelsProps) {
  const models = (modelsProp ?? snapshot?.models ?? []).filter((m) => m.provider === 'nvidia');
  const [open, setOpen] = useState(false);

  return (
    <section className={styles.models} aria-label="Модели воркера">
      <ul className={styles.modelsList}>
        {models.map((m) => (
          <li key={m.id} className={styles.modelItem}>
            <span className={styles.modelIndicator} title={m.enabled ? 'Доступна' : 'Отключена'}>
              <DotMatrix active={m.enabled} pattern="pulse" size={16} />
            </span>
            <span className={styles.modelName} title={m.name}>
              {m.name}
            </span>
          </li>
        ))}
        {!models.length && <li className={styles.empty}>Нет моделей Nvidia в снимке.</li>}
      </ul>
      {models.length > 0 && (
        <Button size="sm" variant="ghost" className={styles.detailBtn} onClick={() => setOpen(true)}>
          Подробно
        </Button>
      )}
      {open && models.length > 0 && (
        <Modal onClose={() => setOpen(false)} title="Модели воркера" label="Модели воркера">
          <div className={styles.panel}>
            {TIERS.map((tier) => {
              const tierModels = models.filter((m) => m.tier === tier.value);
              if (!tierModels.length) return null;
              return (
                <div key={tier.value} className={styles.tier}>
                  <div className={styles.tierHead}>{tier.label}</div>
                  <ul className={styles.tierList}>
                    {tierModels.map((m) => (
                      <li key={m.id} className={styles.tierItem}>
                        <span className={styles.modelIndicator} title={m.enabled ? 'Доступна' : 'Отключена'}>
                          <DotMatrix active={m.enabled} pattern="pulse" size={16} />
                        </span>
                        <span className={styles.modelName} title={m.name}>
                          {m.name}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </Modal>
      )}
    </section>
  );
}

export type { WorkerModel };
