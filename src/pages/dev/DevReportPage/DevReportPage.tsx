import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button, ErrorBox } from '@/shared/ui';
import { devApi } from '../model/api';
import { readDevFile } from '../model/files';
import { ArchiveView } from '@/features/file-viewer';
import { isDevReport, reportTitle } from '../model/reportArchive';

export function DevReportPage() {
  const { task, file } = useParams();
  return <ReportLoader key={`${task}/${file}`} task={task ?? ''} id={file ?? ''} />;
}

function ReportLoader({ task, id }: { task: string; id: string }) {
  const [data, setData] = useState<Uint8Array>();
  const [fileName, setFileName] = useState<string>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!/^\d+$/.test(task) || !Number.isSafeInteger(Number(task))) throw new Error('Задача не найдена.');
      const full = await devApi.get(Number(task));
      const matches = full.files?.filter((item) => item.id === id && isDevReport(item.name)) ?? [];
      if (full.task.id !== Number(task) || matches.length !== 1) throw new Error('Отчёт не найден в этой задаче.');
      const [file] = matches;
      if (!active) return;
      const bytes = new Uint8Array(await (await readDevFile(file)).arrayBuffer());
      if (!active) return;
      setFileName(file.name);
      setData(bytes);
    }
    void load().catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [task, id, attempt]);

  const backLink = <Link to={/^\d+$/.test(task) ? `/dev?task=${task}` : '/dev'}>← К задаче {task && `#${task}`}</Link>;

  if (error) {
    return (
      <main>
        {backLink}
        <ErrorBox>{error}</ErrorBox>
        <Button
          onClick={() => {
            setError('');
            setAttempt(attempt + 1);
          }}
        >
          Повторить
        </Button>
      </main>
    );
  }

  if (!data) {
    return (
      <main>
        {backLink}
        <p role="status">Загрузка отчёта…</p>
      </main>
    );
  }

  return (
    <main>
      {backLink}
      <ArchiveView archiveName={reportTitle(fileName ?? '')} downloadName={fileName} data={data} />
    </main>
  );
}
