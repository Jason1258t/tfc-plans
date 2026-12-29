import type { Artifact } from '@/entities/artifact';
import type { Task } from '@/entities/task';

/**
 * Ссылки на картинки планов и описаний задач — чистая часть: без хранилища и сети, чтобы правило
 * «файл удаляется, только когда на него никто не ссылается» можно было проверить без игры и базы.
 */

const FILE_REF = /\(file:([A-Za-z0-9_-]+)\)/g;

/** id файлов, на которые ссылается Markdown */
export const fileRefs = (text: string) => new Set([...text.matchAll(FILE_REF)].map((m) => m[1]));

/** id файлов из одного или нескольких текстов */
export const refsOf = (texts: string | string[] | undefined): Set<string> => {
  const list = texts === undefined ? [] : Array.isArray(texts) ? texts : [texts];
  const ids = new Set<string>();
  for (const t of list) for (const id of fileRefs(t)) ids.add(id);
  return ids;
};

/** Чей текст владеет картинкой: план или описание задачи */
export interface ImageOwner {
  kind: 'plan' | 'task';
  id: string;
}

/** Файл-картинка: метаданные хранилища, нужные для правила уборки */
export interface ImageFile {
  id: string;
  createdAt: number;
  /** План, в текст которого картинку вставили */
  artifactId?: string;
  /** Задача, в описание которой картинку вставили */
  descTaskId?: string;
}

/** Документы, которые исчезают: их ссылки не считаются использованием файла */
export interface Vanishing {
  artifacts?: Iterable<string>;
  tasks?: Iterable<string>;
}

export interface ImageData {
  files: ImageFile[];
  artifacts: Artifact[];
  tasks: Task[];
}

/**
 * Ссылки на файлы во всех планах и описаниях задач. Планы и задачи читает любой игрок, поэтому список полный:
 * на файл, на который никто не ссылается, остаётся только мусор.
 * vanished — документы, которые исчезают (удалённый план в подписке ещё может висеть).
 */
export function usedFileIds(artifacts: Artifact[], tasks: Task[], vanished?: Vanishing): Set<string> {
  const skipArtifacts = new Set(vanished?.artifacts ?? []);
  const skipTasks = new Set(vanished?.tasks ?? []);
  const used = new Set<string>();
  for (const a of artifacts) {
    if (skipArtifacts.has(a.id)) continue;
    protectReferences(used, a.content);
  }
  for (const t of tasks) {
    if (skipTasks.has(t.id)) continue;
    protectReferences(used, t.description ?? '');
  }
  return used;
}

/** Файл, чей «родной» владелец (план или описание задачи) удалён: ссылка на него могла остаться в другом тексте */
function ownerGone(f: ImageFile, data: ImageData, deleted: { artifacts: Set<string>; tasks: Set<string> }): boolean {
  if (f.artifactId) return deleted.artifacts.has(f.artifactId) || !data.artifacts.some((a) => a.id === f.artifactId);
  if (f.descTaskId) return deleted.tasks.has(f.descTaskId) || !data.tasks.some((t) => t.id === f.descTaskId);
  return false;
}

export interface OrphanQuery extends ImageData {
  /** Чей текст владеет картинками (meta artifactId / descTaskId) */
  owner: ImageOwner;
  /** Документы, удалённые в этой сессии: в подписке они могут ещё висеть */
  deleted?: Vanishing;
  /** Текст, который остаётся: ссылки в нём сохраняют файл */
  keep?: string | string[];
  /** Текст, который исчезает вместе с владельцем: его ссылки — кандидаты на удаление */
  drop?: string | string[];
  /** Файлы, которые редактор видел: их можно удалить, даже если владелец другой (картинка скопирована) */
  seen?: Iterable<string>;
  /** Ещё кандидаты: файлы, которые удаляются вместе с владельцем (вложения задачи) */
  extra?: Iterable<string>;
  /** Документы, которые исчезают вместе с владельцем (планы удаляемой задачи) */
  vanished?: Vanishing;
  /** Не трогать свежие файлы (мс): ссылка могла ещё не сохраниться в чужом открытом редакторе */
  minAge?: number;
  /** Проверять и файлы, чей владелец исчез (план или задача удалены) */
  lostOwner?: boolean;
}

// Просмотр и редактор распознают также ссылки по метке, адреса в <…> и заголовки.
// При удалении учитываем даже буквальные адреса в тексте. Это только защита,
// упоминание файла само по себе не делает его кандидатом на удаление.
function protectReferences(used: Set<string>, text: string) {
  for (const match of text.matchAll(/\bfile:([A-Za-z0-9_-]+)/g)) used.add(match[1]);
}

/**
 * id файлов, на которые не осталось ссылок ни в одном плане и ни в одной задаче.
 *
 * Кандидаты: файлы владельца, файлы, которые редактор видел (seen), ссылки в исчезающем тексте (drop), extra
 * и — при lostOwner — файлы, чей владелец удалён. Файл попадает в ответ, только если на него нет ссылок
 * в остальных планах и задачах и в тексте, который остаётся (keep).
 */
export function orphanFileIds(q: OrphanQuery): string[] {
  const deleted: { artifacts: Set<string>; tasks: Set<string> } = {
    artifacts: new Set(q.deleted?.artifacts ?? []),
    tasks: new Set(q.deleted?.tasks ?? []),
  };
  const vanished: Vanishing = {
    artifacts: new Set([
      ...deleted.artifacts,
      ...(q.vanished?.artifacts ?? []),
      ...(q.owner.kind === 'plan' ? [q.owner.id] : []),
    ]),
    tasks: new Set([...deleted.tasks, ...(q.vanished?.tasks ?? []), ...(q.owner.kind === 'task' ? [q.owner.id] : [])]),
  };
  const used = usedFileIds(q.artifacts, q.tasks, vanished);
  for (const text of Array.isArray(q.keep) ? q.keep : [q.keep ?? '']) protectReferences(used, text);

  const candidates = new Set<string>();
  for (const f of q.files)
    if (q.owner.kind === 'plan' ? f.artifactId === q.owner.id : f.descTaskId === q.owner.id) candidates.add(f.id);
  for (const id of refsOf(q.drop)) candidates.add(id);
  for (const id of q.seen ?? []) candidates.add(id);
  for (const id of q.extra ?? []) candidates.add(id);
  if (q.lostOwner) for (const f of q.files) if (ownerGone(f, q, deleted)) candidates.add(f.id);

  const now = Date.now();
  return q.files
    .filter((f) => candidates.has(f.id) && !used.has(f.id) && (!q.minAge || now - f.createdAt >= q.minAge))
    .map((f) => f.id);
}
