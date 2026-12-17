import { isReportZip, reportZipBase } from '@tfc/core/fileNames';

export const isDevReport = (name: string) => isReportZip(name);
export const reportTitle = (name: string) => reportZipBase(name);
