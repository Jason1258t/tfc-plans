/**
 * Имена вложений-отчётов dev-задач. Отчёт — это ZIP с суффиксом `.report.zip`; по нему сайт открывает архив в
 * просмотрщике отчётов, а обычный `.zip` остаётся обычным файлом.
 */

export const REPORT_ZIP_SUFFIX = '.report.zip';

export function isReportZip(name: string): boolean {
  return /\.report\.zip$/i.test(name);
}

/** `x.zip` / `x` → `x.report.zip`; уже отчётное имя не меняется */
export function reportZipName(name: string): string {
  if (isReportZip(name)) return name;
  return /\.zip$/i.test(name) ? `${name.slice(0, -4)}${REPORT_ZIP_SUFFIX}` : `${name}${REPORT_ZIP_SUFFIX}`;
}

/** Имя отчёта без суффикса; обычное имя возвращается как есть */
export function reportZipBase(name: string): string {
  return isReportZip(name) ? name.slice(0, -REPORT_ZIP_SUFFIX.length) : name;
}
