import type { FileRecord } from '@tfc/core/fileCloud';
import { LayoutList, FileText, Image, Archive, Search } from 'lucide-react';
import { type ReactElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { MemoryStorageAdapter } from '../storage';
import { FileCard } from './FileCard';

type FileType = 'all' | 'md' | 'txt' | 'image' | 'zip';

const TYPE_LABEL: Record<FileType, string> = {
  all: 'Все файлы',
  md: 'Markdown',
  txt: 'Текст',
  image: 'Изображения',
  zip: 'ZIP-архивы',
};

const TYPE_ICON: Record<FileType, ReactElement> = {
  all: <LayoutList size={16} />,
  md: <FileText size={16} />,
  txt: <FileText size={16} />,
  image: <Image size={16} />,
  zip: <Archive size={16} />,
};

interface FileListProps {
  adapter: MemoryStorageAdapter;
  onPreview: (record: FileRecord) => void;
}

/** Список файлов с поиском, фильтром по типу и действиями над каждым файлом. */
export function FileList({ adapter, onPreview }: FileListProps) {
  const [files, setFiles] = useState<FileRecord[]>([]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<FileType>('all');
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const list = await adapter.list();
    setFiles(list);
  }, [adapter]);

  // Загрузка списка при старте компонента (внешний источник — адаптер хранилища)
  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    let result = files;
    if (query) {
      const q = query.toLowerCase();
      result = result.filter((f) => f.name.toLowerCase().includes(q));
    }
    if (typeFilter !== 'all') {
      result = result.filter((f) => {
        const ext = f.name.slice(f.name.lastIndexOf('.')).toLowerCase();
        if (typeFilter === 'md') return ext === '.md' || ext === '.markdown';
        if (typeFilter === 'txt') return ext === '.txt';
        if (typeFilter === 'image') return f.type.startsWith('image/') || ext === '.svg';
        if (typeFilter === 'zip') return ext === '.zip';
        return true;
      });
    }
    return result.sort((a, b) => b.createdAt - a.createdAt);
  }, [files, query, typeFilter]);

  const handleDownload = async (record: FileRecord) => {
    await adapter.download(record.id);
  };

  const handleRemove = async (record: FileRecord) => {
    await adapter.remove(record.id);
    await load();
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files;
    if (!dropped.length) return;
    setUploading(true);
    for (const f of [...dropped]) {
      try {
        await adapter.upload(f, { name: f.name, type: f.type });
        toast.success('«' + f.name + '» загружен');
      } catch (err) {
        toast.error('Не удалось загрузить «' + f.name + '»: ' + (err instanceof Error ? err.message : err));
      }
    }
    setUploading(false);
    await load();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, height: '100%' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Файловое облако</h1>
        <span style={{ fontSize: 12, color: '#6b7280', padding: '2px 8px', borderRadius: 10, background: '#f3f4f6' }}>
          {adapter.canRead() ? '✓ чтение' : '✗ чтение'} ·{adapter.canWrite() ? '✓ запись' : '✗ запись'} ·
          {adapter.canDelete() ? '✓ удаление' : '✗ удаление'}
        </span>
      </header>

      <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
          <Search
            size={14}
            style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af' }}
          />
          <input
            ref={inputRef}
            type="text"
            placeholder="Поиск по имени файла…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 10px 8px 32px',
              border: '1px solid #e5e7eb',
              borderRadius: 6,
              fontSize: 14,
            }}
          />
        </div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {(['all', 'md', 'txt', 'image', 'zip'] as FileType[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              style={{
                padding: '6px 10px',
                border: '1px solid #e5e7eb',
                borderRadius: 6,
                background: typeFilter === t ? '#3b82f6' : '#fff',
                color: typeFilter === t ? '#fff' : '#374151',
                fontSize: 12,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              {TYPE_ICON[t]} {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      </div>

      <div
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => e.preventDefault()}
        onDrop={handleDrop}
        style={{
          border: '2px dashed #e5e7eb',
          borderRadius: 8,
          padding: 20,
          textAlign: 'center',
          color: '#6b7280',
        }}
      >
        <p style={{ margin: 0, marginBottom: 6 }}>
          {adapter.canWrite() ? 'Перетащите файлы сюда или нажмите «Выбрать»' : 'Загрузка отключена (нет права записи)'}
        </p>
        {adapter.canWrite() ? (
          <label style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span>📎</span> Выбрать файлы
            <input
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const fs = e.target.files;
                if (!fs?.length) return;
                setUploading(true);
                Promise.all([...fs].map((f) => adapter.upload(f, { name: f.name, type: f.type }))).then(() => {
                  setUploading(false);
                  load();
                });
              }}
            />
          </label>
        ) : null}
      </div>

      {uploading && <div style={{ fontSize: 12, color: '#6b7280', textAlign: 'center' }}>Загрузка…</div>}

      <div style={{ flex: 1, overflow: 'auto', border: '1px solid #e5e7eb', borderRadius: 8 }}>
        {filtered.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', color: '#9ca3af' }}>
            Файлов не найдено{query ? ' по запросу "' + query + '"' : ''}.
          </div>
        ) : (
          <div style={{ padding: 8 }}>
            {filtered.map((record) => (
              <FileCard
                key={record.id}
                record={record}
                onPreview={onPreview}
                onDownload={handleDownload}
                onRemove={handleRemove}
                rights={{ read: adapter.canRead(), write: adapter.canWrite(), delete: adapter.canDelete() }}
              />
            ))}
          </div>
        )}
      </div>

      <div style={{ marginTop: 8, fontSize: 11, color: '#6b7280' }}>
        {filtered.length} из {files.length} файлов
      </div>
    </div>
  );
}
