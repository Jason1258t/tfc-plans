/** Общий контракт файла/архива и реестр просмотрщиков.
 *
 * Публичная часть модуля `src/features/file-viewer`. Импорт извне — через
 * `@/features/file-viewer`.
 */
export { previewFor } from './preview';
export type { PreviewKind } from './types';
export type { FileEntry } from './types';
export { listEntries, readEntry } from './zip';
export { MAX_ENTRY_BYTES, IMAGE_LIMIT, TEXT_LIMIT, MAX_ENTRY_COUNT, MAX_TOTAL_BYTES } from './limits';
export { ArchiveView } from './ArchiveView';
export type { ArchiveViewProps } from './ArchiveView';
export { FileView } from './FileView';
export type { FileViewProps } from './FileView';
export { AttachmentPreview } from './AttachmentPreview';
export { isNativeAttachmentPreview } from './preview';
export { ScopedNativePreview } from './ScopedNativePreview';
