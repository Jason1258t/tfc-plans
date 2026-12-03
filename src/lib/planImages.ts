import type { FileMeta } from '@/entities/file';
import { fileUrl, removeFile, uploadFile } from '@/entities/file';
import { isImage, prepareFile, validateFiles } from './uploads';
import { orphanFileIds, type ImageOwner, type OrphanQuery } from './planImageRefs';

export { fileRefs } from './planImageRefs';
export type { ImageOwner } from './planImageRefs';

/**
 * Картинки в Markdown планов и описаний задач: `![подпись](file:<id>)` — файл из хранилища (firestore-files, как
 * вложения задач), обычная ссылка `![](https://…)` тоже показывается. Пока файл грузится, в тексте стоит
 * `![…](uploading:<ключ>)`. Картинка помнит, чей текст ею владеет (meta artifactId / descTaskId) — это её
 * «родной» владелец, но удаляется файл, только когда ссылок на него не осталось ни в одном плане и ни в одной
 * задаче: скопированная в другой текст картинка живёт, пока на неё ссылаются.
 */
export const FILE_SCHEME = 'file:';
export const UPLOADING_SCHEME = 'uploading:';

const ownerMeta = (o: ImageOwner) => (o.kind === 'plan' ? { artifactId: o.id } : { descTaskId: o.id });

/** Адрес для <img>: файл из хранилища — object URL, остальное как есть */
export const imageSrc = (src: string): Promise<string> =>
  src.startsWith(FILE_SCHEME) ? fileUrl(src.slice(FILE_SCHEME.length)) : Promise.resolve(src);

/** Подпись по имени файла: без расширения, без скобок, ломающих Markdown */
const caption = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '');

/**
 * Сжимает (WebP, стороны до 2560 px) и загружает картинки; возвращает Markdown для вставки.
 * Не картинки и слишком большие файлы пропускает — их список в `error`.
 * taskId — картинка видна и во вложениях задачи.
 */
export async function uploadImages(
  files: File[],
  opts: { taskId: string | null; author: string; owner: ImageOwner },
): Promise<{ markdown: string; error: string | null; ids: string[] }> {
  const images = files.filter(isImage);
  const skipped = files.length - images.length;
  const prepared = await Promise.all(images.map(prepareFile));
  const { ok, error } = validateFiles(prepared);
  const parts: string[] = [];
  const ids: string[] = [];
  for (const f of ok) {
    const id = await uploadFile(f, { taskId: opts.taskId, author: opts.author, ...ownerMeta(opts.owner) });
    ids.push(id);
    parts.push(`![${caption(f.name)}](${FILE_SCHEME}${id})`);
  }
  const notImages = skipped ? `не картинки пропущены: ${skipped}` : null;
  return { markdown: parts.join('\n'), error: [error, notImages].filter(Boolean).join('; ') || null, ids };
}

// ---------------------------------------------------------------- уборка: картинки без ссылок не копятся в базе

/**
 * Документы, удалённые в этой сессии: подписка может ещё показывать их, а ссылка из удалённого документа
 * использованием файла уже не считается.
 */
const deletedArtifacts = new Set<string>();
const deletedTasks = new Set<string>();

/** План удалён — помним, чтобы его ссылки не держали картинку */
export const markArtifactDeleted = (id: string) => void deletedArtifacts.add(id);

/** Задача удалена — то же */
export const markTaskDeleted = (id: string) => void deletedTasks.add(id);

/**
 * Удаляет файлы, на которые больше нет ссылок ни в одном плане и ни в одной задаче.
 *
 * Правило и его параметры — в `planImageRefs` (чистая часть); здесь только удаление из хранилища.
 */
export function removeOrphanImages(
  owner: ImageOwner,
  data: { files: FileMeta[]; artifacts: OrphanQuery['artifacts']; tasks: OrphanQuery['tasks'] },
  opts: Omit<OrphanQuery, 'owner' | 'files' | 'artifacts' | 'tasks' | 'deleted'> = {},
): string[] {
  const ids = orphanFileIds({
    ...opts,
    owner,
    files: data.files,
    artifacts: data.artifacts,
    tasks: data.tasks,
    deleted: { artifacts: deletedArtifacts, tasks: deletedTasks },
  });
  // Без ожидания: закрытие редактора не должно ждать сети; не удалось — уберётся при следующем открытии
  for (const id of ids) {
    try {
      void removeFile(id).catch(() => {});
    } catch {
      /* нет прав на удаление — уберётся при следующем открытии */
    }
  }
  return ids;
}
