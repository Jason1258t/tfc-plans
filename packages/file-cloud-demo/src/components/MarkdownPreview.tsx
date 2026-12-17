import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { X } from 'lucide-react';

interface MarkdownPreviewProps {
  /** Исходный текст Markdown. */
  source: string;
  /** Имя файла для заголовка. */
  fileName: string;
  onClose: () => void;
}

/** Модальное окно с предпросмотром Markdown (без TFC-ссылок, без file: scheme). */
export function MarkdownPreview({ source, fileName, onClose }: MarkdownPreviewProps) {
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
          <span style={{ fontWeight: 600, fontSize: 14 }}>{fileName}</span>
          <button
            type="button"
            onClick={onClose}
            style={{ padding: 4, border: 'none', background: 'transparent', cursor: 'pointer', color: '#6b7280' }}
          >
            <X size={20} />
          </button>
        </div>
        <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{source}</ReactMarkdown>
        </div>
      </div>
    </div>
  );
}
