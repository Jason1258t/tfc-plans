import { useEffect, useState } from 'react';
import { Button, ErrorBox, Modal } from '@/shared/ui';
import { ArchiveView } from './ArchiveView';
import { FileView } from './FileView';
import { MAX_ENTRY_BYTES } from './limits';
import { isNativeAttachmentPreview, previewFor, previewTooLarge } from './preview';

type Attachment = { name: string; type?: string; size: number };
const EMPTY = new Uint8Array(0);

interface Props<T extends Attachment> {
  file: T;
  download: (file: T) => Promise<void>;
  onClose: () => void;
  available?: boolean;
}

type ReadSource<T extends Attachment> =
  { url: (file: T) => Promise<string>; read?: never } | { read: (signal: AbortSignal) => Promise<Blob>; url?: never };

/** Bounded attachment loader; the existing viewers render the actual format. */
export function AttachmentPreview<T extends Attachment>({
  file,
  url,
  read,
  download,
  onClose,
  available = true,
}: Props<T> & ReadSource<T>) {
  const zip = /\.zip$/i.test(file.name);
  const kind = previewFor(file);
  const allowed = isNativeAttachmentPreview(file);
  const limited = zip ? file.size > MAX_ENTRY_BYTES : previewTooLarge(kind, file.size);
  const shouldRead = available && allowed && !limited;
  const loader = read ?? url;
  const [reading, setReading] = useState<{ file: T; loader: typeof loader; data?: Uint8Array; error?: string }>();
  const [actionError, setActionError] = useState<string>();
  const active = reading?.file === file && reading.loader === loader ? reading : undefined;

  useEffect(() => {
    if (!shouldRead) return;
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        let payload: Blob | Response;
        if (read) payload = await read(signal);
        else {
          const address = await url(file);
          if (signal.aborted) return;
          const response = await fetch(address, { signal });
          if (!response.ok) throw new Error(`Статус ${response.status}`);
          payload = response;
        }
        const data = new Uint8Array(await payload.arrayBuffer());
        if (zip ? data.byteLength > MAX_ENTRY_BYTES : previewTooLarge(kind, data.byteLength)) {
          throw new Error('Файл слишком велик для предпросмотра.');
        }
        if (!signal.aborted) setReading({ file, loader, data });
      } catch {
        if (!signal.aborted) setReading({ file, loader, error: 'Не удалось прочитать вложение.' });
      }
    })();
    // URLs remain owned by the existing attachment source.
    return () => controller.abort();
  }, [file, kind, loader, read, shouldRead, url, zip]);

  const save = () => {
    void download(file).catch(() => setActionError('Не удалось скачать вложение.'));
  };

  return (
    <Modal wide onClose={onClose} title={file.name}>
      {actionError && <ErrorBox>{actionError}</ErrorBox>}
      {!available ? (
        <p role="alert">Вложение больше недоступно.</p>
      ) : !allowed || limited || active?.error ? (
        <div>
          <p>{active?.error ?? (limited ? 'Файл слишком велик для предпросмотра.' : 'Формат без предпросмотра.')}</p>
          <Button onClick={save}>Скачать «{file.name}»</Button>
        </div>
      ) : !active ? (
        <p role="status">Загрузка…</p>
      ) : zip ? (
        <ArchiveView archiveName={file.name} data={active.data ?? EMPTY} onDownloadArchive={save} />
      ) : (
        <FileView data={active.data ?? EMPTY} name={file.name} type={file.type} size={file.size} onDownload={save} />
      )}
    </Modal>
  );
}
