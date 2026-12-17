import { type FileRecord } from '@tfc/core/fileCloud';
import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, Image, LayoutList, Settings, Zap } from 'lucide-react';
import { MemoryStorageAdapter, SyntheticFile } from './storage';
import { FileList } from './components/FileList';
import { MarkdownPreview } from './components/MarkdownPreview';
import { ZipPreview } from './components/ZipPreview';
import { Gallery } from './components/Gallery';

type View = 'files' | 'gallery' | 'about';

interface GalleryImage {
  id: string;
  name: string;
  url: string;
}

/** Корень демо файлового облака: загрузка синтетических файлов, навигация, превью. */
export function App() {
  const [adapter, setAdapter] = useState<MemoryStorageAdapter | null>(null);
  const [files, setFiles] = useState<FileRecord[]>([]);
  const [view, setView] = useState<View>('files');
  const [previewRecord, setPreviewRecord] = useState<FileRecord | null>(null);
  const [markdownContent, setMarkdownContent] = useState<string>('');
  const [zipBlob, setZipBlob] = useState<Blob | null>(null);
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const storageAdapter = new MemoryStorageAdapter();
        setAdapter(storageAdapter);

        const synthetic = await SyntheticFile.generateAll();
        for (const f of synthetic) {
          storageAdapter.put(f);
        }

        if (alive) {
          const list = await storageAdapter.list();
          setFiles(list);
          setLoading(false);
        }
      } catch (e) {
        if (alive) {
          setError(e instanceof Error ? e.message : 'Не удалось запустить демо');
          setLoading(false);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const handlePreview = async (record: FileRecord) => {
    if (!adapter) return;
    const url = await adapter.url(record.id);
    const resp = await fetch(url);
    const isMarkdown =
      record.name.endsWith('.md') || record.name.endsWith('.markdown') || record.type === 'text/markdown';
    setPreviewRecord(record);
    if (isMarkdown) {
      const text = await resp.text();
      setMarkdownContent(text);
      setZipBlob(null);
    } else {
      const blob = await resp.blob();
      setZipBlob(blob);
      setMarkdownContent('');
    }
  };

  // Загружаем объектные URL для изображений (галерея)
  const imageFiles = useMemo(
    () => files.filter((f) => f.type.startsWith('image/') || f.name.endsWith('.svg')),
    [files],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!adapter) return;
      const result: GalleryImage[] = [];
      for (const f of imageFiles) {
        try {
          const url = await adapter.url(f.id);
          result.push({ id: f.id, name: f.name, url });
        } catch {
          // пропускаем изображения, которые не удалось загрузить
        }
      }
      if (alive) setGalleryImages(result);
    })();
    return () => {
      alive = false;
    };
  }, [imageFiles, adapter]);

  if (loading) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100vh',
          color: '#6b7280',
        }}
      >
        <Activity size={32} style={{ marginBottom: 12, animation: 'spin 1s linear infinite' }} />
        <div>Запуск файлового облака…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100vh',
          padding: 20,
          textAlign: 'center',
          color: '#ef4444',
        }}
      >
        <Zap size={32} style={{ marginBottom: 12 }} />
        <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>{error}</div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            padding: '8px 16px',
            border: '1px solid #ef4444',
            borderRadius: 4,
            background: '#fff',
            color: '#ef4444',
            cursor: 'pointer',
          }}
        >
          Повторить
        </button>
      </div>
    );
  }

  const nav = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: 16,
        borderRight: '1px solid #e5e7eb',
        background: '#f9fafb',
        minWidth: 200,
      }}
    >
      <div style={{ fontWeight: 700, fontSize: 16, letterSpacing: '-0.025em', marginBottom: 16 }}>Файловое облако</div>
      <button
        type="button"
        onClick={() => setView('files')}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 12px',
          border: 'none',
          background: view === 'files' ? '#dbeafe' : 'transparent',
          borderRadius: 6,
          cursor: 'pointer',
          textAlign: 'left',
          fontSize: 14,
          color: view === 'files' ? '#1e40af' : '#374151',
        }}
      >
        <LayoutList size={16} /> Файлы
      </button>
      <button
        type="button"
        onClick={() => setView('gallery')}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 12px',
          border: 'none',
          background: view === 'gallery' ? '#dbeafe' : 'transparent',
          borderRadius: 6,
          cursor: 'pointer',
          textAlign: 'left',
          fontSize: 14,
          color: view === 'gallery' ? '#1e40af' : '#374151',
        }}
      >
        <Image size={16} /> Галерея
      </button>
      <button
        type="button"
        onClick={() => setView('about')}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 12px',
          border: 'none',
          background: view === 'about' ? '#dbeafe' : 'transparent',
          borderRadius: 6,
          cursor: 'pointer',
          textAlign: 'left',
          fontSize: 14,
          color: view === 'about' ? '#1e40af' : '#374151',
        }}
      >
        <Settings size={16} /> О демо
      </button>
    </div>
  );

  const content = (
    <div style={{ flex: 1, padding: 24, overflow: 'auto' }}>
      {view === 'files' && <FileList adapter={adapter!} onPreview={handlePreview} />}
      {view === 'gallery' && (
        <div style={{ maxWidth: 900 }}>
          <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 16 }}>Фотогалерея</h2>
          <Gallery images={galleryImages} onClose={() => {}} />
          <p style={{ marginTop: 12, fontSize: 13, color: '#6b7280' }}>
            Изображения загружаются из хранилища по объектным URL.
          </p>
        </div>
      )}
      {view === 'about' && (
        <div style={{ maxWidth: 600, lineHeight: 1.7 }}>
          <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 12 }}>О демо файлового облака</h2>
          <p>Самостоятельная демонстрация файлового облака без backend TFC:</p>
          <ul style={{ marginLeft: 20, marginBottom: 16 }}>
            <li>Хранилище — MemoryStorageAdapter (в памяти, нет сервера)</li>
            <li>Контракты — @tfc/core/fileCloud и @tfc/core/fileAccess</li>
            <li>Синтетические файлы при старте — Markdown, текст, изображения, ZIP</li>
            <li>Явные права: canRead / canWrite / canDelete</li>
          </ul>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>Что показано</h3>
          <ul style={{ marginLeft: 20, marginBottom: 16 }}>
            <li>Список файлов с поиском и фильтрацией по типу</li>
            <li>Предпросмотр Markdown (через react-markdown)</li>
            <li>Предпросмотр ZIP-архива (через fflate)</li>
            <li>Загрузка, скачивание, удаление через StorageAdapter</li>
          </ul>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>Ограничения MVP</h3>
          <ul style={{ marginLeft: 20 }}>
            <li>Нет collaborative editing (совместного редактирования в реальном времени)</li>
            <li>Нет OCR/распознавания содержимого</li>
            <li>Нет синхронизации с локальным диском или облачным диском</li>
            <li>Нет production-хранилища — всё в памяти, данные сбрасываются при перезагрузке</li>
          </ul>
        </div>
      )}
    </div>
  );

  const previewContent = previewRecord ? (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.5)',
      }}
      onClick={() => setPreviewRecord(null)}
    >
      <div
        style={{
          position: 'relative',
          width: 'min(90vw, 900px)',
          height: 'min(85vh, 700px)',
          background: '#fff',
          border: '1px solid #e5e7eb',
          borderRadius: 8,
          boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: '12px 16px',
            borderBottom: '1px solid #e5e7eb',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#f9fafb',
          }}
        >
          <span style={{ fontWeight: 600, fontSize: 14 }}>{previewRecord.name}</span>
          <button
            type="button"
            onClick={() => setPreviewRecord(null)}
            style={{ padding: 4, border: 'none', background: 'transparent', cursor: 'pointer', color: '#6b7280' }}
          >
            ✕
          </button>
        </div>
        {zipBlob ? (
          <ZipPreview blob={zipBlob} fileName={previewRecord.name} onClose={() => setPreviewRecord(null)} />
        ) : (
          <MarkdownPreview
            source={markdownContent}
            fileName={previewRecord.name}
            onClose={() => setPreviewRecord(null)}
          />
        )}
      </div>
    </div>
  ) : null;

  return (
    <div
      style={{ display: 'flex', height: '100vh', fontFamily: 'system-ui, -apple-system, sans-serif', color: '#111827' }}
    >
      {nav}
      {content}
      {previewContent}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
