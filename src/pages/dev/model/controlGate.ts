/** Запрет распространяется между вкладками. Прежнее управление возвращается только после свежего GET этой вкладки. */
export function createControlGate(direct: boolean, channel?: BroadcastChannel) {
  const listeners = new Set<() => void>();
  function notify() {
    listeners.forEach((listener) => listener());
  }
  let generation = 0;
  let reason: string | null = null;
  function reject(code: unknown, broadcast = true) {
    if (direct !== (code === 'OCW_DIRECT_CLOSED')) return null;
    const message = direct
      ? 'Прямое управление отключено. Перезагрузите страницу после переключения.'
      : code === 'OCW_LEGACY_CLOSED'
        ? 'Прежнее управление воркером отключено. Перезагрузите страницу для перехода к актуальной панели.'
        : code === 'OCW_LEGACY_NOT_READY'
          ? 'Управление временно недоступно. Ждём новый снимок воркера после переключения.'
          : null;
    if (!message) return null;
    const changed = reason !== message;
    reason = message;
    generation++;
    notify();
    if (broadcast && changed) channel?.postMessage(code);
    return message;
  }
  if (channel) channel.onmessage = ({ data }) => reject(data, false);
  return {
    reject,
    generation: () => generation,
    blocked: () => reason,
    acceptSnapshot() {
      if (direct) return;
      reason = null;
      notify();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    rejection(start: number, write: boolean) {
      if (start !== generation) return reason ?? 'Управление изменилось. Проверьте состояние воркера.';
      return write ? reason : null;
    },
  };
}
