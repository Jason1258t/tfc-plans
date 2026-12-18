import { useMemo } from 'react';
import { FilePreviewPure, type FileRecord, type PreviewRenderer } from 'tfc-file-cloud';
import { saveInBrowser } from '@/entities/file';
import { hasEquivalentFileRecord } from '@/shared/lib';
import { AttachmentPreview } from './AttachmentPreview';

interface NativeSource<T extends FileRecord> {
  enabled: boolean;
  files: readonly T[];
  isCurrent(record: T): boolean;
  url(record: T): Promise<string>;
}

/** Scoped composition: no additional modal/parser, no arbitrary-ID route or viewer-owned transport. */
export function ScopedNativePreview<T extends FileRecord>({
  file,
  source,
  onClose,
}: {
  file: T;
  source: NativeSource<T>;
  onClose: () => void;
}) {
  const { enabled, isCurrent: canUse, url } = source;
  const port = useMemo(() => {
    const denied = () => new DOMException('Запись недоступна', 'NotAllowedError');
    const isCurrent = (record: T) => record === file && canUse?.(record) === true;
    async function read(record: T, signal: AbortSignal) {
      signal.throwIfAborted();
      if (!isCurrent(record)) throw denied();
      const address = await url(record);
      signal.throwIfAborted();
      if (!isCurrent(record)) throw denied();
      const response = await fetch(address, { signal });
      if (!response.ok) throw new Error(`Статус ${response.status}`);
      const data = await response.blob();
      signal.throwIfAborted();
      if (!isCurrent(record)) throw denied();
      return data;
    }
    const access: PreviewRenderer<T>['access'] = {
      isCurrent,
      read,
      async download(record, signal) {
        const data = await read(record, signal);
        signal.throwIfAborted();
        if (!isCurrent(record)) throw denied();
        saveInBrowser(data, record.name);
      },
    };
    return {
      access,
      // The slot handles this preview completely. Never fall back to unbound adapter actions.
      adapter: {
        canRead: () => enabled,
        async url(): Promise<never> {
          throw denied();
        },
        async download(): Promise<never> {
          throw denied();
        },
      },
    };
  }, [canUse, enabled, file, url]);

  // Check membership in the render snapshot too; already displayed bytes must disappear on removal/revision changes.
  const available = enabled && !!canUse && hasEquivalentFileRecord(source.files, file);
  const renderer: PreviewRenderer<T> = {
    access: port.access,
    render: ({ file: bound, close }) => ({
      handled: true,
      node: (
        <AttachmentPreview
          file={file}
          available={available}
          read={bound.read}
          download={async () => bound.download()}
          onClose={close}
        />
      ),
    }),
  };
  return <FilePreviewPure adapter={port.adapter} record={file} onClose={onClose} renderer={renderer} />;
}
