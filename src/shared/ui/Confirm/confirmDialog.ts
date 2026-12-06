import type { ReactNode } from 'react';

export interface ConfirmOptions {
  /** Короткий вопрос: «Удалить задачу?» */
  title: string;
  /** Подробности: что именно и что будет дальше */
  text?: ReactNode;
  /** Кнопка действия; по умолчанию «OK» */
  confirmText?: string;
  /** Кнопка отказа; по умолчанию «Отмена» */
  cancelText?: string;
  /** Опасное действие: кнопка действия красная */
  danger?: boolean;
}

interface Request extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

let current: Request | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Спросить подтверждение окном сайта; Esc, клик мимо и «Отмена» — false */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  current?.resolve(false);
  return new Promise((resolve) => {
    current = { ...options, resolve };
    emit();
  });
}

export function subscribeConfirm(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function currentConfirm() {
  return current;
}

export function answerConfirm(ok: boolean) {
  const request = current;
  if (!request) return;
  current = null;
  emit();
  request.resolve(ok);
}
