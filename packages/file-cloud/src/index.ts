/** Публичный API пакета @tfc/file-cloud. */

/** Контракт (erasable TS, без React): StorageAdapter, PreviewRegistry, SaveAPI, FileRecord и др. */
export type {
  FileRecord,
  UploadOptions,
  RemoveOptions,
  Right,
  StorageAdapter,
  PreviewFormat,
  PreviewHandler,
  PreviewRegistry,
  ConflictInfo,
  ConflictStrategy,
  SaveOptions,
  SaveAPI,
} from './fileCloud';
export type { FileAccess, FileAdapter, FileTransport } from './fileAccess';
export { sha256Hex, createFileAccess } from './fileAccess';

/** Чистые React-компоненты поверх StorageAdapter (нужен peerDependency react/react-dom). */
export { FilePreviewPure } from './components/FilePreviewPure';
export type { FilePreviewPureProps } from './components/FilePreviewPure';
export { GalleryPure } from './components/GalleryPure';
export type { GalleryPureProps } from './components/GalleryPure';
export { AttachmentsPure } from './components/AttachmentsPure';
export type { AttachmentsPureProps } from './components/AttachmentsPure';
export { TaskFilesPure } from './components/TaskFilesPure';
export type { TaskFilesPureProps } from './components/TaskFilesPure';

/** Утилиты. */
export { formatSize } from './lib/formatSize';
