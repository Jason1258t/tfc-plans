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

/** Виджет со списком моделей воркера: все модели из снимка, сгруппированные по тирам. */
export function WorkerModels({ snapshot, models: modelsProp }: WorkerModelsProps) {
  const models = modelsProp ?? snapshot?.models ?? [];
  const [open, setOpen] = useState(false);
  const groups = TIERS.map((tier) => ({
    ...tier,
    models: models.filter((m) => m.tier === tier.value),
  })).filter((group) => group.models.length > 0);

  return (
    <section className={styles.models} aria-label="Модели воркера">
      <div className={styles.head}>
        <h2>Модели</h2>
        <span className={styles.count}>{models.length}</span>
      </div>
      {!models.length ? (
        <p className={styles.empty}>В снимке нет моделей.</p>
      ) : (
        <div className={styles.groups}>
          {groups.map((group) => (
            <div key={group.value} className={styles.group}>
              <div className={styles.tierHead}>Тир {group.label}</div>
              <ul className={styles.modelsList}>
                {group.models.map((m) => (
                  <li key={m.id} className={styles.modelItem} data-enabled={m.enabled}>
                    <span
                      className={styles.modelIndicator}
                      data-enabled={m.enabled}
                      title={m.enabled ? 'Доступна' : 'Отключена'}
                    >
                      <DotMatrix active={m.enabled} pattern="pulse" size={16} />
                    </span>
                    <span className={styles.modelName} title={m.name}>
                      {m.name}
                    </span>
                    <span className={styles.modelId} title={m.id}>
                      {m.id}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {models.length > 0 && (
        <Button size="sm" variant="ghost" className={styles.detailBtn} onClick={() => setOpen(true)}>
          Подробно
        </Button>
      )}
      {open && models.length > 0 && (
        <Modal onClose={() => setOpen(false)} title="Модели воркера" label="Модели воркера">
          <div className={styles.panel}>
            {groups.map((group) => (
              <div key={group.value} className={styles.tier}>
                <div className={styles.tierHead}>
                  Тир {group.label}
                  <span className={styles.tierCount}>{group.models.length}</span>
                </div>
                <ul className={styles.tierList}>
                  {group.models.map((m) => (
                    <li key={m.id} className={styles.tierItem} data-enabled={m.enabled}>
                      <span
                        className={styles.modelIndicator}
                        data-enabled={m.enabled}
                        title={m.enabled ? 'Доступна' : 'Отключена'}
                      >
                        <DotMatrix active={m.enabled} pattern="pulse" size={16} />
                      </span>
                      <span className={styles.modelText}>
                        <span className={styles.modelName} title={m.name}>
                          {m.name}
                        </span>
                        <span className={styles.modelMeta}>
                          <span className={styles.modelId}>{m.id}</span>
                          <span className={styles.modelProvider}>{m.provider}</span>
                        </span>
                      </span>
                      <span className={styles.modelState}>{m.enabled ? 'доступна' : 'отключена'}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </section>
  );
}

export type { WorkerModel };
