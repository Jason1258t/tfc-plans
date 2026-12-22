import { useCallback, useEffect, useRef, useState } from 'react';
import { serviceQueue } from './api';
import { OCW } from './ocw';

/** Порядок задаёт источник. Отказ чтения не должен выглядеть как пустая очередь. */
export function useServiceQueue() {
  const [data, setData] = useState<Awaited<ReturnType<typeof serviceQueue>> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const reload = useCallback(async () => {
    if (!OCW || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      setData(await serviceQueue());
      setError('');
    } catch (e) {
      setError((e as Error).message);
      setData(null);
    } finally {
      pending.current = false;
      setBusy(false);
    }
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
