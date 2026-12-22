import { OCW } from '../../model/ocw';
import { useState } from 'react';
import { Cpu, Layers, MemoryStick, RefreshCw } from 'lucide-react';
import { Button, ErrorBox, Input } from '@/shared/ui';
import { devApi, type WorkerOpencodeUpdateResult, type WorkerSnapshot } from '../../model/api';
import { fmtGiB } from '../../model/workerFormat';
import styles from './WorkerSettings.module.css';

interface Props {
  snapshot: WorkerSnapshot;
}

const TIERS = ['S', 'A', 'B', 'C'] as const;

/** Текст и тон статуса готовности ключа модели */
function modelReadyState(ready: boolean | undefined): { text: string; state: 'ok' | 'bad' | 'unknown' } {
  if (ready === true) return { text: 'ключ доступен', state: 'ok' };
  if (ready === false) return { text: 'ключ недоступен', state: 'bad' };
  return { text: 'не проверена', state: 'unknown' };
}

/** Текст и тон статуса обновления Open Code CLI по статусу воркера */
function updateState(status: string | undefined): { text: string; state: 'ok' | 'bad' | 'unknown' } {
  if (status === 'current') return { text: 'актуальная версия', state: 'ok' };
  if (status === 'applied') return { text: 'обновлено', state: 'ok' };
  if (status === 'queued-owner') return { text: 'в очереди — ждёт владельца', state: 'unknown' };
  if (status === 'error') return { text: 'ошибка обновления', state: 'bad' };
  return { text: 'неизвестно', state: 'unknown' };
}

/** Содержимое окна настроек: модель, провайдер, лимиты памяти, скиллы, обновление Open Code CLI. */
export function WorkerSettings({ snapshot }: Props) {
  const resources = snapshot.resources;
  const ready = modelReadyState(snapshot.modelReady);
  const models = snapshot.models ?? [];
  const modelsByTier = TIERS.map((tier) => ({
    tier,
    items: models.filter((m) => m.tier === tier),
  })).filter((group) => group.items.length > 0);
  const opencode = snapshot.opencode ?? null;
  const enabled = opencode?.enabled === true;
  const update = updateState(opencode?.status);
  const targetVersion = opencode?.targetVersion ?? '';
  const [version, setVersion] = useState(targetVersion);
  const [lastTarget, setLastTarget] = useState(targetVersion);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<WorkerOpencodeUpdateResult | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  // Синхронизация поля «Целевая версия» с opencode — нормализация значения один раз
  // и сравнение нормализованных величин. Это React-паттерн «Adjusting state when a prop changes»
  // (react.dev/reference/react/useState#storing-information-from-previous-renders).
  // Render-phase setState допустим: цикл сходится, так как после setLastTarget условие становится ложным.
  if (targetVersion !== lastTarget) {
    setLastTarget(targetVersion);
    setVersion(targetVersion);
  }

  /** Ручная постановка задания обновления: работает и при выключенном автообновлении (force) */
  const onUpdate = async () => {
    setBusy(true);
    setUpdateError(null);
    setResult(null);
    try {
      const target = version.trim();
      const res = await devApi.workerOpencodeUpdate({ version: target ? target : null, force: true });
      setResult(res);
    } catch (e) {
      setUpdateError(e instanceof Error ? e.message : 'Не удалось поставить задание обновления Open Code CLI');
    } finally {
      setBusy(false);
    }
  };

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
          {snapshot.update && (
            <div className={styles.row}>
              <dt></dt>
              <dd className={styles.mono}>
                {snapshot.update.available
                  ? snapshot.update.message
                    ? `Доступно обновление: ${snapshot.update.message}`
                    : `Доступно обновление до ${snapshot.update.latest}`
                  : snapshot.update.enabled
                    ? 'Версия актуальна'
                    : null}
              </dd>
            </div>
          )}
        </dl>
      </section>

      <section className={styles.section} aria-labelledby="worker-settings-opencode">
        <h3 id="worker-settings-opencode" className={styles.sectionTitle}>
          <RefreshCw size={14} aria-hidden /> Автообновление Open Code CLI
        </h3>
        <dl className={styles.rows}>
          <div className={styles.row}>
            <dt>Автообновление</dt>
            <dd>
              <label className="toggle" title="Переключается в конфигурации воркера (openCodeAutoUpdate.enabled)">
                <input type="checkbox" checked={enabled} disabled readOnly aria-label="Автообновление Open Code CLI" />
                {enabled ? 'включено' : 'выключено'}
              </label>
            </dd>
          </div>
          <div className={styles.row}>
            <dt>Целевая версия</dt>
            <dd>
              <Input
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="latest"
                aria-label="Целевая версия Open Code CLI"
              />
            </dd>
          </div>
          <div className={styles.row}>
            <dt>Установлено</dt>
            <dd>
              <span className={styles.mono}>{opencode?.installedVersion ?? 'неизвестно'}</span>{' '}
              <span className={styles.status} data-state={update.state}>
                {update.text}
              </span>
            </dd>
          </div>
          <div className={styles.row}>
            <dt>Интервал проверки</dt>
            <dd>{opencode?.intervalMs != null ? `${opencode.intervalMs / 1000} с` : 'не задан'}</dd>
          </div>
          <div className={styles.row}>
            <dt>Очередь обновлений</dt>
            <dd>{opencode?.pending ? `${opencode.pending} заданий` : 'нет'}</dd>
          </div>
          <div className={styles.row}>
            <dt>Обновить сейчас</dt>
            <dd>
              <Button
                size="sm"
                variant="primary"
                disabled={busy || !!OCW}
                title={OCW ? 'Обновление через OCW недоступно' : undefined}
                onClick={() => void onUpdate()}
              >
                {busy ? 'Ставим…' : 'Обновить сейчас'}
              </Button>
            </dd>
          </div>
        </dl>
        {updateError && <ErrorBox>{updateError}</ErrorBox>}
        {result && (
          <p className={styles.note}>
            {result.message ?? `Задание ${result.jobId ?? ''} поставлено в очередь`}
            {result.ownerCommand ? ` — выполняет владелец установки (нужен root): ${result.ownerCommand}` : ''}
          </p>
        )}
        {opencode?.error && <p className={styles.note}>Ошибка воркера: {opencode.error}</p>}
        {opencode === null && (
          <p className={styles.note}>
            Данные об автообновлении недоступны — воркер не публикует состояние openCodeAutoUpdate. Настройте раздел в
            конфигурации воркера.
          </p>
        )}
        {opencode?.checking && <p className={styles.note}>Идёт проверка версии…</p>}
        <p className={styles.note}>
          Кнопка работает и при выключенном автообновлении: задание обновления выполняет владелец установки (нужен
          root).
        </p>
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
