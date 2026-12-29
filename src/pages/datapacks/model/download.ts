import { saveInBrowser } from '@/entities/file';
/** Отдать байты браузеру как файл — скачивание zip датапака */
export function download(bytes: Uint8Array, name: string) {
  saveInBrowser(new Blob([bytes as BlobPart], { type: 'application/zip' }), name);
}
