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

/** Виджет со списком моделей воркера со сгруппированным по тирам оверлеем. */
export function WorkerModels({ snapshot, models: modelsProp }: WorkerModelsProps) {
  const models = modelsProp ?? snapshot?.models ?? [];
  const [open, setOpen] = useState(false);

  return (
    <section className={styles.models} aria-label="Модели воркера">
      <div className={styles.head}>
        <h2>Модели воркера</h2>
      </div>
      <ul className={styles.modelsList}>
        {models.map((m) => (
          <li key={m.id} className={styles.modelItem}>
            <span className={styles.modelIndicator} title={m.enabled ? 'Доступна' : 'Отключена'}>
              <DotMatrix
                active
                pattern={m.enabled ? 'pulse' : 'scan'}
                shape={m.enabled ? 'circle' : 'square'}
                size={16}
                color={m.enabled ? 'var(--success)' : 'var(--text-3)'}
              />
            </span>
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
                          <DotMatrix
                            active
                            pattern={m.enabled ? 'pulse' : 'scan'}
                            shape={m.enabled ? 'circle' : 'square'}
                            size={16}
                            color={m.enabled ? 'var(--success)' : 'var(--text-3)'}
                          />
                        </span>
                        <div className={styles.modelNameWrap}>
                          <span className={styles.modelName} title={m.name}>
                            {m.name}
                          </span>
                          <span className={styles.modelMeta}>
                            {m.id} · {m.provider}
                          </span>
                        </div>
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
