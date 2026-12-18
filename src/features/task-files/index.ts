/** Вложения и скриншоты задач игроков и разработки. */
export { Attachments } from './Attachments';
export { FilePreview } from './FilePreview';
export { FileZone } from './FileZone';
export { Gallery } from './Gallery';
export { TaskFiles } from './TaskFiles';
export { useFileIntake } from './useFileIntake';
export { createDraftFileSource, draftTaskFileSource, useStoreSource } from './source';
export type { FileSource, ScopedFileSource, TaskFile } from './source';
export { useScopedTaskFiles } from './useScopedTaskFiles';

export { readCurrentFile, resolveInventoryFile, resolveReportFile } from './inventoryReads';
