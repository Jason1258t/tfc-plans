import { useCallback, useMemo, useState } from 'react';
import { createDraftFileSource, useFileIntake, useScopedTaskFiles } from '@/features/task-files';
import { startUpload, useUploads } from '@/lib/uploads';
import { devApi, type DevFile } from './api';
import { DEV_FILE_MAX, devFileSource, uploadDevFile } from './files';

interface Options {
  /** null — новая задача: файлы ждут создания */
  id: number | null;
  nick: string;
  ownerLoaded: boolean;
  /** Вложения задачи — из последнего ответа сервера */
  files: DevFile[] | undefined;
  /** Новый список вложений: после загрузки или удаления файла */
  onFiles: (taskId: number, files: DevFile[]) => void;
}

const NO_FILES: DevFile[] = [];
const draftSource = createDraftFileSource(true, DEV_FILE_MAX);

/** Вложения окна задачи: загрузка, черновик новой задачи, список для галереи и списка файлов */
export function useDevTaskFiles({ id, nick, ownerLoaded, files, onFiles }: Options) {
  const [pending, setPending] = useState<File[]>([]);
  const taskId = id === null ? undefined : `dev:${id}`;
  const uploads = useUploads(taskId);

  /** Перечитать только вложения: правки полей в черновике не трогаем */
  const refresh = useCallback(
    async (tid: number) => {
      const f = await devApi.get(tid);
      if (f.task.id === tid) onFiles(tid, f.files ?? []);
    },
    [onFiles],
  );

  const uploader = useCallback(
    (tid: number) => (file: File, onProgress: (f: number) => void) =>
      uploadDevFile(tid, file, nick, onProgress).then(() => refresh(tid)),
    [nick, refresh],
  );

  const rawSource = useMemo(
    () => devFileSource(files ?? NO_FILES, nick, () => id !== null && void refresh(id)),
    [files, nick, id, refresh],
  );

  const { source, upload } = useScopedTaskFiles(
    { kind: 'dev-task', taskId: taskId ?? 'dev:draft' },
    rawSource,
    ownerLoaded && id !== null,
    nick,
    async (file, progress) => {
      if (id === null) throw new Error('Сначала создайте задачу');
      return uploader(id)(file, progress);
    },
  );
  const intake = useFileIntake(
    id !== null
      ? { taskId: `dev:${id}`, author: nick, upload, maxSize: DEV_FILE_MAX }
      : { addPending: (list) => setPending((cur) => [...cur, ...list]), maxSize: DEV_FILE_MAX },
  );

  const removePending = (file: File) => setPending((cur) => cur.filter((f) => f !== file));

  /** Добавить файлы: картинки и прочее раскладываются по своим спискам.
   * Обычный .zip остаётся обычным файлом — не переименовывается в .report.zip.
   * Отчёт (.report.zip) создаётся явно, если пользователь так назвал файл. */
  const add = (list: File[]) => {
    void intake.add(list);
  };

  /** Файлы черновика уходят на сервер после создания задачи */
  const uploadPending = (newId: number, extra: File[] = []) => {
    [...pending, ...extra].forEach((file) => startUpload(file, `dev:${newId}`, nick, uploader(newId)));
    setPending([]);
  };

  return {
    pending,
    removePending,
    add,
    uploadPending,
    source,
    displaySource: id === null ? draftSource : source,
    uploads,
    taskId,
    error: intake.error,
  };
}
