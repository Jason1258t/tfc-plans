/**
 * SSE сервера сборки через fetch — с обычным заголовком Authorization (EventSource его не передаёт). Обрывает
 * и переподключает сам с растущей паузой; об ошибке сообщает один раз на серию сбоев. Событие — имя и данные
 * (строки data одного блока соединены); блоки без данных («: ping») пропускаются. Возвращает функцию остановки.
 */
export interface ServerEvent {
  event: string;
  data: string;
}

export interface EventStreamOptions {
  redirect?: RequestRedirect;
  onReconnect?: () => void;
  headers: () => Promise<Record<string, string>>;
  onEvent: (event: ServerEvent) => void;
  onError?: (error: Error) => void;
  /** Соединение держится, только пока true (скрытая вкладка закрывает его и открывает снова) */
  active?: () => boolean;
  /** Ответ с ошибкой → своё сообщение; по умолчанию — код ответа */
  fail?: (res: Response) => Promise<never>;
}

export function subscribeEvents(url: string, opts: EventStreamOptions): () => void {
  let stopped = false;
  let ctrl: AbortController | null = null;
  let wake = () => {};
  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      wake = resolve;
      setTimeout(resolve, ms);
    });
  const fail =
    opts.fail ??
    (async (res: Response) => {
      throw new Error(`Сервер: HTTP ${res.status}`);
    });

  (async () => {
    let delay = 1000;
    let reported = false;
    let reconnect = false;
    while (!stopped) {
      if (opts.active && !opts.active()) {
        await sleep(3000);
        continue;
      }
      try {
        ctrl = new AbortController();
        const res = await fetch(url, { redirect: opts.redirect, headers: await opts.headers(), signal: ctrl.signal });
        if (!res.ok || !res.body) await fail(res);
        if (stopped) return;
        if (reconnect) opts.onReconnect?.();
        delay = 1000;
        reported = false;
        const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += value.replace(/\r/g, '');
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const block = buf.slice(0, i);
            buf = buf.slice(i + 2);
            let event = 'message';
            let data = '';
            for (const line of block.split('\n')) {
              if (line.startsWith('event:')) event = line.slice(6).trim();
              else if (line.startsWith('data:')) data += line.slice(5).trim();
            }
            // «: ping» и пустые блоки — без данных
            if (!stopped && data) opts.onEvent({ event, data });
          }
        }
      } catch (e) {
        if (stopped) return;
        // Об обрыве сообщаем один раз — дальше тихо переподключаемся
        if (!reported) opts.onError?.(e instanceof Error ? e : new Error(String(e)));
        reported = true;
      }
      if (stopped) return;
      reconnect = true;
      await sleep(delay);
      delay = Math.min(delay * 2, 30_000);
    }
  })();

  return () => {
    stopped = true;
    ctrl?.abort();
    wake();
  };
}
