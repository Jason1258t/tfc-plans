import type { FileRecord } from '@tfc/core/fileCloud';
import { Download, MoreHorizontal, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { formatSize } from '../lib/formatSize';
import { FileIcon, FileTypeLabel } from './FileIcon';
import { RightBadge, type Right } from './RightBadge';

interface FileCardProps {
  record: FileRecord;
  onPreview: (record: FileRecord) => void;
  onDownload: (record: FileRecord) => void;
  onRemove: (record: FileRecord) => void;
  rights: Partial<Record<Right, boolean>>;
}

/** Одна строка файла: иконка, имя, тип, размер, права, действия. */
export function FileCard({ record, onPreview, onDownload, onRemove, rights }: FileCardProps) {
  const [uploading, setUploading] = useState(false);

  const handleDownload = async () => {
    try {
      await onDownload(record);
      toast.success('Скачивается «' + record.name + '»');
    } catch (e) {
      toast.error('Не удалось скачать «' + record.name + '»: ' + (e instanceof Error ? e.message : e));
    }
  };

  const handleRemove = async () => {
    if (!rights.delete) {
      toast.error('Удаление запрещено для «' + record.name + '»');
      return;
    }
    try {
      await onRemove(record);
      toast.success('«' + record.name + '» удалён');
    } catch (e) {
      toast.error('Не удалось удалить «' + record.name + '»: ' + (e instanceof Error ? e.message : e));
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length) return;
    setUploading(true);
    try {
      // Загрузка новой версии обрабатывается родителем через onRemove + добавление файла
      toast.error('Замена версии файла пока не реализована в демо');
    } catch (e) {
      toast.error('Ошибка: ' + (e instanceof Error ? e.message : e));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const canWrite = rights.write ?? true;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 12px',
        border: '1px solid #e5e7eb',
        borderRadius: 8,
        background: '#fff',
      }}
    >
      <div style={{ fontSize: 24, lineHeight: 1 }}>{<FileIcon type={record.type} name={record.name} />}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontWeight: 600,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            cursor: 'pointer',
          }}
          onClick={() => void onPreview(record)}
        >
          {record.name}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#6b7280', marginTop: 2 }}>
          <FileTypeLabel record={record} />
          <span>·</span>
          <span>{formatSize(record.size)}</span>
        </div>
        <div style={{ marginTop: 4 }}>
          <RightBadge right="read" granted={rights.read ?? true} />
          <RightBadge right="write" granted={rights.write ?? true} />
          <RightBadge right="delete" granted={rights.delete ?? true} />
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          onClick={() => void onPreview(record)}
          style={{ padding: 6, border: '1px solid #e5e7eb', borderRadius: 4, background: '#f9fafb', cursor: 'pointer' }}
        >
          <MoreHorizontal size={16} />
        </button>
        {canWrite ? (
          <button
            type="button"
            onClick={handleDownload}
            disabled={uploading}
            style={{
              padding: 6,
              border: '1px solid #e5e7eb',
              borderRadius: 4,
              background: '#f9fafb',
              cursor: 'pointer',
            }}
          >
            <Download size={16} />
          </button>
        ) : null}
        {rights.delete ? (
          <button
            type="button"
            onClick={handleRemove}
            style={{
              padding: 6,
              border: '1px solid #e5e7eb',
              borderRadius: 4,
              background: '#f9fafb',
              cursor: 'pointer',
              color: '#ef4444',
            }}
          >
            <Trash2 size={16} />
          </button>
        ) : null}
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            padding: 6,
            border: '1px solid #e5e7eb',
            borderRadius: 4,
            background: canWrite ? '#f9fafb' : '#e5e7eb',
            cursor: canWrite ? 'pointer' : 'not-allowed',
            opacity: canWrite ? 1 : 0.5,
          }}
          title={canWrite ? 'Загрузить новую версию' : 'Запись запрещена'}
        >
          <Upload size={14} />
          <span style={{ fontSize: 10, color: '#6b7280' }}>заменить</span>
          <input type="file" hidden onChange={handleUpload} disabled={!canWrite} />
        </label>
      </div>
    </div>
  );
}
