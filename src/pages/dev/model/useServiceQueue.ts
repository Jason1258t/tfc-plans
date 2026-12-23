import { useCallback, useEffect, useRef, useState } from 'react';
import { serviceQueue } from './api';
import { OCW } from './ocw';

/** Порядок задаёт источник. Отказ чтения не должен выглядеть как пустая очередь. */
export function useServiceQueue() {
  const [data, setData] = useState<Awaited<ReturnType<typeof serviceQueue>> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<Promise<void> | null>(null);
  const reload = useCallback(async (force = false) => {
    if (!OCW) return;
    if (pending.current) {
      await pending.current;
      if (!force) return;
    }
    const request = async () => {
      setBusy(true);
      try {
        setData(await serviceQueue());
        setError('');
      } catch (e) {
        setError((e as Error).message);
        setData(null);
      } finally {
        pending.current = null;
        setBusy(false);
      }
    };
    if (!pending.current) pending.current = request();
    await pending.current;
  }, []);
  useEffect(() => {
    if (!OCW) return;
    const tick = () => {
      if (document.visibilityState === 'visible') void reload();
    };
    tick();
    const timer = setInterval(tick, 10000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [reload]);
  return { data, error, busy, reload };
}
