import { getToken } from 'firebase/app-check';
import { appCheck, auth, authReady, PACK_SERVER_URL } from '@/shared/api';

/**
 * Задачи разработки живут не в Firestore, а на сервере сборки (SQLite, /dev/…) — чтобы журнал работ агентов
 * не тратил бесплатный лимит чтений. Вход — тот же анонимный вход сайта (+ App Check), ник — подпись.
 * План — docs/plans/dev-tracker.md.
 */

export type DevStatus = 'backlog' | 'todo' | 'queued' | 'doing' | 'review' | 'done' | 'dropped';
export type DevKind = 'feature' | 'fix' | 'refactor' | 'docs' | 'infra' | 'idea';
/**
 * Область задачи — свободный короткий ярлык. AREAS ниже — подсказки (частые области), но задача может
 * назвать свою: список проектов растёт быстрее, чем перечисление.
 */
export type DevArea = string;

export interface DevCheck {
  /** Номер внутри задачи; нет только у пунктов старого формата и ещё не созданной задачи */
  num?: number;
  text: string;
  done: boolean;
  doneAt?: number | null;
  doneBy?: string | null;
}

/** Операции над пунктами: всё вместе или ничего, rev задачи не меняется */
export interface CheckOps {
  done?: number[];
  undone?: number[];
  add?: string[];
  remove?: number[];
  edit?: { num: number; text: string }[];
}

export interface DevTask {
  project?: string | null;
  id: number;
  title: string;
  body: string;
  kind: DevKind;
  area: DevArea | null;
  status: DevStatus;
  priority: number;
  assignee: string | null;
  branch: string | null;
  checklist: DevCheck[];
  /** Закрытая задача со старым чек-листом: только чтение */
  checklistLegacy?: boolean;
  author: string;
  createdAt: number;
  updatedAt: number;
  doneAt: number | null;
  rev: number;
  /** только в списке */
  notes?: number;
  docs?: number;
  lastNoteAt?: number | null;
  /** Причина блокировки зависимостями (blocks), если задача не может быть начата */
  blockedReason?: string;
  /** В отчёте задачи есть раздел «Остаток / что не сделано» — жёлтый бейджик на карточке */
  reportGaps?: boolean;
}

export interface DevNote {
  id: number;
  task: number;
  author: string;
  kind: 'note' | 'status' | 'report';
  text: string;
  createdAt: number;
}

export interface DevDoc {
  id: number;
  task: number | null;
  title: string;
  content?: string;
  size?: number;
  author: string;
  createdAt: number;
  updatedAt: number;
  rev: number;
}

export interface DevLinkEnd {
  ref: string;
  type: 'task' | 'check' | 'doc' | 'note' | 'unknown';
  label?: string;
  task?: number | null;
  broken?: boolean;
  removed?: boolean;
  note?: string;
}

export interface DevLink {
  id: number;
  source: DevLinkEnd;
  target: DevLinkEnd;
  kind: 'mention' | 'related' | 'blocks';
  author: string;
  createdAt: number;
}

/** Вложение задачи: метаданные в SQLite сервера сборки, содержимое — на его диске (model/files.ts) */
export interface DevFile {
  id: string;
  task: number;
  name: string;
  type: string;
  size: number;
  sha256: string;
  author: string;
  createdAt: number;
}

export interface DevTaskFull {
  task: DevTask;
  notes: DevNote[];
  noteCount: number;
  docs: DevDoc[];
  links: DevLink[];
  /** нет у старого сервера */
  files?: DevFile[];
}

export const STATUSES: { value: DevStatus; label: string }[] = [
  { value: 'backlog', label: 'Потом' },
  { value: 'todo', label: 'Надо' },
  { value: 'queued', label: 'В очереди' },
  { value: 'doing', label: 'В работе' },
  { value: 'review', label: 'Проверка' },
  { value: 'done', label: 'Готово' },
  { value: 'dropped', label: 'Отменена' },
];
export const KINDS: { value: DevKind; label: string }[] = [
  { value: 'feature', label: 'Фича' },
  { value: 'fix', label: 'Фикс' },
  { value: 'refactor', label: 'Рефакторинг' },
  { value: 'docs', label: 'Доки' },
  { value: 'infra', label: 'Инфра' },
  { value: 'idea', label: 'Идея' },
];
export const AREAS: { value: DevArea; label: string }[] = [
  { value: 'site', label: 'Сайт' },
  { value: 'mcp', label: 'MCP' },
  { value: 'addon', label: 'Аддоны' },
  { value: 'server', label: 'Сервер' },
  { value: 'pack', label: 'Сборка' },
  { value: 'app', label: 'Программа tfc' },
  { value: 'agents', label: 'Агенты' },
];
export const PRIORITY_LABEL = ['Низкая', 'Обычная', 'Высокая', 'Срочно'];
export const label = <T extends string>(list: { value: T; label: string }[], v: T | null) =>
  list.find((x) => x.value === v)?.label ?? '—';

/** Подпись области: известную переводим, свою свободную показываем как есть */
export const areaLabel = (v: string | null | undefined) => (v ? (AREAS.find((a) => a.value === v)?.label ?? v) : '—');

export const BASE = PACK_SERVER_URL;

export async function headers(): Promise<Record<string, string>> {
  await authReady;
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const idToken = await auth?.currentUser?.getIdToken();
  if (!idToken) throw new Error('Нет входа на сайт — задачи разработки доступны только с подключённым Firebase');
  h.Authorization = `Bearer ${idToken}`;
  if (appCheck) h['X-Firebase-AppCheck'] = (await getToken(appCheck, false)).token;
  return h;
}

/** Ошибка сервера; status 409 — запись изменилась после чтения */
export class DevError extends Error {
  status: number;
  /** Остаток, из-за которого сервер отказал в «готово» (409): пункты, предшественник, строки отчёта */
  gaps?: string[];
  constructor(message: string, status: number, gaps?: string[]) {
    super(message);
    this.status = status;
    this.gaps = gaps;
  }
}

async function call<T>(method: string, path: string, body?: object): Promise<T> {
  let res: Response;
  try {
    const authHeaders = await headers();
    res = await fetch(`${BASE}/dev/${path}`, {
      method,
      signal: AbortSignal.timeout(20_000),
      headers: authHeaders,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new DevError(`Сервер задач разработки не отвечает (${(e as Error).message})`, 0);
  }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new DevError(out.error ?? `${res.status} ${res.statusText}`, res.status, out.closureGaps);
  return out as T;
}

export type TaskPatch = Partial<
  Pick<DevTask, 'title' | 'body' | 'kind' | 'area' | 'status' | 'priority' | 'assignee' | 'branch'>
>;

const taskCache = new Map<number, DevTaskFull>();
const cacheTask = (full: DevTaskFull) => {
  taskCache.delete(full.task.id);
  taskCache.set(full.task.id, full);
  if (taskCache.size > 40) taskCache.delete(taskCache.keys().next().value!);
  return full;
};

export const devApi = {
  cached: (id: number) => taskCache.get(id) ?? null,
  list: () => call<{ tasks: DevTask[] }>('GET', 'tasks').then((r) => r.tasks),
  get: (id: number) => call<DevTaskFull>('GET', `tasks/${id}?notes=200`).then(cacheTask),
  create: (t: TaskPatch & { title: string; checklist?: DevCheck[] }, by: string) =>
    call<DevTaskFull>('POST', 'tasks', { ...t, by }).then(cacheTask),
  /** force + note — закрыть «готово» с оговоркой, когда остаток остаётся (причина уходит в журнал) */
  update: (id: number, baseRev: number, patch: TaskPatch & { force?: boolean; note?: string }, by: string) =>
    call<DevTaskFull>('PATCH', `tasks/${id}`, { ...patch, baseRev, by }).then(cacheTask),
  checks: (id: number, ops: CheckOps, by: string) =>
    call<DevTaskFull>('POST', `tasks/${id}/checks`, { ...ops, by }).then((f) => {
      const old = taskCache.get(id);
      if (old) cacheTask({ ...old, task: { ...old.task, checklist: f.task.checklist, checklistLegacy: undefined } });
      return f;
    }),
  remove: (id: number, baseRev: number) =>
    call('DELETE', `tasks/${id}?baseRev=${baseRev}`).then((result) => {
      taskCache.delete(id);
      return result;
    }),
  note: (id: number, text: string, by: string) => call<DevTaskFull>('POST', `tasks/${id}/notes`, { text, by }),
  doc: (id: number) => call<{ doc: DevDoc }>('GET', `docs/${id}`).then((r) => r.doc),
  createDoc: (task: number, title: string, by: string) =>
    call<{ doc: DevDoc }>('POST', 'docs', { task, title, content: '', by }).then((r) => r.doc),
  saveDoc: (id: number, baseRev: number, patch: { title?: string; content?: string }, by: string) =>
    call<{ doc: DevDoc }>('PATCH', `docs/${id}`, { ...patch, baseRev, by }).then((r) => r.doc),
  /** Что стоит за ссылкой; сайту нужна только задача записи журнала */
  noteTask: (ref: string) =>
    call<{ task: { id: number } }>('GET', `open?ref=${encodeURIComponent(ref)}`).then((r) => r.task.id),
  link: (from: string, to: string, kind: 'related' | 'blocks', by: string) =>
    call('POST', 'links', { from, to, kind, by }),
  unlink: (from: string, to: string, kind: DevLink['kind']) =>
    call('DELETE', `links?${new URLSearchParams({ from, to, kind })}`),
};

/** Исход daily report v1: пройден / провален / неизвестен. */
export type DailyReportOutcome = 'passed' | 'failed' | 'unknown';

/** Итог приёмки daily report v1: пройдена / провалена / в ожидании / неизвестен. */
export type DailyReportAcceptance = 'passed' | 'failed' | 'pending' | 'unknown';

/** Одна daily report v1 в списке — без сырых payload и без деталей по задачам. */
export interface DailyReport {
  /** Стабильный ID отчёта внутри Dev (ссылка /dev/daily-reports/:id). */
  id: string;
  /** Дата отчёта (YYYY-MM-DD по серверному часовому поясу). */
  date: string;
  /** Начало периода (Unix ms). */
  periodStart: number;
  /** Конец периода (Unix ms). */
  periodEnd: number;
  /** Часовой пояс периода (IANA, например Europe/Moscow). */
  timeZone: string;
  /** Количество задач в периоде. */
  tasksCount: number;
  /** Количество попыток в периоде. */
  attemptsCount: number;
  /** Исход: пройден / провален / неизвестен. */
  outcome: DailyReportOutcome | null;
  /** Приёмка: пройдена / провалена / в ожидании / неизвестен. */
  acceptance: DailyReportAcceptance | null;
  /** Частичные данные — не все источники отчитались. */
  partial: boolean;
  /** Пропущенные данные — источник не доступен. */
  missingData: boolean;
  /** Ссылки на задачи Dev, связанные с отчётом. */
  devIds: number[];
  /** Безопасные идентификаторы свидетельств (не сырые файлы/пути). */
  evidenceIds: string[];
  /** Момент создания записи. */
  createdAt: number;
}

/** Детали выбранного дня — развёрнутый отчёт без сырых payload. */
export interface DailyReportDetail extends Omit<DailyReport, 'devIds' | 'evidenceIds'> {
  /** Задачи Dev с статусами в периоде. */
  tasks: Array<{ id: number; title: string; status: string; area: string | null }>;
  /** Попытки выполнения с outcomes. */
  attempts: Array<{ id: string; taskId: number; outcome: string; createdAt: number }>;
  /** Ссылки на проверяемые свидетельства (без сырых payload). */
  evidence: Array<{ id: string; label: string; kind: string }>;
  /** Человекочитаемое пояснение частичности/отсутствия данных. */
  note?: string | null;
}

/** Закрытый маршрут daily report v1 (базовый клиент задачи #961, только сайт). */
export const dailyReportApi = {
  /** Список daily report v1, свежие сверху. */
  list: () => call<{ reports: DailyReport[] }>('GET', 'daily-reports').then((r) => r.reports),
  /** Детали выбранного дня. */
  get: (id: string) =>
    call<{ report: DailyReportDetail }>('GET', `daily-reports/${encodeURIComponent(id)}`).then((r) => r.report),
};
