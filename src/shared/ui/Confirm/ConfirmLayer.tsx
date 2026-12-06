import { useSyncExternalStore } from 'react';
import { Button } from '../Button';
import { Modal } from '../Modal';
import styles from './Confirm.module.css';
import { answerConfirm, currentConfirm, subscribeConfirm } from './confirmDialog';

/** Окно подтверждения поверх страницы; монтируется в App рядом с уведомлениями. */
export function ConfirmLayer() {
  const request = useSyncExternalStore(subscribeConfirm, currentConfirm);
  if (!request) return null;
  return (
    <Modal
      narrow
      title={request.title}
      initialFocus="#confirm-dialog-cancel"
      onClose={() => answerConfirm(false)}
      footer={
        <>
          <span className="grow" />
          <Button id="confirm-dialog-cancel" variant="ghost" onClick={() => answerConfirm(false)}>
            {request.cancelText ?? 'Отмена'}
          </Button>
          <Button variant={request.danger ? 'danger' : 'primary'} onClick={() => answerConfirm(true)}>
            {request.confirmText ?? 'OK'}
          </Button>
        </>
      }
    >
      {request.text ? <p className={styles.text}>{request.text}</p> : null}
    </Modal>
  );
}
