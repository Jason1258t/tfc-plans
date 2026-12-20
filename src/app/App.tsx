import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Header } from '@/widgets/header';
import { Onboarding } from '@/widgets/onboarding';
import { NickDialog } from '@/components/NickDialog';
import { KeyDialog, KeyRequired } from '@/features/player-key';
import { ConfirmLayer, ToastLayer, TooltipLayer } from '@/shared/ui';
import { useStartData } from '@/app';
import { useNick, useSaveNick } from '@/entities/user';
import { getSiteSource, setDefaultSource } from '@/entities/schematic/siteSource';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { VisitTracker } from '@/components/VisitTracker';
import { AddonPage, AddonsPage } from '@/pages/addons';
import { DocPage } from '@/pages/doc';
import { DatapacksPage } from '@/pages/datapacks';
import { FilesPage } from '@/pages/files';
import { ReferencePage } from '@/pages/reference';
import { FreshnessPage, UpdatesPage } from '@/pages/updates';
import { SchematicsPage } from '@/pages/schematics';
import { StatsPage } from '@/pages/stats';
import { DevPage, ExecutorsPage, ServicesPage, WorkerFrame } from '@/pages/dev';
import { ModelCatalog } from '@/pages/dev/ui/ModelCatalog';
import { ModelPage } from '@/pages/dev/ui/ModelPage';
import { AgentRedirect } from '@/pages/dev/ui/AgentPage';
import { ExecutorPage } from '@/pages/dev/ui/ExecutorPage';
import { ProvidersList } from '@/pages/dev/ui/ProvidersList';
import { ProviderPage } from '@/pages/dev/ui/ProviderPage';
import { FreeLlmApiPage } from '@/pages/dev/ui/FreeLlmApiPage';
import { TasksPage } from '@/pages/tasks';
import { HomePage } from '@/pages/home';
import { legacyTasksTarget, mapReferenceTarget, recipesReferenceTarget, tagsReferenceTarget } from '@/shared/lib';

const AcceptanceLogin =
  import.meta.env.DEV && import.meta.env.MODE === 'acceptance' ? lazy(() => import('./AcceptanceLogin')) : null;

const DevReportPage = lazy(() =>
  import('@/pages/dev/DevReportPage').then(({ DevReportPage }) => ({ default: DevReportPage })),
);
const DailyReportDetailPage = lazy(() =>
  import('@/pages/dev/ui/DailyReportDetail').then(({ DailyReportDetail }) => ({ default: DailyReportDetail })),
);

/** Без параметров корень — главная; прежние ссылки на задачи и планы сохраняют весь query. */
function RootPage() {
  const { search } = useLocation();
  const legacy = legacyTasksTarget(search);
  return legacy ? <Navigate to={legacy} replace /> : <HomePage />;
}

/** Старые ссылки на карту (в том числе с точками в адресе) ведут в раздел «Мир и ресурсы» */
function MapRedirect() {
  const { search } = useLocation();
  return <Navigate to={mapReferenceTarget(search)} replace />;
}

/** Справочные каталоги сохраняют прежние адреса совместимыми переходами. */
function ReferenceRedirect({ target }: { target: (search: string) => string }) {
  const { search } = useLocation();
  return <Navigate to={target(search)} replace />;
}

/** Прежний адрес документа на всю страницу: /docs теперь — страница файлов */
function OldDocRedirect() {
  const { id = '' } = useParams();
  return <Navigate to={`/doc/${id}`} replace />;
}

/** Бывшая страница конструктора построек теперь ведёт в библиотеку схем. */
function BuilderRedirect() {
  return <Navigate to="/schematics" replace />;
}

export default function App() {
  const nick = useNick();
  const saveNick = useSaveNick();
  const [changingNick, setChangingNick] = useState(false);

  useStartData();

  // Сайтовый источник ассетов задаётся один раз при инициализации приложения —
  // до любого рендера схем: для 2D и адаптера источника 3D-пакета.
  useEffect(() => {
    setDefaultSource(getSiteSource());
  }, []);

  const save = (n: string) => {
    saveNick(n);
    setChangingNick(false);
  };

  if (!nick) return <NickDialog onSave={save} />;

  return (
    <BrowserRouter>
      {AcceptanceLogin && (
        <Suspense fallback={null}>
          <AcceptanceLogin />
        </Suspense>
      )}
      <Header nick={nick} onChangeNick={() => setChangingNick(true)} />
      <VisitTracker />
      <ErrorBoundary>
        <Routes>
          <Route path="/" element={<RootPage />} />
          <Route
            path="/tasks"
            element={
              <KeyRequired section="Задачи">
                <TasksPage />
              </KeyRequired>
            }
          />
          <Route
            path="/docs"
            element={
              <KeyRequired section="Документы">
                <FilesPage />
              </KeyRequired>
            }
          />
          <Route path="/files" element={<Navigate to="/docs" replace />} />
          <Route
            path="/doc/:id"
            element={
              <KeyRequired section="Документы">
                <DocPage />
              </KeyRequired>
            }
          />
          <Route path="/docs/:id" element={<OldDocRedirect />} />
          <Route path="/schematics" element={<SchematicsPage />} />
          <Route path="/builder" element={<BuilderRedirect />} />
          <Route path="/datapacks" element={<DatapacksPage />} />
          <Route path="/recipes" element={<ReferenceRedirect target={recipesReferenceTarget} />} />
          <Route path="/tags" element={<ReferenceRedirect target={tagsReferenceTarget} />} />
          <Route path="/reference" element={<ReferencePage />} />
          <Route path="/addons" element={<AddonsPage />} />
          <Route path="/addons/:id" element={<AddonPage />} />
          <Route path="/updates" element={<UpdatesPage />} />
          <Route path="/freshness" element={<FreshnessPage />} />
          {/* Статистика — только по прямой ссылке, в меню её нет */}
          <Route path="/stats" element={<StatsPage />} />
          <Route
            path="/dev"
            element={
              <KeyRequired section="Разработка">
                <DevPage />
              </KeyRequired>
            }
          />
          <Route
            path="/dev/models"
            element={
              <KeyRequired section="Разработка">
                <WorkerFrame>
                  <ModelCatalog />
                </WorkerFrame>
              </KeyRequired>
            }
          />
          <Route
            path="/dev/models/:provider/:subprovider/:model"
            element={
              <KeyRequired section="Разработка">
                <WorkerFrame>
                  <ModelPage />
                </WorkerFrame>
              </KeyRequired>
            }
          />
          <Route
            path="/dev/providers"
            element={
              <KeyRequired section="Разработка">
                <WorkerFrame>
                  <ProvidersList />
                </WorkerFrame>
              </KeyRequired>
            }
          />
          <Route
            path="/dev/providers/:provider"
            element={
              <KeyRequired section="Разработка">
                <WorkerFrame>
                  <ProviderPage />
                </WorkerFrame>
              </KeyRequired>
            }
          />
          <Route
            path="/dev/freellmapi"
            element={
              <KeyRequired section="Разработка">
                <WorkerFrame>
                  <FreeLlmApiPage />
                </WorkerFrame>
              </KeyRequired>
            }
          />
          <Route
            path="/dev/tasks/:task/reports/:file"
            element={
              <KeyRequired section="Разработка">
                <Suspense fallback={<p role="status">Загрузка отчёта…</p>}>
                  <DevReportPage />
                </Suspense>
              </KeyRequired>
            }
          />
          <Route
            path="/dev/executors"
            element={
              <KeyRequired section="Разработка">
                <WorkerFrame>
                  <ExecutorsPage />
                </WorkerFrame>
              </KeyRequired>
            }
          />
          <Route
            path="/dev/services"
            element={
              <KeyRequired section="Разработка">
                <WorkerFrame>
                  <ServicesPage />
                </WorkerFrame>
              </KeyRequired>
            }
          />
          <Route
            path="/dev/daily-reports/:id"
            element={
              <KeyRequired section="Разработка">
                <Suspense fallback={<p role="status">Загрузка сводки…</p>}>
                  <DailyReportDetailPage />
                </Suspense>
              </KeyRequired>
            }
          />
          <Route
            path="/dev/executor/:id"
            element={
              <KeyRequired section="Разработка">
                <WorkerFrame>
                  <ExecutorPage />
                </WorkerFrame>
              </KeyRequired>
            }
          />
          <Route
            path="/dev/agent/:provider"
            element={
              <KeyRequired section="Разработка">
                <AgentRedirect />
              </KeyRequired>
            }
          />
          <Route path="/map" element={<MapRedirect />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ErrorBoundary>
      {changingNick && <NickDialog initial={nick} onSave={save} onCancel={() => setChangingNick(false)} />}
      <KeyDialog />
      <Onboarding />
      <TooltipLayer />
      <ToastLayer />
      <ConfirmLayer />
    </BrowserRouter>
  );
}
