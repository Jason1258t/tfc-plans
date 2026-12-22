import { controlWorker } from '../../model/useWorkerSnapshot';
import { OCW } from '../../model/ocw';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Pause, Play, Settings } from 'lucide-react';
import { timeAgo } from '@/shared/lib';
import { Button, ErrorBox, Modal } from '@/shared/ui';
import { DotMatrix } from '@/shared/ui/DotMatrix';
import { devApi, currentUserRole, controlGate } from '../../model/api';
import { formatWorkerError } from '@/shared/ui/WorkerError/workerError';
import {
  fmtGiB,
  RESOURCE_MODE,
  workerActivityDetail,
  workerActivityLabel,
  workerBackgroundActivity,
  workerExecutionStatus,
} from '../../model/workerFormat';
import { workerStale } from '../../model/useWorkerSnapshot';
import { WorkerErrorDetail } from '@/shared/ui';
import type { ActivityProps } from './WorkerActivity';
import { QueueSync } from './QueueSync';
import { WorkerSettings } from './WorkerSettings';
import styles from './WorkerActivity.module.css';

interface Props extends ActivityProps {
  queue: number[] | null;
}

/** Технический статус воркера, установленный админом — виден даже когда воркер не на связи. */
const MAINTENANCE_LABEL: Record<string, string> = {
  maintenance: 'Тех работы',
  update: 'Обновление',
};

/** Прежняя карточка состояния воркера, вынесенная из основной колонки. */
export function WorkerStatus({ snapshot, title, onOpen, queue }: Props) {
  const blocked = useSyncExternalStore(controlGate.subscribe, controlGate.blocked);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adminRole, setAdminRole] = useState<string | null>(null);
  const [adminChecked, setAdminChecked] = useState(false);
  const stale = workerStale(snapshot);
  const { resources } = snapshot;
  const execution = workerExecutionStatus(snapshot, stale);
  const activity = workerBackgroundActivity(snapshot);
  const activityDetail = activity ? workerActivityDetail(activity) : '';
  const maintenance = snapshot.maintenance;
  const [confirmed, setConfirmed] = useState<{ epoch?: number; paused: boolean }>();
  const [confirmation, setConfirmation] = useState('');
  useEffect(() => {
    if (!confirmation || busy) return;
    const timer = setTimeout(() => setConfirmation(''), 5000);
    return () => clearTimeout(timer);
  }, [confirmation, busy]);
  const manualPaused = OCW ? (snapshot.manualPaused ?? snapshot.paused) : snapshot.paused;
  const runControl = async (pause: boolean) => {
    setConfirmation('Отправляю команду воркеру…');
    setBusy(true);
    setActionError(null);
    try {
      const result = await controlWorker(snapshot, pause);
      setConfirmed({ epoch: snapshot.workerEpoch, paused: pause });
      setConfirmation(
        OCW
          ? pause
            ? 'Пауза подтверждена.'
            : result.paused
              ? 'Ручная пауза снята. Другие ограничения остаются.'
              : 'Возобновление подтверждено.'
          : '',
      );
    } catch (e) {
      setConfirmation('');
      setActionError(e instanceof Error ? e.message : 'Не удалось изменить паузу воркера');
      setTimeout(() => setActionError(null), 5000);
    } finally {
      setBusy(false);
    }
  };
  const onPause = () => void runControl(true);
  const onResume = () => void runControl(false);

  /** Установить или снять технический статус воркера (админ). */
  const setMaintenance = async (status: string | null) => {
    setBusy(true);
    setActionError(null);
    try {
      await devApi.workerMaintenance({ status, note: null });
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Не удалось установить технический статус');
      setTimeout(() => setActionError(null), 5000);
    } finally {
      setBusy(false);
    }
  };

  // Роль текущего пользователя из Firebase custom claims — определяет, показывать ли админ-кнопки техстатуса.
  useEffect(() => {
    void (async () => {
      const role = await currentUserRole();
      setAdminRole(role ?? null);
      setAdminChecked(true);
    })();
  }, []);

  const workerError = snapshot.error ? formatWorkerError(snapshot.error, snapshot.publishedAt) : null;
  const syncError = snapshot.syncError ? formatWorkerError(snapshot.syncError, snapshot.publishedAt) : null;

  return (
    <section className={styles.status} aria-label="Состояние воркера">
      <div className={styles.head}>
        <span className={styles.online} data-state={execution.state}>
          <DotMatrix
            active={['running', 'busy', 'warning'].includes(execution.state)}
            pattern={['running', 'busy'].includes(execution.state) ? 'pulse' : 'breathe'}
            size={16}
          />
        </span>
        <b>Состояние и управление</b>
        {snapshot.host && <span>{snapshot.host}</span>}
      </div>
      <span className={styles.connection} data-stale={stale}>
        {stale
          ? `Нет связи — снимок ${timeAgo(snapshot.publishedAt)}`
          : `На связи — снимок ${timeAgo(snapshot.publishedAt)}`}
      </span>
      <p className={styles.execution} data-state={execution.state} role="status">
        {execution.text}
      </p>
      {maintenance?.status && (
        <p className={styles.meta}>
          {`Технический статус: ${MAINTENANCE_LABEL[maintenance.status] ?? maintenance.status}${
            maintenance.note ? ` — ${maintenance.note}` : ''
          }${maintenance.updatedAt ? ` · установлен ${timeAgo(maintenance.updatedAt)}` : ''}${
            maintenance.updatedBy ? ` (${maintenance.updatedBy})` : ''
          }`}
        </p>
      )}
      {activity && (execution.state !== 'busy' || activityDetail) && (
        <p className={styles.background} data-stale={stale} role="status">
          {execution.state === 'busy'
            ? activityDetail
            : `${stale ? 'Последняя операция' : 'Фоновая операция'}: ${workerActivityLabel(activity)}${
                activityDetail ? ` — ${activityDetail}` : ''
              }`}
        </p>
      )}
      {OCW && snapshot.statisticsProtocol === 'statistics-v1' && (
        <p className={styles.meta}>
          {snapshot.statisticsAt
            ? 'Статистика на ' + new Date(snapshot.statisticsAt).toLocaleString('ru-RU')
            : 'Статистика ещё не получена'}
          {snapshot.statisticsFailed && ' · Не удалось обновить'}
        </p>
      )}
      {snapshot.version && <p className={styles.meta}>Версия: {snapshot.version}</p>}
      {snapshot.update?.available && (
        <p className={styles.meta}>{snapshot.update.message || `Доступно обновление до ${snapshot.update.latest}`}</p>
      )}

      {resources && (
        <>
          <p className={styles.meta}>
            {RESOURCE_MODE[resources.mode ?? 'unknown'] ?? resources.mode}
            {fmtGiB(resources.availableMiB) && ` · свободно ${fmtGiB(resources.availableMiB)}`}
          </p>
          <p className={styles.meta}>
            {resources.minecraft && 'Идёт Minecraft '}
            {resources.reason && `${resources.reason}`}
          </p>
          <p className={styles.meta}>
            {resources.memoryHighMiB != null && `Бюджет воркера ${fmtGiB(resources.memoryHighMiB)}`}
            {resources.memoryUsedMiB != null && `Занято воркером ${fmtGiB(resources.memoryUsedMiB)}`}
          </p>
        </>
      )}
      {/* Ошибки показываем только по свежему снимку: при успешном снимке старые ошибки убираются,
           а устаревшие данные не выдаются за текущий сбой. */}
      {!stale && snapshot.error && workerError && <WorkerErrorDetail error={workerError} />}
      {!stale && snapshot.syncError && syncError && <WorkerErrorDetail error={syncError} />}
      {!blocked &&
        confirmation &&
        (!OCW || busy || (confirmed?.epoch === snapshot.workerEpoch && confirmed?.paused === manualPaused)) && (
          <p role="status">{confirmation}</p>
        )}
      {(blocked || actionError) && <ErrorBox>{blocked || actionError}</ErrorBox>}

      <QueueSync snapshot={snapshot} queue={queue} title={title} onOpen={onOpen} />

      <div className={styles.controls}>
        <Button
          size="sm"
          variant="ghost"
          disabled={
            !!blocked ||
            busy ||
            stale ||
            (!!OCW && (!Number.isSafeInteger(snapshot.stateVersion) || adminRole !== 'admin'))
          }
          aria-pressed={manualPaused === true}
          onClick={manualPaused ? onResume : onPause}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          {manualPaused ? (
            <>
              <Play size={14} /> Возобновить
            </>
          ) : (
            <>
              <Pause size={14} /> Поставить на паузу
            </>
          )}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon
          aria-label="Настройки воркера"
          aria-expanded={settingsOpen}
          aria-haspopup="dialog"
          onClick={() => setSettingsOpen((open) => !open)}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <Settings size={14} />
        </Button>
      </div>
      {settingsOpen && (
        <Modal title="Настройки воркера" onClose={() => setSettingsOpen(false)}>
          <div className={styles.settingsPanel}>
            {adminChecked && adminRole === 'admin' && (
              <div className={styles.maintenanceControls}>
                <p className={styles.meta}>Технический статус, видимый пользователям</p>
                <div className={styles.controls}>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!!blocked || busy}
                    aria-pressed={maintenance?.status === 'maintenance'}
                    onClick={() => void setMaintenance(maintenance?.status === 'maintenance' ? null : 'maintenance')}
                  >
                    {maintenance?.status === 'maintenance' ? 'Снять техработы' : 'Техработы'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!!blocked || busy}
                    aria-pressed={maintenance?.status === 'update'}
                    onClick={() => void setMaintenance(maintenance?.status === 'update' ? null : 'update')}
                  >
                    {maintenance?.status === 'update' ? 'Снять обновление' : 'Обновление'}
                  </Button>
                </div>
              </div>
            )}
            <WorkerSettings snapshot={snapshot} />
          </div>
        </Modal>
      )}
    </section>
  );
}
