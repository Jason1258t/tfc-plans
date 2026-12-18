import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DevError,
  devApi,
  type CheckOps,
  type DevCheck,
  type DevFile,
  type DevTask,
  type DevTaskFull,
  type TaskPatch,
} from './api';

/** Черновик полей задачи: пока пользователь правит, серверная копия черновик не трогает */
export type Draft = Required<TaskPatch> & { checklist: DevCheck[] };

const EMPTY: Draft = {
  title: '',
  body: '',
  kind: 'feature',
  area: 'site',
  status: 'todo',
  priority: 1,
  workerMayTake: true,
  assignee: null,
  branch: null,
  checklist: [],
};

const pick = (t: DevTask): Draft => ({
  title: t.title,
  body: t.body,
  kind: t.kind,
  area: t.area,
  status: t.status,
  priority: t.priority,
  workerMayTake: t.workerMayTake !== false,
  assignee: t.assignee,
  branch: t.branch,
  // Пункты существующей задачи сохраняются сразу отдельными операциями, в черновик не входят
  checklist: [],
});

/** Только изменённые поля */
function diff(a: Draft, b: Draft): TaskPatch {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(b) as (keyof Draft)[])
    if (JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) out[k] = b[k];
  return out as TaskPatch;
}

/**
 * Окно задачи разработки: загрузка задачи, черновик полей и операции над задачей.
 *
 * `locked` — пользователь правит текст (описание или запись в журнал): пока он вводит,
 * фоновое обновление не должно затирать его ввод.
 */
export function useDevTaskDialog(id: number | null, nick: string, locked = false) {
  const [full, setFull] = useState<DevTaskFull | null>(() => (id === null ? null : devApi.cached(id)));
  const [draft, setDraft] = useState<Draft>(() => {
    const cached = id === null ? null : devApi.cached(id);
    return cached ? pick(cached.task) : EMPTY;
  });
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  /** Остаток, из-за которого сервер отказал в «готово»: показываем явное «закрыть с оговоркой» */
  const [closureGaps, setClosureGaps] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  /** Идёт правка — фоновое обновление не затирает черновик */
  const editing = useRef(false);

  const load = useCallback(async () => {
    if (id === null) return;
    try {
      const f = await devApi.get(id);
      if (editing.current) return;
      setFull(f);
      setDraft(pick(f.task));
      setStale(false);
      setError(null);
      setClosureGaps(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  useEffect(() => void load(), [load]);

  useEffect(() => {
    if (id === null) return;
    let active = true;
    const refresh = async () => {
      if (document.visibilityState !== 'visible' || editing.current) return;
      try {
        const next = await devApi.get(id);
        if (!active || editing.current) return;
        setFull(next);
        setDraft(pick(next.task));
        setError(null);
        setStale(false);
      } catch (e) {
        if (active) setError((e as Error).message);
      }
    };
    const timer = setInterval(() => void refresh(), 10_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [id]);

  const changes = useMemo(() => (full ? diff(pick(full.task), draft) : null), [full, draft]);
  const dirty = Object.keys(id === null ? diff(EMPTY, draft) : (changes ?? {})).length > 0;
  useEffect(() => {
    editing.current = dirty || busy || locked;
  }, [dirty, busy, locked]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  /**
   * Общая обёртка операций: показывает ошибку, помечает запись как устаревшую при 409 ревизии.
   * Отказ закрыть с остатком — тоже 409, но запись не устарела: остаток показываем отдельно.
   */
  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    setError(null);
    setClosureGaps(null);
    try {
      return await fn();
    } catch (e) {
      setError((e as Error).message);
      const gaps = e instanceof DevError ? e.gaps : undefined;
      if (gaps?.length) setClosureGaps(gaps);
      if (e instanceof DevError && e.status === 409 && !gaps?.length) setStale(true);
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  /** Перечитать задачу с сервера, отбросив правки */
  const reload = () => {
    editing.current = false;
    void load();
  };

  /** Сохранить черновик; отдаёт сохранённую задачу */
  const save = (extra?: { force?: boolean; note?: string }, initialDraft = draft) =>
    run(async () => {
      if (id === null) {
        const f = await devApi.create({ ...initialDraft, title: initialDraft.title.trim() }, nick);
        setFull(f);
        setDraft(pick(f.task));
        return { task: f.task, created: true };
      }
      if (!full || !changes) return undefined;
      const f = await devApi.update(id, full.task.rev, { ...changes, ...extra }, nick);
      setFull(f);
      setDraft(pick(f.task));
      return { task: f.task, created: false };
    });

  /** Закрыть «готово», хотя остаток не выполнен: причина уходит в журнал */
  const closeWithWaiver = () =>
    save({ force: true, note: 'Закрыто с оговоркой в интерфейсе: остаток принят пользователем' });

  /** Запись в журнал; отдаёт true, если запись ушла */
  const addNote = (text: string) =>
    run(async () => {
      if (!id || !text.trim()) return false;
      await devApi.note(id, text.trim(), nick);
      // Перечитываем целиком: в ответе только последние записи, а черновик полей не трогаем
      const f = await devApi.get(id);
      setFull((cur) => (cur ? { ...f, task: cur.task } : f));
      return true;
    });

  /** Удалить задачу; guard возвращает причину, если удалять пока рано */
  const remove = (guard?: () => string | null) =>
    run(async () => {
      if (!full) return false;
      const problem = guard?.();
      if (problem) throw new Error(problem);
      await devApi.remove(full.task.id, full.task.rev);
      return true;
    });

  /** Отменить задачу: статус «Отменена», задача остаётся в закрытых */
  const cancel = () =>
    run(async () => {
      if (!full || id === null) return undefined;
      const f = await devApi.update(id, full.task.rev, { status: 'dropped' }, nick);
      setFull(f);
      setDraft(pick(f.task));
      return f.task;
    });

  /**
   * В очередь воркера и обратно: отдельный запрос, остальные правки черновика не трогаем (статус и
   * исполнитель приходят с сервера, свои правки полей пользователь дозправляет и сохранит сам)
   */
  const queue = (status: 'queued' | 'todo') =>
    run(async () => {
      if (!full || id === null) return undefined;
      const f = await devApi.update(id, full.task.rev, { status }, nick);
      setFull(f);
      setDraft((d) => ({ ...d, status: f.task.status, assignee: f.task.assignee }));
      return f.task;
    });

  /** Вернуть задачу в очередь воркера после сбоя (из любого состояния) */
  const requeue = () =>
    run(async () => {
      if (!full || id === null) return undefined;
      const f = await devApi.requeue(id, nick);
      setFull(f);
      setDraft((d) => ({ ...d, status: f.task.status, assignee: f.task.assignee }));
      return f.task;
    });

  /** Подготовить ветку зависимостей задачи и перечитать её */
  const prepareDeps = (opts?: {
    executor?: string;
    projects?: string[];
    expectedRev?: number;
    idempotencyKey?: string;
  }) =>
    run(async () => {
      if (id === null) return undefined;
      const res = await devApi.prepareDependencies(id, nick, opts);
      const f = await devApi.get(id);
      setFull(f);
      setDraft(pick(f.task));
      return res;
    });

  /** Новый план (документ) задачи; отдаёт его номер */
  const newDoc = () =>
    run(async () => {
      if (!full) return undefined;
      const d = await devApi.createDoc(full.task.id, `План: ${full.task.title}`.slice(0, 300), nick);
      const next = await devApi.get(full.task.id);
      setFull((cur) => (cur ? { ...next, task: cur.task } : next));
      return d.id;
    });

  /** Операция над пунктами: сразу на сервер; черновик и журнал не трогаем, берём только новый список */
  const checkOp = (ops: CheckOps) =>
    run(async () => {
      if (!id) return;
      const f = await devApi.checks(id, ops, nick);
      setFull((cur) =>
        cur ? { ...cur, task: { ...cur.task, checklist: f.task.checklist, checklistLegacy: undefined } } : f,
      );
    });

  const reloadLinks = () =>
    run(async () => {
      if (id === null) return;
      const next = await devApi.get(id);
      setFull((cur) => (cur ? { ...cur, links: next.links } : next));
    });

  /** Новый список вложений — после загрузки или удаления файла */
  const patchFiles = useCallback(
    (taskId: number, files: DevFile[]) => setFull((cur) => (cur?.task.id === taskId ? { ...cur, files } : cur)),
    [],
  );

  return {
    full,
    draft,
    set,
    changes,
    dirty,
    error,
    stale,
    busy,
    save,
    closeWithWaiver,
    closureGaps,
    addNote,
    remove,
    cancel,
    queue,
    requeue,
    prepareDeps,
    newDoc,
    checkOp,
    reloadLinks,
    reload,
    patchFiles,
  };
}
