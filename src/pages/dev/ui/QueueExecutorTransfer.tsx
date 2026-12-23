import { ArrowLeftRight } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button, ErrorBox, Modal } from '@/shared/ui';
import {
  DevError,
  devApi,
  type DevTask,
  type QueueExecutorId,
  type QueueExecutorTransferRequest,
  type WorkerSnapshot,
} from '../model/api';
import { executorProvider, type ProviderId } from '../model/executorProvider';
import { matchesTransferReceipt, queueExecutorLabel, transferOptions } from '../model/queueExecutorTransfer';
import { confirmQueueExecutorTransfer, refreshWorkerSnapshot, workerStale } from '../model/useWorkerSnapshot';
import styles from './QueueExecutorTransfer.module.css';

type Identity = NonNullable<ReturnType<typeof transferOptions>['identity']> & { secondProvider: ProviderId | null };

export function QueueExecutorTransfer({
  admin,
  snapshot,
  snapshotError,
  task,
  onResult,
}: {
  admin: boolean;
  snapshot: WorkerSnapshot | null;
  snapshotError: string | null;
  task: DevTask | null;
  onResult: (message: string) => void;
}) {
  const name = useId();
  const opener = useRef<HTMLSpanElement>(null);
  const sending = useRef(false);
  const [dialog, setDialog] = useState<Identity | null>(null);
  const [target, setTarget] = useState<QueueExecutorId | null>(null);
  const [retry, setRetry] = useState<QueueExecutorTransferRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const options = () =>
    transferOptions(
      snapshot,
      task,
      Boolean(snapshotError) || !snapshot || !Number.isFinite(snapshot.publishedAt) || workerStale(snapshot),
    );
  const { row, identity, eligible, targets, reason } = options();
  const sameEntry =
    !!dialog &&
    identity?.queueId === dialog.queueId &&
    identity.devId === dialog.devId &&
    identity.queueGeneration === dialog.queueGeneration &&
    identity.expectedRevision === dialog.expectedRevision &&
    executorProvider(snapshot, 'freellmapi') === dialog.secondProvider;
  useEffect(() => {
    if (!admin || !dialog || busy) return;
    if (conflict || !sameEntry || !targets.length) document.getElementById(`${name}-cancel`)?.focus();
    else if (retry) document.getElementById(`${name}-submit`)?.focus();
  }, [admin, dialog, busy, conflict, sameEntry, targets.length, retry, name]);
  if (!admin) return null;

  function close() {
    if (sending.current) return;
    setDialog(null);
    requestAnimationFrame(() => opener.current?.querySelector('button')?.focus());
  }

  async function submit() {
    if (sending.current || !dialog || !target || conflict) return;
    const latest = options();
    if (!sameEntry || !latest.targets.includes(target)) {
      setProblem('Снимок очереди изменился. Откройте перенос заново.');
      setConflict(true);
      void refreshWorkerSnapshot();
      return;
    }
    const request = retry ?? {
      devId: dialog.devId,
      queueGeneration: dialog.queueGeneration,
      expectedRevision: dialog.expectedRevision,
      executorId: target,
      requestId: crypto.randomUUID(),
    };
    sending.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const receipt = await devApi.transferExecutor(dialog.queueId, request);
      if (!matchesTransferReceipt(receipt, dialog.queueId, request)) throw new DevError('Неясный ответ сервера', 0);
      onResult(`#${request.devId}: назначено «${queueExecutorLabel(snapshot, receipt.executorId)}».`);
      confirmQueueExecutorTransfer(receipt);
      setDialog(null);
      requestAnimationFrame(() => opener.current?.querySelector('button')?.focus());
    } catch (e) {
      const status = e instanceof DevError ? e.status : 0;
      if (status === 0 || status >= 500) {
        setRetry(request);
        setProblem('Подтверждение не получено. Проверьте снимок или повторите тот же запрос.');
      } else {
        setConflict(true);
        setProblem(
          status === 401 || status === 403
            ? 'Сервер не подтвердил право на перенос.'
            : 'Запись изменилась или цель больше недоступна. Откройте перенос заново.',
        );
      }
    } finally {
      sending.current = false;
      setBusy(false);
      void refreshWorkerSnapshot();
    }
  }

  return (
    <span className={styles.transfer} ref={opener}>
      {(identity || Array.isArray(row?.eligibleExecutorIds)) && (
        <span className={styles.details}>
          {identity && (
            <span>
              Назначено: <strong>{queueExecutorLabel(snapshot, identity.current)}</strong>
            </span>
          )}
          {Array.isArray(row?.eligibleExecutorIds) && (
            <span>
              Доступно: {eligible.length ? eligible.map((id) => queueExecutorLabel(snapshot, id)).join(', ') : 'нет'}
            </span>
          )}
        </span>
      )}
      <Button
        className={styles.action}
        size="sm"
        disabled={!targets.length}
        aria-label={task ? `Перенести задачу #${task.id}` : 'Перенести задачу'}
        aria-describedby={reason ? `${name}-reason` : undefined}
        onClick={() => {
          if (!identity || !targets.length) return;
          setTarget(targets[0]);
          setRetry(null);
          setProblem(null);
          setConflict(false);
          setDialog({ ...identity, secondProvider: executorProvider(snapshot, 'freellmapi') });
        }}
      >
        <ArrowLeftRight size={14} aria-hidden="true" /> Перенести…
      </Button>
      {reason && (
        <span id={`${name}-reason`} className={styles.reason}>
          {reason}
        </span>
      )}
      {dialog && (
        <Modal
          narrow
          title={`Перенести задачу #${dialog.devId}`}
          locked={busy}
          initialFocus="input[type=radio]:checked"
          onClose={close}
          footer={
            <>
              <Button id={`${name}-cancel`} variant="ghost" disabled={busy} onClick={close}>
                Отмена
              </Button>
              <Button
                id={`${name}-submit`}
                variant="primary"
                disabled={busy || conflict || !sameEntry || !target || !targets.includes(target)}
                onClick={() => void submit()}
              >
                {busy ? 'Переношу…' : retry ? 'Повторить запрос' : 'Перенести'}
              </Button>
            </>
          }
        >
          <p>Позиция в очереди и пауза исполнителей не изменятся.</p>
          <fieldset className={styles.targets} disabled={busy || conflict || !sameEntry || Boolean(retry)}>
            <legend>Куда перенести</legend>
            {targets.map((id) => (
              <label key={id}>
                <input type="radio" name={name} value={id} checked={target === id} onChange={() => setTarget(id)} />
                {queueExecutorLabel(snapshot, id)}
              </label>
            ))}
          </fieldset>
          {problem ? (
            <ErrorBox>{problem}</ErrorBox>
          ) : !sameEntry || !targets.length ? (
            <ErrorBox>{reason ?? 'Запись изменилась. Откройте перенос заново.'}</ErrorBox>
          ) : null}
        </Modal>
      )}
    </span>
  );
}
