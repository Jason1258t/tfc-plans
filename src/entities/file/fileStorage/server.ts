import { subscribeEvents } from '@/shared/api';
import { httpFileAccess } from './http';
import type { FileAdapter, StoredFile } from '@tfc/core/fileAccess';

/** Файлы сайта на сервере сборки: общее HTTP API и подписка на список через SSE. */
export interface ServerAdapterOptions {
  baseUrl: string;
  maxFileSize: number;
  ready?: () => Promise<unknown>;
  headers?: () => Promise<Record<string, string>>;
}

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
    const emit = () => onNext([...known.values()]);
    return subscribeEvents(`${base}/files/events`, {
      headers,
      fail,
      onError,
      onEvent: ({ event, data }) => {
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
      },
    });
  }

  return { ...access, subscribe };
}
