/** Файлы сайта: вложения задач и исходники схем. Снаружи — `@/entities/file`. */
export {
  downloadFile,
  fileBlob,
  fileUrl,
  filesEnabled,
  formatSize,
  MAX_FILE_SIZE,
  removeFile,
  subscribeFiles,
  uploadFile,
  type FileMeta,
  type FileReport,
} from './files';
export { useFiles } from './store';

export { httpFileAccess } from './fileStorage/http';
export type { FileAccess, FileRecord, UploadOptions, StoredFile } from '@tfc/core/fileAccess';

export { saveInBrowser } from './fileStorage/save';

export { scopedFileUiEnabled } from './fileStorage/scopedUi';
