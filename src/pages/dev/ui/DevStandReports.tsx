import { useState } from 'react';
import { ErrorBox } from '@/shared/ui';
import { downloadStandReport, removeReport, useReports, type Report } from '../model/reports';
import { StandReportList } from './StandReportList';

/**
 * Подраздел «Разработки» — отчёты стенда (dev #454): решение модели, итог приёмки и файлы проверки.
 * Отчёты лежат на сервере сборки, worker их формирует.
 */
export function DevStandReports({ focusId }: { focusId: string | null }) {
  const { reports, loading, error: loadError, reload } = useReports();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (r: Report, action: (r: Report) => Promise<unknown>) => {
    setBusyId(r.id);
    setError(null);
    try {
      await action(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };
  return (
    <>
      {(error || loadError) && <ErrorBox>{error || loadError}</ErrorBox>}
      {loading ? (
        <p>Загружаю отчёты стенда…</p>
      ) : (
        <StandReportList
          files={reports.filter((r) => r.report.kind === 'stand')}
          focusId={focusId}
          busyId={busyId}
          onDownload={(r) => void run(r, downloadStandReport)}
          onRemove={(r) => void run(r, (x) => removeReport(x).then(reload))}
        />
      )}
    </>
  );
}
