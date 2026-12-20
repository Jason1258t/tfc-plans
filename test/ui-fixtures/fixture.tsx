import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { FreeLlmApiPage } from '../../src/pages/dev/ui/FreeLlmApiPage/FreeLlmApiPage';
import { WorkerStatus } from '../../src/pages/dev/ui/WorkerActivity/WorkerStatus';
import '../../src/app/theme/index.css';
import './fixture.css';
import { snapshot, subjectTime } from './fixture-data';

const route = location.pathname.replace(/\/$/, '');
if (location.search || location.hash || !['/dev/freellmapi', '/dev/freellmapi/loading', '/dev'].includes(route))
  throw new Error('Неизвестный маршрут локальной фикстуры');
const gateway = route !== '/dev';
const fixtureId =
  route === '/dev/freellmapi/loading'
    ? 'freellmapi-mobile-loading'
    : gateway
      ? 'freellmapi-mobile'
      : 'worker-dashboard';
Date.now = () => subjectTime;
const root = document.getElementById('root');
if (!root) throw new Error('Не найден корень фикстуры');
createRoot(root).render(
  <MemoryRouter initialEntries={[route]}>
    <main aria-label="Синтетическая локальная фикстура" data-ocw-fixture={fixtureId} inert>
      <p className="fixture-label">TFC Studio · синтетические данные</p>
      {gateway ? (
        <FreeLlmApiPage />
      ) : (
        <>
          <h1>Панель воркера</h1>
          <WorkerStatus snapshot={snapshot} title={(id) => `#${id}`} onOpen={() => {}} queue={[]} />
        </>
      )}
    </main>
  </MemoryRouter>,
);
