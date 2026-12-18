/** Просмотр ZIP-архива: дерево записей, превью, галерея изображений, скачивание.
 *
 * Импортирует только shared/ui и entidades/file — слой features не заходит в pages/.
 */
import { Download, Folder, Image, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatSize } from '@/entities/file';
import { cx } from '@/shared/lib';
import { Button } from '@/shared/ui/Button';
import { ErrorBox } from '@/shared/ui/ErrorBox';
import { Search } from '@/shared/ui/Search';
import { Tag } from '@/shared/ui/Tag';
import { listEntries, previewFor, readEntry } from '../index';
import type { FileEntry, PreviewKind } from '../index';
import { FileView } from '../FileView';
import { previewNeedsBytes } from '../preview';
import styles from './ArchiveView.module.css';

/** Props ArchiveView. */
export interface ArchiveViewProps {
  /** Имя архива (для заголовка и имени скачиваемого файла). */
  archiveName: string;
  /** Имя исходного файла для явного скачивания, если заголовок короче. */
  downloadName?: string;
  /** Байты архива. */
  data: Uint8Array;
  /** Скачать весь архив. */
  onDownloadArchive?: () => void;
  /** Скачать одну запись архива. */
  onEntryDownload?: (entry: FileEntry) => void;
}

/** Узел дерева: папка или файл. */
type TreeNode =
  { kind: 'dir'; name: string; path: string; children: TreeNode[]; open: boolean } | { kind: 'file'; entry: FileEntry };

/** Разбить путь записи на сегменты папок. */
function dirSegments(path: string): string[] {
  return path.split('/').slice(0, -1).filter(Boolean);
}

/** Построить дерево записей по относительным путям. */
function buildTree(entries: FileEntry[]): TreeNode[] {
  const roots: TreeNode[] = [];
  for (const entry of entries) {
    const segs = dirSegments(entry.path);
    let level = roots;
    let prefix = '';
    for (const seg of segs) {
      prefix = prefix ? prefix + '/' + seg : seg;
      let node = level.find((n): n is Extract<TreeNode, { kind: 'dir' }> => n.kind === 'dir' && n.name === seg);
      if (!node) {
        node = { kind: 'dir', name: seg, path: prefix, children: [], open: true };
        level.push(node);
      }
      level = node.children;
    }
    level.push({ kind: 'file', entry });
  }
  return roots;
}

/** Прямые потомки узла по текущему пути (файлы и папки), отфильтрованные по поиску. */
function directChildren(roots: TreeNode[], currentPath: string[], filter: string): TreeNode[] {
  let level: TreeNode[] = roots;
  for (const seg of currentPath) {
    const node = level.find((n): n is Extract<TreeNode, { kind: 'dir' }> => n.kind === 'dir' && n.name === seg);
    if (!node) return [];
    level = node.children;
  }
  const f = filter.toLowerCase();
  return level.filter((n) => {
    const nm = n.kind === 'dir' ? n.name : n.entry.name;
    return !f || nm.toLowerCase().includes(f);
  });
}

/** Все файлы архива, удовлетворяющие фильтру (для галереи изображений). */
function allFiles(roots: TreeNode[], filter: string): FileEntry[] {
  const out: FileEntry[] = [];
  const f = filter.toLowerCase();
  const walk = (nodes: TreeNode[]) => {
    for (const n of nodes) {
      if (n.kind === 'file') {
        if (!f || n.entry.name.toLowerCase().includes(f) || n.entry.path.toLowerCase().includes(f)) {
          out.push(n.entry);
        }
      } else {
        walk(n.children);
      }
    }
  };
  walk(roots);
  return out;
}

function kindLabel(kind: PreviewKind): string {
  switch (kind) {
    case 'image':
      return 'Изображение';
    case 'text':
      return 'Текст';
    case 'markdown':
      return 'Markdown';
    case 'archive':
      return 'Вложенный архив';
    case 'pdf':
      return 'PDF';
    case 'docx':
      return 'DOCX';
    case 'binary':
      return 'Бинарный файл';
    case 'unsupported':
      return 'Не поддерживается';
  }
}

/** TreeChildren — чистый компонент, замыкается на data/onEntryDownload извне. */
interface TreeChildrenProps {
  nodes: TreeNode[];
  dirPath: string[];
  openDirs: Set<string>;
  onToggleDir: (path: string[]) => void;
  onSelectFile: (entry: FileEntry) => void;
  selected: FileEntry | null;
}

function TreeChildren({ nodes, dirPath, openDirs, onToggleDir, onSelectFile, selected }: TreeChildrenProps): ReactNode {
  return (
    <ul className={styles.treeList}>
      {nodes.map((n) => {
        if (n.kind === 'dir') {
          const key = n.path;
          const isOpen = openDirs.has(key);
          const childPath = [...dirPath, n.name];
          return (
            <li key={key} className={styles.treeItem}>
              <button
                type="button"
                className={styles.treeToggle}
                onClick={() => onToggleDir(childPath)}
                aria-expanded={isOpen}
                aria-label={isOpen ? 'Закрыть ' + n.name : 'Открыть ' + n.name}
              >
                {isOpen ? '▾' : '▸'}
              </button>
              <span className={styles.treeLabel} title={n.path}>
                <Folder size={14} /> {n.name}
              </span>
              {isOpen && (
                <TreeChildren
                  nodes={n.children}
                  dirPath={childPath}
                  openDirs={openDirs}
                  onToggleDir={onToggleDir}
                  onSelectFile={onSelectFile}
                  selected={selected}
                />
              )}
            </li>
          );
        }
        return (
          <li key={n.entry.index} className={styles.treeItem}>
            <button
              type="button"
              className={cx(styles.treeEntry, selected?.index === n.entry.index && styles.treeEntryActive)}
              onClick={() => onSelectFile(n.entry)}
              title={n.entry.path}
            >
              <Image size={12} /> {n.entry.name}
              <Tag>{formatSize(n.entry.size)}</Tag>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const EMPTY_BYTES = new Uint8Array(0);

/** Готовим данные только для выбранного поддержанного файла, не всего архива. */
function ArchiveEntryPreview({
  archive,
  entry,
  onDownload,
}: {
  archive: Uint8Array;
  entry: FileEntry;
  onDownload: () => void;
}) {
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [error, setError] = useState<string | null>(null);
  const needsBytes = previewNeedsBytes(previewFor(entry), entry.size);

  useEffect(() => {
    if (!needsBytes) return;
    const controller = new AbortController();
    void readEntry(archive, entry, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setBytes(data);
      },
      (reason: unknown) => {
        if (!controller.signal.aborted)
          setError(reason instanceof Error ? reason.message : 'Не удалось прочитать запись архива.');
      },
    );
    return () => controller.abort();
  }, [archive, entry, needsBytes]);

  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (needsBytes && !bytes) return <p role="status">Загрузка записи архива…</p>;
  return (
    <FileView
      data={bytes ?? EMPTY_BYTES}
      name={entry.name}
      type={entry.type}
      size={entry.size}
      onDownload={onDownload}
    />
  );
}

export function ArchiveView({
  archiveName,
  downloadName = archiveName,
  data,
  onDownloadArchive,
  onEntryDownload,
}: ArchiveViewProps) {
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentPath, setCurrentPath] = useState<string[]>([]);
  const [openDirs, setOpenDirs] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<FileEntry | null>(null);
  const [downloading, setDownloading] = useState<FileEntry | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    void listEntries(data, { signal: ctrl.signal })
      .then((list) => {
        if (alive && !ctrl.signal.aborted) {
          setEntries(list);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (alive && !ctrl.signal.aborted) {
          setError(e instanceof Error ? 'Не удалось открыть ZIP: ' + e.message : 'Не удалось открыть ZIP.');
          setLoading(false);
        }
      });
    return () => {
      alive = false;
      if (!ctrl.signal.aborted) ctrl.abort();
    };
  }, [data]);

  const tree = useMemo(() => buildTree(entries), [entries]);

  const children = useMemo(() => directChildren(tree, currentPath, filter), [tree, currentPath, filter]);

  const toggleDir = (path: string[]) => {
    setOpenDirs((prev) => {
      const next = new Set(prev);
      const key = path.join('/');
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const goTo = (path: string[]) => {
    setCurrentPath(path);
  };

  const imageEntries = useMemo(() => allFiles(tree, filter).filter((e) => previewFor(e) === 'image'), [tree, filter]);

  const downloadEntry = async (entry: FileEntry) => {
    if (downloading && downloading.index === entry.index) return;
    setDownloading(entry);
    try {
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const bytes = await readEntry(data, entry, { signal: ctrl.signal });
      const blob = new Blob([bytes as unknown as BlobPart], { type: entry.type });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = entry.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onEntryDownload?.(entry);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось скачать файл.');
    } finally {
      if (!abortRef.current?.signal.aborted) setDownloading(null);
    }
  };

  const downloadArchive = () => {
    const blob = new Blob([data as unknown as BlobPart], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onDownloadArchive?.();
  };

  const cancel = () => {
    if (abortRef.current) abortRef.current.abort();
    setDownloading(null);
  };

  const crumbs = useMemo(() => {
    const out: { label: string; path: string[] }[] = [];
    let p: string[] = [];
    for (const seg of currentPath) {
      p = p.concat(seg);
      out.push({ label: seg, path: p });
    }
    return out;
  }, [currentPath]);

  if (loading) return <span className={styles.loading}>Загрузка архива…</span>;
  if (error)
    return (
      <div>
        <ErrorBox className={styles.error}>{error}</ErrorBox>
        <Button size="sm" onClick={downloadArchive}>
          Скачать архив
        </Button>
      </div>
    );

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <h1 className={styles.title}>{archiveName}</h1>
        <div className={styles.actions}>
          <Button
            variant="ghost"
            size="sm"
            icon
            onClick={downloadArchive}
            disabled={!!downloading}
            aria-label="Скачать архив"
          >
            <Download size={16} />
          </Button>
          {downloading && (
            <Button variant="ghost" size="sm" icon onClick={cancel} aria-label="Отменить">
              <X size={16} />
            </Button>
          )}
        </div>
      </header>

      <div className={styles.toolbar}>
        <Search className={styles.search}>
          <input
            className={styles.searchInput}
            placeholder="Поиск по путям записей…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </Search>
      </div>

      <div className={styles.body}>
        <aside className={styles.tree}>
          <nav className={styles.crumbNav}>
            <Button variant="ghost" size="sm" icon onClick={() => goTo([])} disabled={currentPath.length === 0}>
              <X size={14} />
            </Button>
            {crumbs.map(({ label, path }, i) => (
              <span key={i} className={styles.crumb}>
                {i > 0 && <span className={styles.crumbSep}>/</span>}
                <Button variant="ghost" size="sm" onClick={() => goTo(path)} aria-label={'Перейти в ' + label}>
                  {label}
                </Button>
              </span>
            ))}
          </nav>
          <TreeChildren
            nodes={children}
            dirPath={currentPath}
            openDirs={openDirs}
            onToggleDir={toggleDir}
            onSelectFile={setSelected}
            selected={selected}
          />
        </aside>

        <main className={styles.previewPane}>
          {selected ? (
            <div className={styles.previewCard}>
              <header className={styles.previewHead}>
                <h2 className={styles.previewTitle} title={selected.path}>
                  {selected.name}
                </h2>
                <span className={styles.previewMeta}>
                  {kindLabel(previewFor(selected))} · {formatSize(selected.size)}
                </span>
                <div className={styles.previewActions}>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon
                    onClick={() => void downloadEntry(selected)}
                    disabled={downloading?.index === selected.index}
                    aria-label={'Скачать ' + selected.name}
                  >
                    <Download size={16} />
                  </Button>
                  <Button variant="ghost" size="sm" icon onClick={() => setSelected(null)} aria-label="Закрыть превью">
                    <X size={16} />
                  </Button>
                </div>
              </header>
              <div className={styles.previewContent}>
                <ArchiveEntryPreview
                  key={selected.index}
                  archive={data}
                  entry={selected}
                  onDownload={() => void downloadEntry(selected)}
                />
              </div>
            </div>
          ) : (
            <div className={styles.gallery}>
              {imageEntries.length === 0 ? (
                <div className={styles.empty}>Нет изображений в архиве.</div>
              ) : (
                <div className={styles.galleryGrid}>
                  {imageEntries.map((entry) => (
                    <button
                      key={entry.index}
                      type="button"
                      className={styles.gThumb}
                      onClick={() => setSelected(entry)}
                      title={entry.path}
                      aria-label={'Открыть ' + entry.name}
                    >
                      <span className={styles.gPlaceholder}>
                        <Image size={20} />
                      </span>
                      <span className={styles.gName} title={entry.name}>
                        {entry.name}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
