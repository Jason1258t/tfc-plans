import { useState } from 'react';
import { Download } from 'lucide-react';

interface GalleryImage {
  id: string;
  name: string;
  url: string;
}

interface GalleryProps {
  images: GalleryImage[];
  onClose: () => void;
}

/** Фотогалерея: сетка изображений с просмотром на весь экран. */
export function Gallery({ images, onClose }: GalleryProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  if (images.length === 0 && openIndex === null) {
    return <div style={{ padding: 30, textAlign: 'center', color: '#9ca3af' }}>Изображений нет.</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, height: '100%' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
        {images.map((img, i) => (
          <div
            key={img.id}
            style={{
              position: 'relative',
              aspectRatio: 1,
              border: '1px solid #e5e7eb',
              borderRadius: 8,
              overflow: 'hidden',
              cursor: 'pointer',
              background: '#f3f4f6',
            }}
            onClick={() => setOpenIndex(i)}
          >
            <img src={img.url} alt={img.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            <div
              style={{
                position: 'absolute',
                bottom: 4,
                left: 4,
                right: 4,
                padding: '2px 6px',
                borderRadius: 4,
                background: 'rgba(0,0,0,0.6)',
                color: '#fff',
                fontSize: 11,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {img.name}
            </div>
          </div>
        ))}
      </div>

      {openIndex !== null && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.85)',
          }}
          onClick={onClose}
        >
          <div
            style={{
              position: 'relative',
              maxWidth: '95vw',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <button
                type="button"
                onClick={() => setOpenIndex((i) => (i === null ? 0 : (i + images.length - 1) % images.length))}
                style={{
                  padding: 6,
                  border: '1px solid rgba(255,255,255,0.5)',
                  borderRadius: 4,
                  background: 'transparent',
                  color: '#fff',
                  cursor: 'pointer',
                }}
              >
                〈
              </button>
              <span style={{ color: '#fff', fontSize: 12, minWidth: 140, textAlign: 'center' }}>
                {images[openIndex].name} — {openIndex + 1} из {images.length}
              </span>
              <button
                type="button"
                onClick={() => setOpenIndex((i) => (i === null ? 0 : (i + 1) % images.length))}
                style={{
                  padding: 6,
                  border: '1px solid rgba(255,255,255,0.5)',
                  borderRadius: 4,
                  background: 'transparent',
                  color: '#fff',
                  cursor: 'pointer',
                }}
              >
                〉
              </button>
            </div>
            <img
              src={images[openIndex].url}
              alt={images[openIndex].name}
              style={{
                maxWidth: '90vw',
                maxHeight: '75vh',
                objectFit: 'contain',
                borderRadius: 8,
                boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)',
              }}
            />
            <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
              <a
                href={images[openIndex].url}
                download={images[openIndex].name}
                style={{ color: '#3b82f6', textDecoration: 'none', fontSize: 12 }}
                target="_blank"
              >
                <Download size={14} /> скачать
              </a>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '4px 10px',
                  border: '1px solid rgba(255,255,255,0.5)',
                  borderRadius: 4,
                  background: 'transparent',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                закрыть
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
