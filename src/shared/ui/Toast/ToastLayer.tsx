import { CircleCheck, CircleX, Info, TriangleAlert, X } from 'lucide-react';
import { Toaster } from 'sonner';
import styles from './Toast.module.css';

/** Единый слой уведомлений; цвета следуют теме сайта через CSS-токены. */
export function ToastLayer() {
  return (
    <Toaster
      position="bottom-right"
      expand
      closeButton
      duration={5000}
      visibleToasts={3}
      offset="24px"
      mobileOffset="16px"
      containerAriaLabel="Уведомления"
      customAriaLabel="Уведомления (Alt+T)"
      icons={{
        success: <CircleCheck size={18} />,
        error: <CircleX size={18} />,
        warning: <TriangleAlert size={18} />,
        info: <Info size={18} />,
        close: <X size={14} />,
      }}
      toastOptions={{
        unstyled: true,
        closeButtonAriaLabel: 'Закрыть уведомление',
        classNames: {
          toast: styles.toast,
          title: styles.title,
          description: styles.description,
          content: styles.content,
          closeButton: styles.closeButton,
          actionButton: styles.actionButton,
          cancelButton: styles.actionButton,
        },
      }}
    />
  );
}
