import { httpFileAccess } from '@/entities/file';
import { useCallback, useEffect, useState } from 'react';
import { BASE, DevError, headers } from './api';

/**
 * Отчёты игроков `tfc report` (логи и краш-репорты) и отчёты стенда (dev #454) — на сервере сборки (dev #360),
 * не в Firestore: список — GET /reports, файл — GET /reports/:id/content, удалить — DELETE /reports/:id.
 * Вход — как у задач разработки.
 */

/** Метаданные отчёта стенда: решение модели, итог приёмки и задание */
export interface StandReportMeta {
  decision?: string;
  verdict?: 'passed' | 'failed' | 'unknown';
  jobId?: string;
  declaration?: string;
  steps?: { id: string; kind: string; verdict?: string }[];
}

export interface Report {
  id: string;
  name: string;
  type: string;
  size: number;
  sha256: string;
  author: string;
  createdAt: number;
  /** задача сайта, к которой приложен отчёт */
  taskId: string | null;
  report: {
    kind: 'crash' | 'log' | 'stand';
    /** вид: game-log, crash-report, debug-log, kubejs-log, jvm-crash, server-log, server-crash, stand-run */
    type: string;
    label: string;
    note: string;
    /** что внутри (у zip — несколько), путь от папки игры */
    files: { name: string; size: number; mtime: number }[];
    source: 'tfc' | 'stand';
    /** отчёт стенда: решение модели и итог приёмки */
    meta?: StandReportMeta | null;
  };
}

async function call(method: string, path: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/reports${path}`, { method, headers: await headers() });
  } catch (e) {
    if (e instanceof DevError) throw e;
    throw new DevError(`Сервер сборки не отвечает (${(e as Error).message})`, 0);
  }
  if (!res.ok) {
    const out = await res.json().catch(() => ({}));
    throw new DevError(`Отчёты: ${out.error ?? `${res.status} ${res.statusText}`}`, res.status);
  }
  return res;
}

/** Кеш переживает переход между вкладками «Краш-репорты» и «Логи» */
let cached: Report[] | null = null;

export function useReports() {
  const [reports, setReports] = useState<Report[] | null>(cached);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const { reports: next } = (await (await call('GET', '')).json()) as { reports: Report[] };
      cached = next;
      setReports(next);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void reload();
    const tick = () => document.visibilityState === 'visible' && void reload();
    window.addEventListener('focus', tick);
    return () => window.removeEventListener('focus', tick);
  }, [reload]);
  return { reports: reports ?? [], loading: reports === null && !error, error, reload };
}

const access = httpFileAccess<Omit<Report, 'id' | 'name' | 'type' | 'size' | 'sha256' | 'createdAt'>>({
  baseUrl: BASE,
  maxFileSize: 25 * 1024 * 1024,
  headers,
  recordPath: (id) => `/reports/${id}`,
  decodeRecord: (body) => (body as { report: Report }).report,
  error: (message, status) => new DevError(`Отчёты: ${message}`, status),
});

/** Отчёт стенда крупнее: кадры и снимки экрана */
const standAccess = httpFileAccess<Omit<Report, 'id' | 'name' | 'type' | 'size' | 'sha256' | 'createdAt'>>({
  baseUrl: BASE,
  maxFileSize: 257 * 1024 * 1024,
  headers,
  recordPath: (id) => `/reports/${id}`,
  decodeRecord: (body) => (body as { report: Report }).report,
  error: (message, status) => new DevError(`Отчёты стенда: ${message}`, status),
});

export const downloadReport = access.download;
export const downloadStandReport = standAccess.download;

export async function removeReport(r: Report) {
  await access.remove(r);
  if (cached) cached = cached.filter((x) => x.id !== r.id);
}
