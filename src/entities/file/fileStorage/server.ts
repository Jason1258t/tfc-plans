import { httpFileAccess } from './http';
import type { FileAdapter, StoredFile } from '@tfc/core/fileAccess';

/** Файлы сайта на сервере сборки: общее HTTP API и подписка на список через SSE. */
export interface ServerAdapterOptions {
  baseUrl: string;
  maxFileSize: number;
  ready?: () => Promise<unknown>;
  headers?: () => Promise<Record<string, string>>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function serverAdapter<M extends object>(opts: ServerAdapterOptions): FileAdapter<M> {
  const base = opts.baseUrl.replace(/\/+$/, '');
  const known = new Map<string, StoredFile<M>>();
  const headers = async () => {
    await opts.ready?.();
    return (await opts.headers?.()) ?? {};
  };
  const access = httpFileAccess<M>({ ...opts, headers });
  async function fail(res: Response): Promise<never> {
    const body = await res.json().catch(() => ({}));
    throw new Error(`Сервер файлов: ${body.error ?? res.status}`);
  }
  function subscribe(onNext: (files: StoredFile<M>[]) => void, onError?: (e: Error) => void) {
    let stopped = false;
    let ctrl: AbortController | null = null;
    const emit = () => onNext([...known.values()]);

    const handle = (block: string) => {
      let event = 'message';
      let data = '';
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data += line.slice(5).trim();
      }
      if (!data) return; // «: ping» и пустые блоки
      const payload = JSON.parse(data);
      if (event === 'snapshot') {
        known.clear();
        for (const f of payload as StoredFile<M>[]) known.set(f.id, f);
      } else if (event === 'put') known.set(payload.id, payload);
      else if (event === 'delete') {
        known.delete(payload.id);
        access.release(payload.id);
      } else return;
      emit();
    };

    (async () => {
      let delay = 1000;
      let reported = false;
      while (!stopped) {
        try {
          ctrl = new AbortController();
          const res = await fetch(`${base}/files/events`, { headers: await headers(), signal: ctrl.signal });
          if (!res.ok || !res.body) await fail(res);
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
              handle(buf.slice(0, i));
              buf = buf.slice(i + 2);
            }
          }
        } catch (e) {
          if (stopped) return;
          // Об обрыве сообщаем один раз — дальше тихо переподключаемся
          if (!reported) onError?.(e instanceof Error ? e : new Error(String(e)));
          reported = true;
        }
        if (stopped) return;
        await sleep(delay);
        delay = Math.min(delay * 2, 30_000);
      }
    })();

    return () => {
      stopped = true;
      ctrl?.abort();
    };
  }

  return { ...access, subscribe };
}
