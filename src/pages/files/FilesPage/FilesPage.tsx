import { Download, Search as SearchIcon, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { FileBadge, FileKindDot } from '../../../components/FileBadge';
import { useNick } from '@/entities/user';
import { useFiles } from '@/entities/file';
import { useTasks } from '@/entities/task';
import { schematicsStore } from '@/entities/schematic';
import {
  downloadFile,
  fileBlob,
  filesEnabled,
  formatSize,
  MAX_FILE_SIZE,
  removeFile,
  uploadFile,
  type FileMeta,
} from '@/entities/file';
import { FILE_KINDS, fileKind, type FileKind } from '../../../lib/fileKinds';
import { prepareFile, validateFiles } from '../../../lib/uploads';
import { auth } from '@/shared/api';
import { cx, timeAgo } from '@/shared/lib';
import { readCurrentFile, resolveInventoryFile } from '@/features/task-files';
import type { SavedSchematic } from '@/entities/schematic';
import { Search, Segmented, Button, ErrorBox, Modal, confirmDialog } from '@/shared/ui';
import { ArchiveView, FileView } from '@/features/file-viewer';
import styles from './FilesPage.module.css';

function currentInventoryFile(file: FileMeta, principal = auth?.currentUser?.uid ?? null) {
  const { items, error } = useFiles.getState();
  return resolveInventoryFile(
    items,
    file,
    (row) => !error && !row.report?.kind && (!auth || (principal !== null && auth.currentUser?.uid === principal)),
  );
}
const downloadInventoryFile = (file: FileMeta) => downloadFile(currentInventoryFile(file));

const KINDS: { id: FileKind | 'all'; label: string }[] = [{ id: 'all', label: 'Все' }, ...FILE_KINDS];

/** Всё файловое хранилище сайта: вложения задач, исходники библиотеки схем, файлы без привязки */
export function FilesPage() {
  const { items: files } = useFiles();
  const { items: tasks, loading } = useTasks();
  const nick = useNick();
  const [schematics, setSchematics] = useState<SavedSchematic[]>([]);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<FileKind | 'all'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<{ name: string; progress: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [viewingFile, setViewingFile] = useState<{
    file: FileMeta;
    data: Uint8Array;
    loading: boolean;
    error: string | null;
  } | null>(null);
  const [params] = useSearchParams();
  const legacyReport = params.has('report') || ['crash', 'log'].includes(params.get('section') ?? '');
  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  useEffect(() => schematicsStore.subscribe(setSchematics), []);

  const rows = useMemo(() => {
    const schemByFile = new Map(schematics.map((s) => [s.fileId, s]));
    return files
      .filter((f) => !f.report?.kind)
      .map((f) => {
        const task = f.taskId ? taskById.get(f.taskId) : undefined;
        const schematic = schemByFile.get(f.id);
        return {
          file: f,
          kind: fileKind(f),
          task,
          schematic,
          hay: `${f.name}\n${f.author}\n${task?.title ?? ''}\n${schematic?.name ?? ''}`.toLowerCase(),
        };
      })
      .sort((a, b) => b.file.createdAt - a.file.createdAt);
  }, [files, taskById, schematics]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((r) => (kind === 'all' || r.kind === kind) && words.every((w) => r.hay.includes(w)));
  const total = rows.reduce((n, r) => n + r.file.size, 0);

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  };

  const askRemove = async (f: FileMeta) => {
    const principal = auth?.currentUser?.uid ?? null;
    const ok = await confirmDialog({
      title: 'Удалить файл?',
      text: `«${f.name}»`,
      confirmText: 'Удалить',
      danger: true,
    });
    if (ok) await run(f.id, async () => removeFile(currentInventoryFile(f, principal)));
  };

  const openFile = useCallback(async (f: FileMeta) => {
    const principal = auth?.currentUser?.uid ?? null;
    const pending = { file: f, data: new Uint8Array(0), loading: true, error: null };
    setViewingFile(pending);
    try {
      const bytes = await readCurrentFile(
        () => currentInventoryFile(f, principal),
        async (current) => new Uint8Array(await (await fileBlob(current)).arrayBuffer()),
      );
      setViewingFile((prev) => (prev === pending ? { ...pending, data: bytes, loading: false } : prev));
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      setViewingFile((prev) => (prev === pending ? { ...pending, loading: false, error } : prev));
    }
  }, []);

  const add = async (picked: File[]) => {
    const { ok, error: sizeError } = validateFiles(picked);
    setError(sizeError);
    for (const raw of ok) {
      try {
        const file = await prepareFile(raw);
        setUploading({ name: file.name, progress: 0 });
        await uploadFile(file, { taskId: null, author: nick }, (progress) =>
          setUploading({ name: file.name, progress }),
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    }
    setUploading(null);
  };

  if (legacyReport) return <Navigate replace to={`/dev?${params.toString()}`} />;

  if (!filesEnabled)
    return (
      <main className={styles.filesPage}>
        <h1>Документы</h1>
        <div className="empty">Хранилище файлов доступно, когда подключён Firebase.</div>
      </main>
    );

  return (
    <>
      <main className={styles.filesPage}>
        <div className={styles.filesHead}>
          <div className="grow">
            <h1>Документы</h1>
            <p className="faint small">
              Всё, что лежит в хранилище сайта: вложения задач, исходники библиотеки схем, файлы без привязки.
              {rows.length > 0 && ` Всего ${rows.length}, ${formatSize(total)}.`}
            </p>
          </div>
          <Button variant="primary" onClick={() => inputRef.current?.click()} disabled={Boolean(uploading)}>
            <Upload size={16} />
            Загрузить
          </Button>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              const picked = [...(e.target.files ?? [])];
              e.target.value = '';
              if (picked.length) add(picked);
            }}
          />
        </div>

        {uploading && (
          <p className={cx(styles.filesUploading, 'small')}>
            Загружаю «{uploading.name}» — {Math.round(uploading.progress * 100)}%
          </p>
        )}
        {error && <ErrorBox>{error}</ErrorBox>}

        <>
          <div className={styles.filesBar} role="search" aria-label="Поиск и фильтр файлов">
            <Search className={styles.filesSearch}>
              <SearchIcon size={15} className="faint" />
              <input
                autoFocus
                placeholder="Имя файла, автор, задача или схема"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Поиск по файлам"
              />
            </Search>
            <Segmented
              className={styles.filesSeg}
              value={kind}
              onChange={setKind}
              options={KINDS.flatMap((k) => {
                const count = k.id === 'all' ? rows.length : rows.filter((r) => r.kind === k.id).length;
                // Виды, которых в хранилище нет, не показываем — кроме выбранного
                if (!count && k.id !== 'all' && k.id !== kind) return [];
                return [
                  {
                    value: k.id,
                    label: k.label,
                    count,
                    icon: k.id !== 'all' ? <FileKindDot kind={k.id} /> : undefined,
                  },
                ];
              })}
            />
          </div>

          {loading ? (
            <div className="empty">Загрузка…</div>
          ) : shown.length === 0 ? (
            <div className="empty">{rows.length ? 'Ничего не найдено' : 'Файлов пока нет'}</div>
          ) : (
            <ul className={styles.filesList}>
              {shown.map(({ file: f, task, schematic }) => (
                <li key={f.id} className={styles.filesRow}>
                  <FileBadge
                    className={styles.fileBadge}
                    name={f.name}
                    type={f.type}
                    onOpen={() => void openFile(f)}
                    disabled={busyId === f.id || Boolean(viewingFile)}
                  >
                    {formatSize(f.size)} · {f.author}, {timeAgo(f.createdAt)} ·{' '}
                    {schematic ? (
                      <Link to="/schematics">библиотека схем: {schematic.name}</Link>
                    ) : task ? (
                      <Link to={`/tasks?task=${task.id}`}>↳ {task.title}</Link>
                    ) : f.taskId ? (
                      'задача удалена'
                    ) : (
                      'без привязки'
                    )}
                  </FileBadge>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon
                    onClick={() => run(f.id, async () => downloadInventoryFile(f))}
                    disabled={busyId === f.id}
                    aria-label={`Скачать ${f.name}`}
                    title="Скачать"
                  >
                    <Download size={15} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon
                    onClick={() => void askRemove(f)}
                    disabled={busyId === f.id || Boolean(schematic)}
                    aria-label={`Удалить ${f.name}`}
                    title={schematic ? 'Исходник схемы — удаляется вместе со схемой в библиотеке' : 'Удалить'}
                  >
                    <Trash2 size={15} />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <p className={cx('faint', 'small', styles.filesNote)}>Один файл — до {formatSize(MAX_FILE_SIZE)}.</p>
        </>
      </main>
      {viewingFile && (
        <Modal onClose={() => setViewingFile(null)} title={`Просмотр: ${viewingFile.file.name}`} wide>
          {viewingFile.loading ? (
            <p className="faint small">Загрузка файла…</p>
          ) : viewingFile.error ? (
            <div style={{ padding: 24 }}>
              <ErrorBox>{viewingFile.error}</ErrorBox>
              <Button variant="ghost" onClick={() => void openFile(viewingFile.file)}>
                Повторить
              </Button>
              <Button
                variant="ghost"
                onClick={() => run(viewingFile.file.id, async () => downloadInventoryFile(viewingFile.file))}
              >
                Скачать
              </Button>
            </div>
          ) : /\.zip$/i.test(viewingFile.file.name) ? (
            <ArchiveView archiveName={viewingFile.file.name} data={viewingFile.data} />
          ) : (
            <FileView
              data={viewingFile.data}
              name={viewingFile.file.name}
              type={viewingFile.file.type}
              size={viewingFile.file.size}
              onDownload={() => run(viewingFile.file.id, async () => downloadInventoryFile(viewingFile.file))}
            />
          )}
        </Modal>
      )}
    </>
  );
}
