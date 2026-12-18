import { useMemo } from 'react';
import {
  downloadFile,
  fileUrl,
  filesEnabled,
  MAX_FILE_SIZE,
  removeFile,
  useFiles,
  type FileMeta,
} from '@/entities/file';

/** Вложение, как его показывают галерея и список: хранилище может быть любым */
export interface TaskFile {
  id: string;
  name: string;
  size: number;
  type: string;
  author: string;
  createdAt: number;
}

/**
 * Откуда берутся вложения задачи. По умолчанию — общее хранилище файлов сайта (Firestore); задачи разработки
 * передают свой источник — сервер сборки (dev #357), чтобы страница «Разработка» не читала Firestore.
 */
export interface FileSource {
  enabled: boolean;
  /** Файлы этой задачи */
  files: TaskFile[];
  /** Сообщение, если список не загрузился */
  error?: string | null;
  maxSize: number;
  /** URL управляется источником: потребитель не должен освобождать общий object URL. */
  url(f: TaskFile): Promise<string>;
  download(f: TaskFile): Promise<void>;
  remove(f: TaskFile): Promise<void>;
}

export interface ScopedFileSource extends FileSource {
  isCurrent(f: TaskFile): boolean;
}

/** New-card drafts keep local File objects only; there is no durable owner before creation. */
export function createDraftFileSource(enabled: boolean, maxSize: number): FileSource {
  const unavailable = async (): Promise<never> => {
    throw new Error('Вложения доступны после создания задачи');
  };
  return { enabled, maxSize, files: [], url: unavailable, download: unavailable, remove: unavailable };
}
export const draftTaskFileSource = createDraftFileSource(filesEnabled, MAX_FILE_SIZE);

/** Общее хранилище сайта: одна подписка на все файлы, отбор по taskId */
export function useStoreSource(taskId: string | undefined): FileSource {
  const { items, error } = useFiles();
  return useMemo(() => {
    const files = taskId ? items.filter((f) => f.taskId === taskId) : [];
    return {
      enabled: filesEnabled,
      files,
      error,
      maxSize: MAX_FILE_SIZE,
      url: (f) => fileUrl(f as FileMeta),
      download: (f) => downloadFile(f as FileMeta),
      remove: (f) => removeFile(f as FileMeta),
    };
  }, [items, error, taskId]);
}
