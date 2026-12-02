import type { ReactNode } from 'react';
import { Attachments } from '../Attachments';
import { Gallery } from '../Gallery';
import { FileZone } from '../FileZone';
import { useStoreSource, type FileSource, type TaskFile } from '../source';
import styles from './TaskFiles.module.css';

interface Props {
  /** Существующая задача; без него — черновик новой задачи */
  taskId?: string;
  /** Файлы черновика, загрузятся после «Создать» */
  pending?: File[];
  onRemovePending?: (file: File) => void;
  /** Добавить файлы (картинки уйдут в галерею, остальное — в список) */
  onAdd: (files: File[]) => void;
  error?: string | null;
  renderFileLink?: (file: TaskFile) => ReactNode;
  /** Своё хранилище; без него — общее хранилище файлов сайта */
  source?: FileSource;
}

/** Вложения задачи в одном большом поле: картинки — в галерею, остальные файлы — в список */
export function TaskFiles(props: Props) {
  return props.source ? <TaskFilesView {...props} source={props.source} /> : <StoreTaskFiles {...props} />;
}

function StoreTaskFiles(props: Props) {
  return <TaskFilesView {...props} source={useStoreSource(props.taskId)} />;
}

function TaskFilesView({
  taskId,
  pending,
  onRemovePending,
  onAdd,
  error,
  renderFileLink,
  source,
}: Props & { source: FileSource }) {
  return (
    <FileZone onAdd={onAdd} maxSize={source.maxSize}>
      <div className={styles.inside}>
        <Gallery
          taskId={taskId}
          source={source}
          pending={pending}
          onRemovePending={onRemovePending}
          onAdd={onAdd}
          hidePicker
        />
        <Attachments
          taskId={taskId}
          source={source}
          pending={pending}
          onRemovePending={onRemovePending}
          onAdd={onAdd}
          error={error}
          renderFileLink={renderFileLink}
          hidePicker
        />
      </div>
    </FileZone>
  );
}
