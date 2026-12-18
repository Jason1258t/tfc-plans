import { FilePreviewPure, type FileRecord, type PreviewRenderer } from 'tfc-file-cloud';
import { saveInBrowser } from '@/entities/file';
import { AttachmentPreview } from './AttachmentPreview';

const usePublishedPreviewSlot =
  import.meta.env.MODE === 'file-cloud-canary' && import.meta.env.VITE_FILE_CLOUD_CLIENT === 'registry';

interface NativeSource<T extends FileRecord> {
  enabled: boolean;
  isCurrent?(record: T): boolean;
  url(record: T): Promise<string>;
  download(record: T): Promise<void>;
}

/** Canary composition: no additional modal/parser, no arbitrary-ID route or viewer-owned transport. */
export function ScopedNativePreview<T extends FileRecord>({
  file,
  source,
  onClose,
}: {
  file: T;
  source: NativeSource<T>;
  onClose: () => void;
}) {
  if (!usePublishedPreviewSlot || !source.isCurrent) {
    return <AttachmentPreview file={file} url={source.url} download={source.download} onClose={onClose} />;
  }

  const isCurrent = (record: T) => record === file && source.isCurrent?.(record) === true;
  async function read(record: T, signal: AbortSignal) {
    signal.throwIfAborted();
    if (!isCurrent(record)) throw new DOMException('Запись недоступна', 'NotAllowedError');
    const address = await source.url(record);
    signal.throwIfAborted();
    if (!isCurrent(record)) throw new DOMException('Запись недоступна', 'NotAllowedError');
    const response = await fetch(address, { signal });
    if (!response.ok) throw new Error(`Статус ${response.status}`);
    const data = await response.blob();
    signal.throwIfAborted();
    if (!isCurrent(record)) throw new DOMException('Запись недоступна', 'NotAllowedError');
    return data;
  }

  const renderer: PreviewRenderer<T> = {
    access: {
      isCurrent,
      read,
      async download(record, signal) {
        const data = await read(record, signal);
        signal.throwIfAborted();
        if (!isCurrent(record)) throw new DOMException('Запись недоступна', 'NotAllowedError');
        saveInBrowser(data, record.name);
      },
    },
    render: ({ file: bound, close }) => ({
      handled: true,
      node: <AttachmentPreview file={file} read={bound.read} download={async () => bound.download()} onClose={close} />,
    }),
  };
  return (
    <FilePreviewPure
      adapter={{
        canRead: () => source.enabled,
        async url(id) {
          if (id !== file.id || !isCurrent(file)) throw new DOMException('Запись недоступна', 'NotAllowedError');
          return source.url(file);
        },
        async download(id) {
          if (id !== file.id || !isCurrent(file)) throw new DOMException('Запись недоступна', 'NotAllowedError');
          return source.download(file);
        },
      }}
      record={file}
      onClose={onClose}
      renderer={renderer}
    />
  );
}
