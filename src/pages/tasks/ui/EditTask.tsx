import { BookOpen, FilePlus2, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNick } from '@/entities/user';
import { useTasks, tasksStore, type Task } from '@/entities/task';
import { useArtifacts, artifactsStore } from '@/entities/artifact';
import { uploadFile, useFiles } from '@/entities/file';
import { useItems } from '@/shared/pack-data';
import { extractResources, geminiEnabled, geminiErrorText } from '@/shared/api';
import { mergeResources } from '@/lib/resources';
import { markArtifactDeleted, markTaskDeleted, removeOrphanImages } from '@/lib/planImages';
import { timeAgo } from '@/shared/lib';
import { Button, Modal, confirmDialog } from '@/shared/ui';
import {
  Attachments,
  FilePreview,
  Gallery,
  useFileIntake,
  useStoreSource,
  useScopedTaskFiles,
  type TaskFile,
} from '@/features/task-files';
import { AttachmentPreview, isNativeAttachmentPreview } from '@/features/file-viewer';
import { TaskFields } from './TaskFields';
import styles from './TaskDialog/TaskDialog.module.css';

export function EditTask({
  taskId,
  onClose,
  onOpenArtifact,
}: {
  taskId: string;
  onClose: () => void;
  onOpenArtifact: (id: string) => void;
}) {
  const { items: tasks, loading } = useTasks();
  const { items: artifacts } = useArtifacts();
  const { items: files } = useFiles();
  const nick = useNick();
  const task = tasks.find((t) => t.id === taskId);
  const rawSource = useStoreSource(taskId);
  const { source, upload } = useScopedTaskFiles({ kind: 'task', taskId }, rawSource, !!task, nick, (file, progress) =>
    uploadFile(file, { taskId, author: nick }, progress),
  );
  const intake = useFileIntake({ taskId, author: nick, upload });
  /** Файл вложения, открытый в превью (Markdown в оверлее) */
  const [previewFile, setPreviewFile] = useState<TaskFile | null>(null);
  const items = useItems();
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  if (!task) {
    return (
      <Modal onClose={onClose} title="Задача" narrow>
        <div className="empty">{loading ? 'Загрузка…' : 'Задача не найдена — возможно, её уже удалили.'}</div>
      </Modal>
    );
  }

  const linked = artifacts.filter((a) => a.taskId === task.id).sort((a, b) => b.updatedAt - a.updatedAt);
  const update = (patch: Partial<Task>) => tasksStore.update(task.id, patch);

  const createDoc = async () => {
    const id = await artifactsStore.add({
      title: `План: ${task.title}`,
      content: '',
      taskId: task.id,
      author: nick,
      updatedBy: nick,
    });
    onOpenArtifact(id);
    onClose();
  };

  const remove = async () => {
    const taskFiles = files.filter((f) => f.taskId === task.id);
    const extras = [
      linked.length && `${linked.length} план(ов)`,
      taskFiles.length && `${taskFiles.length} файл(ов)`,
    ].filter(Boolean);
    const extra = extras.length ? ` вместе с ${extras.join(' и ')}` : '';
    if (
      !(await confirmDialog({
        title: 'Удалить задачу?',
        text: `«${task.title}»${extra}. Это нельзя отменить.`,
        confirmText: 'Удалить',
        danger: true,
      }))
    )
      return;
    if (linked.length) {
      await artifactsStore.remove(linked.map((a) => a.id));
      linked.forEach((a) => markArtifactDeleted(a.id));
    }
    // Файлы задачи уходят вместе с ней — но только если на них не осталось ссылок в планах и задачах:
    // картинка, скопированная в другой план, живёт, пока на неё ссылаются
    removeOrphanImages(
      { kind: 'task', id: task.id },
      { files, artifacts, tasks },
      {
        drop: [task.description ?? '', ...linked.map((a) => a.content)],
        extra: taskFiles.map((f) => f.id),
        vanished: { artifacts: linked.map((a) => a.id), tasks: [task.id] },
      },
    );
    await tasksStore.remove(task.id);
    markTaskDeleted(task.id);
    onClose();
  };

  const aiResources = async () => {
    setAiBusy(true);
    setAiError(null);
    try {
      const source = [task.title, task.description, ...linked.map((a) => a.content)].join('\n\n');
      const found = await extractResources(source);
      if (!found.length) setAiError('Gemini не нашёл ресурсов в описании и документах');
      else await update({ checklist: mergeResources(task.checklist, found, items) });
    } catch (e) {
      setAiError(geminiErrorText(e));
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      label="Задача"
      footer={
        <>
          <span className="faint small grow">
            {task.author} · создано {timeAgo(task.createdAt)} · изменено {timeAgo(task.updatedAt)}
          </span>
          <Button
            variant="ghost"
            icon
            className={styles.dangerGhost}
            onClick={remove}
            aria-label="Удалить задачу"
            title="Удалить"
          >
            <Trash2 size={16} />
          </Button>
          <Button variant="primary" onClick={onClose}>
            Готово
          </Button>
        </>
      }
    >
      <div className={styles.taskForm}>
        <TaskFields
          key={task.id}
          value={task}
          taskId={task.id}
          live
          onPatch={update}
          checklistExtra={
            geminiEnabled && (
              <Button variant="ai" size="sm" onClick={aiResources} disabled={aiBusy}>
                <Sparkles size={14} />
                {aiBusy ? 'Ищу…' : 'Ресурсы из текста'}
              </Button>
            )
          }
          checklistError={aiError}
          gallery={<Gallery taskId={task.id} onAdd={intake.add} />}
          belowDescription={
            <>
              <section>
                <div className={styles.tfSectionHead}>
                  <h3>Планы</h3>
                  <Button size="sm" onClick={createDoc}>
                    <FilePlus2 size={14} />
                    Новый план
                  </Button>
                </div>
                {linked.length ? (
                  <ul className={styles.docLinks}>
                    {linked.map((a) => (
                      <li key={a.id}>
                        <button
                          className={styles.docLink}
                          onClick={() => {
                            onOpenArtifact(a.id);
                            onClose();
                          }}
                        >
                          <BookOpen size={16} className="faint" />
                          <span className="grow">{a.title || 'Без названия'}</span>
                          <span className="faint small">
                            {a.updatedBy} · {timeAgo(a.updatedAt)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="faint small">
                    Для сложных планов — отдельный Markdown-документ с агентом Gemini. Откроется справа от списка.
                  </div>
                )}
              </section>

              <section>
                <div className={styles.tfSectionHead}>
                  <h3>Файлы</h3>
                </div>
                <Attachments
                  taskId={task.id}
                  source={source}
                  onAdd={intake.add}
                  error={intake.error}
                  renderFileLink={(file) => {
                    if (/\.(md|markdown)$/i.test(file.name) || isNativeAttachmentPreview(file)) {
                      return (
                        <span
                          className={styles.mdLink}
                          onClick={() => setPreviewFile(file)}
                          title="Открыть в просмотре"
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => e.key === 'Enter' && setPreviewFile(file)}
                        >
                          {file.name}
                        </span>
                      );
                    }
                    return null;
                  }}
                />
                {previewFile &&
                  (isNativeAttachmentPreview(previewFile) ? (
                    <AttachmentPreview
                      file={previewFile}
                      url={source.url}
                      download={source.download}
                      onClose={() => setPreviewFile(null)}
                    />
                  ) : (
                    <FilePreview
                      file={previewFile}
                      source={source}
                      onClose={() => setPreviewFile(null)}
                      renderNative={(linked, onBack) =>
                        isNativeAttachmentPreview(linked) ? (
                          <AttachmentPreview
                            file={linked}
                            url={source.url}
                            download={source.download}
                            onClose={onBack}
                          />
                        ) : null
                      }
                    />
                  ))}
              </section>
            </>
          }
        />
      </div>
    </Modal>
  );
}
