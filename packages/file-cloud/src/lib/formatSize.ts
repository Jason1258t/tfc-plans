/** Форматирует размер файла в байты в читаемый вид (КБ, МБ, ГБ). */
export function formatSize(bytes: number): string {
  if (bytes === 0) return '0 Б';
  const k = 1024;
  const sizes = ['Б', 'КБ', 'МБ', 'ГБ'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Number((bytes / Math.pow(k, i)).toPrecision(3)) + ' ' + sizes[i];
}
