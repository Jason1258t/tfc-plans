import { unzipSync } from 'fflate';
import { useState } from 'react';
import { X } from 'lucide-react';

interface ZipPreviewProps {
  /** Blob ZIP-архива. */
  blob: Blob;
  /** Имя архива для заголовка. */
  fileName: string;
  onClose: () => void;
}

/** Предпросмотр ZIP-архива: дерево записей с содержимом текстовых файлов. */
export function ZipPreview({ blob, fileName, onClose }: ZipPreviewProps) {
  const [entries, setEntries] = useState<Array<{ name: string; data: Uint8Array }>>([]);
  const [openEntry, setOpenEntry] = useState<string | null>(null);

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const read = async () => {
    const ab = await blob.arrayBuffer();
    const zipped = unzipSync(new Uint8Array(ab));
    const list: Array<{ name: string; data: Uint8Array }> = [];
    for (const [name, data] of Object.entries(zipped)) {
      list.push({ name, data });
    }
    setEntries(list.sort((a, b) => a.name.localeCompare(b.name)));
  };

  if (entries.length === 0) {
    void read();
    return (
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
        onClick={onClose}
      >
        <div
          style={{ padding: 20, background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, textAlign: 'center' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ fontSize: 14, color: '#6b7280', marginBottom: 12 }}>Чтение архива «{fileName}»…</div>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '6px 12px',
              border: '1px solid #e5e7eb',
              borderRadius: 4,
              background: '#fff',
              cursor: 'pointer',
            }}
          >
            Закрыть
          </button>
        </div>
      </div>
    );
  }

  const textFor = (name: string): string | null => {
    const entry = entries.find((e) => e.name === name);
    if (!entry) return null;
    try {
      return new TextDecoder().decode(entry.data);
    } catch {
      return null;
    }
  };

  return (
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
      onClick={onClose}
    >
      <div
        style={{
          position: 'relative',
          width: 'min(90vw, 800px)',
          height: 'min(85vh, 600px)',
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
          <span style={{ fontWeight: 600, fontSize: 14 }}>{fileName}</span>
          <button
            type="button"
            onClick={onClose}
            style={{ padding: 4, border: 'none', background: 'transparent', cursor: 'pointer', color: '#6b7280' }}
          >
            <X size={20} />
          </button>
        </div>
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
          <div style={{ width: '35%', borderRight: '1px solid #e5e7eb', overflow: 'auto', padding: 12 }}>
            <div
              style={{ fontSize: 12, color: '#6b7280', marginBottom: 8, fontWeight: 600, textTransform: 'uppercase' }}
            >
              записи
            </div>
            {entries.map((entry) => {
              const isText =
                /\.(\.md|\.markdown|\.txt|\.csv|\.json|\.html|\.xml|\.yml|\.yaml|\.toml|\.ini|\.cfg|\.conf)$/i.test(
                  entry.name,
                );
              return (
                <div
                  key={entry.name}
                  onClick={() => (isText ? setOpenEntry(entry.name) : null)}
                  style={{
                    padding: '6px 8px',
                    borderRadius: 4,
                    cursor: isText ? 'pointer' : 'default',
                    color: isText ? '#111827' : '#9ca3af',
                    fontSize: 12,
                    background: openEntry === entry.name ? '#dbeafe' : 'transparent',
                    border: '1px solid transparent',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {entry.name}
                </div>
              );
            })}
          </div>
          <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
            {openEntry ? (
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: 12,
                    paddingBottom: 8,
                    borderBottom: '1px solid #e5e7eb',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setOpenEntry(null)}
                    style={{
                      padding: '4px 8px',
                      border: '1px solid #e5e7eb',
                      borderRadius: 4,
                      background: '#fff',
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    ← назад
                  </button>
                  <span style={{ fontWeight: 600, fontSize: 13 }}>{openEntry}</span>
                </div>
                <pre
                  style={{
                    whiteSpace: 'pre-wrap',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: 13,
                    lineHeight: 1.6,
                    color: '#111827',
                  }}
                >
                  {textFor(openEntry) ?? '(невозможно отобразить как текст)'}
                </pre>
              </div>
            ) : (
              <div style={{ paddingTop: 40, textAlign: 'center', color: '#6b7280' }}>
                Выберите запись из списка слева для просмотра.
                <br />
                Текстовые файлы (.md, .txt и т.п.) открываются для чтения.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
