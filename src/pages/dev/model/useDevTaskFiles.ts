import { useCallback, useMemo, useState } from 'react';
import { reportZipName } from '@tfc/core/fileNames';
import { useFileIntake } from '@/features/task-files';
import { startUpload, useUploads } from '@/lib/uploads';
import { devApi, type DevFile } from './api';
import { DEV_FILE_MAX, devFileSource, uploadDevFile } from './files';
import { isDevReport } from './reportArchive';

interface Options {
  /** null — новая задача: файлы ждут создания */
  id: number | null;
  nick: string;
  /** Вложения задачи — из последнего ответа сервера */
  files: DevFile[] | undefined;
  /** Новый список вложений: после загрузки или удаления файла */
  onFiles: (files: DevFile[]) => void;
}

const NO_FILES: DevFile[] = [];

/** Отчёт — это ZIP с суффиксом .report.zip; обычный архив переименовываем на лету */
const asReport = (file: File) => {
  if (!/\.zip$/i.test(file.name) || isDevReport(file.name)) return file;
  return new File([file], reportZipName(file.name.slice(0, -4).slice(0, 189)), { type: 'application/zip' });
};

/** Вложения окна задачи: загрузка, черновик новой задачи, список для галереи и списка файлов */
export function useDevTaskFiles({ id, nick, files, onFiles }: Options) {
  const [pending, setPending] = useState<File[]>([]);
  const taskId = id === null ? undefined : `dev:${id}`;
  const uploads = useUploads(taskId);

  /** Перечитать только вложения: правки полей в черновике не трогаем */
  const refresh = useCallback(
    async (tid: number) => {
      const f = await devApi.get(tid);
      onFiles(f.files ?? []);
    },
    [onFiles],
  );

  const uploader = useCallback(
    (tid: number) => (file: File, onProgress: (f: number) => void) =>
      uploadDevFile(tid, file, nick, onProgress).then(() => refresh(tid)),
    [nick, refresh],
  );

  const source = useMemo(
    () => devFileSource(files ?? NO_FILES, nick, () => id !== null && void refresh(id)),
    [files, nick, id, refresh],
  );

  const intake = useFileIntake(
    id !== null
      ? { taskId: `dev:${id}`, author: nick, upload: uploader(id), maxSize: DEV_FILE_MAX }
      : { addPending: (list) => setPending((cur) => [...cur, ...list]), maxSize: DEV_FILE_MAX },
  );

  const removePending = (file: File) => setPending((cur) => cur.filter((f) => f !== file));

  /** Добавить файлы: картинки и прочее раскладываются по своим спискам */
  const add = (list: File[]) => {
    void intake.add(list.map(asReport));
  };

  /** Файлы черновика уходят на сервер после создания задачи */
  const uploadPending = (newId: number, extra: File[] = []) => {
    [...pending, ...extra].forEach((file) => startUpload(file, `dev:${newId}`, nick, uploader(newId)));
    setPending([]);
  };

  return { pending, removePending, add, uploadPending, source, uploads, taskId, error: intake.error };
}
