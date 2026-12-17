import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  devApi,
  modelCatalog,
  type DevTask,
  type ModelCatalogRow,
  type WorkerInstance,
  type WorkerSnapshot,
} from './api';
import { useWorkerSnapshot } from './useWorkerSnapshot';
import { fmtDuration, fmtSince } from './workerFormat';

/** Инстанс исполнителя из живого снимка воркера + связанные с ним данные сайта. */
export interface ExecutorContext {
  /** Инстанс из реестра воркера (null — инстанс не найден или старый воркер без реестра) */
  instance: WorkerInstance | null;
  /** Название текущей задачи инстанса (если есть задача и она загружена) */
  currentTitle: string | null;
  /** Задачи сайта — для названий задач в истории и очереди */
  tasks: DevTask[] | null;
  /** Каталог моделей с оценками скорости/качества (#683) */
  catalog: ModelCatalogRow[];
  /** Оценка модели текущего инстанса (по имени модели из снимка) */
  modelRow: ModelCatalogRow | null;
  /** Загружено ли состояние */
  loaded: boolean;
  /** Ошибка загрузки снимка */
  error: string | null;
}

/** Модель инстанса по имени из снимка воркера (каталог провайдера + контрольный запрос). */
function modelNameForInstance(snapshot: WorkerSnapshot | null, inst: WorkerInstance | null): string | null {
  if (!inst || !snapshot) return null;
  const models = snapshot.models ?? [];
  return (
    models.find((m) => m.provider === inst.provider && m.enabled)?.name ??
    models.find((m) => m.provider === inst.provider)?.name ??
    null
  );
}

/** Хук страницы исполнителя /dev/executor/:id. Находит инстанс по id в снимке воркера
 * и подтягивает задачи сайта и каталог моделей для названий и оценок. */
export function useExecutor(): ExecutorContext {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { snapshot, loaded, error: snapshotError } = useWorkerSnapshot();
  const [tasks, setTasks] = useState<DevTask[] | null>(null);
  const [catalog, setCatalog] = useState<ModelCatalogRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    devApi
      .list()
      .then((list) => {
        if (!cancelled) setTasks(list);
      })
      .catch(() => {
        /* названия задач не критичны */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    modelCatalog()
      .then((models) => {
        if (!cancelled) {
          setCatalog(models);
        }
      })
      .catch(() => {
        /* оценки не критичны — покажем «—» */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const instance = snapshot?.instances?.find((inst) => inst.id === id) ?? null;
  const modelName = modelNameForInstance(snapshot, instance);
  const modelRow = modelName ? (catalog.find((c) => c.id === modelName) ?? null) : null;

  const currentTitle =
    instance?.current && tasks && instance?.current?.devId != null
      ? (tasks.find((t) => t.id === instance?.current?.devId)?.title ?? null)
      : null;

  const ctx: ExecutorContext = {
    instance,
    currentTitle,
    tasks,
    catalog,
    modelRow,
    loaded,
    error: snapshotError ?? null,
  };

  if (!loaded && !snapshotError) {
    return { ...ctx, loaded: false };
  }

  // Если инстанс не найден и снимок загружен с реестром — перенаправляем на список провайдеров.
  const instProvider = instance?.provider;
  if (loaded && snapshot && snapshot.instances && snapshot.instances.length > 0 && !instance) {
    void navigate(`/dev/providers/${instProvider ?? 'nvidia'}`);
  }

  return ctx;
}

export function fmtExecutorUptime(startedAt: number | null | undefined): string | null {
  if (!startedAt) return null;
  return fmtSince(startedAt);
}

export function fmtExecutorDuration(activeMs: number | null | undefined): string | null {
  if (!activeMs) return null;
  return fmtDuration(activeMs);
}
