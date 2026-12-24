import {
  parseQueueCapabilities,
  validateQueueReceipt,
  type QueueCommand,
  type QueueReceipt,
} from './serviceQueueCommands';
import type { WorkspaceSnapshot } from './workspaceAudit';
import { createControlGate } from './controlGate';
import { OCW, projectTasks, servicePath, validServiceFields, type ServiceTask } from './ocw';
import type { PassiveStats } from './passiveStats';
import type { WorkerSpeedProbeSnapshot } from './speedProbe';
import { getToken } from 'firebase/app-check';
import { appCheck, auth, authReady, PACK_SERVER_URL } from '@/shared/api';

/**
 * Задачи разработки живут не в Firestore, а на сервере сборки (SQLite, /dev/…) — чтобы журнал работ агентов
 * не тратил бесплатный лимит чтений. Вход — тот же анонимный вход сайта (+ App Check), ник — подпись.
 * План — docs/plans/dev-tracker.md.
 */

export type DevStatus = 'backlog' | 'todo' | 'queued' | 'doing' | 'review' | 'done' | 'dropped';
export type DevKind = 'feature' | 'fix' | 'refactor' | 'docs' | 'infra' | 'idea';
/**
 * Область задачи — свободный короткий ярлык. AREAS ниже — подсказки (частые области), но задача может
 * назвать свою: список проектов растёт быстрее, чем перечисление.
 */
export type DevArea = string;

export interface DevCheck {
  /** Номер внутри задачи; нет только у пунктов старого формата и ещё не созданной задачи */
  num?: number;
  text: string;
  done: boolean;
  doneAt?: number | null;
  doneBy?: string | null;
}

/** Операции над пунктами: всё вместе или ничего, rev задачи не меняется */
export interface CheckOps {
  done?: number[];
  undone?: number[];
  add?: string[];
  remove?: number[];
  edit?: { num: number; text: string }[];
}

export interface DevTask {
  serviceRef?: string;
  project?: string | null;
  _externalStatus?: string;
  id: number;
  title: string;
  body: string;
  kind: DevKind;
  area: DevArea | null;
  status: DevStatus;
  priority: number;
  assignee: string | null;
  branch: string | null;
  checklist: DevCheck[];
  /** Закрытая задача со старым чек-листом: только чтение */
  checklistLegacy?: boolean;
  author: string;
  createdAt: number;
  updatedAt: number;
  doneAt: number | null;
  /** Допуск воркера; отсутствие поля у старого сервера означает true */
  workerMayTake?: boolean;
  /** Момент постановки в очередь воркера — позиция в очереди (панель «Очередь воркера» пересортировывает) */
  queuedAt?: number | null;
  /** Поколение постановки, меняется только при новой постановке. */
  queueGeneration?: number | null;
  rev: number;
  /** только в списке */
  notes?: number;
  docs?: number;
  lastNoteAt?: number | null;
  /** Причина блокировки зависимостями (blocks), если задача не может быть начата */
  blockedReason?: string;
  /** В отчёте задачи есть раздел «Остаток / что не сделано» — жёлтый бейджик на карточке */
  reportGaps?: boolean;
}

export interface DevNote {
  id: number;
  task: number;
  author: string;
  kind: 'note' | 'status' | 'report';
  text: string;
  createdAt: number;
}

export interface DevDoc {
  id: number;
  task: number | null;
  title: string;
  content?: string;
  size?: number;
  author: string;
  createdAt: number;
  updatedAt: number;
  rev: number;
}

export interface DevLinkEnd {
  ref: string;
  type: 'task' | 'check' | 'doc' | 'note' | 'unknown';
  label?: string;
  task?: number | null;
  broken?: boolean;
  removed?: boolean;
  note?: string;
}

export interface DevLink {
  id: number;
  source: DevLinkEnd;
  target: DevLinkEnd;
  kind: 'mention' | 'related' | 'blocks';
  author: string;
  createdAt: number;
}

/** Вложение задачи: метаданные в SQLite сервера сборки, содержимое — на его диске (model/files.ts) */
export interface DevFile {
  id: string;
  task: number;
  name: string;
  type: string;
  size: number;
  sha256: string;
  author: string;
  createdAt: number;
}

export interface DevTaskFull {
  task: DevTask;
  notes: DevNote[];
  noteCount: number;
  docs: DevDoc[];
  links: DevLink[];
  /** нет у старого сервера */
  files?: DevFile[];
}

export const STATUSES: { value: DevStatus; label: string }[] = [
  { value: 'backlog', label: 'Потом' },
  { value: 'todo', label: 'Надо' },
  { value: 'queued', label: 'В очереди воркера' },
  { value: 'doing', label: 'В работе' },
  { value: 'review', label: 'Проверка' },
  { value: 'done', label: 'Готово' },
  { value: 'dropped', label: 'Отменена' },
];
export const KINDS: { value: DevKind; label: string }[] = [
  { value: 'feature', label: 'Фича' },
  { value: 'fix', label: 'Фикс' },
  { value: 'refactor', label: 'Рефакторинг' },
  { value: 'docs', label: 'Доки' },
  { value: 'infra', label: 'Инфра' },
  { value: 'idea', label: 'Идея' },
];
export const AREAS: { value: DevArea; label: string }[] = [
  { value: 'site', label: 'Сайт' },
  { value: 'mcp', label: 'MCP' },
  { value: 'addon', label: 'Аддоны' },
  { value: 'server', label: 'Сервер' },
  { value: 'pack', label: 'Сборка' },
  { value: 'app', label: 'Программа tfc' },
  { value: 'agents', label: 'Агенты' },
];
export const PRIORITY_LABEL = ['Низкая', 'Обычная', 'Высокая', 'Срочно'];
export const label = <T extends string>(list: { value: T; label: string }[], v: T | null) =>
  list.find((x) => x.value === v)?.label ?? '—';

/** Подпись области: известную переводим, свою свободную показываем как есть */
export const areaLabel = (v: string | null | undefined) => (v ? (AREAS.find((a) => a.value === v)?.label ?? v) : '—');

/** Живой снимок воркера (PUT/GET /dev/worker): публикует сам воркер, сайт читает с сервера сборки */
export interface WorkerTokens {
  input?: number;
  output?: number;
  reasoning?: number;
  cacheRead?: number;
  cacheWrite?: number;
}
/** Крупная подзадача плана: пункт чек-листа dev-задачи, по которому воркер публикует прогресс. */
export interface WorkerPlanItem {
  /** Номер пункта в чек-листе; нет у плана старого формата */
  num?: number;
  text: string;
  done?: boolean;
  /** 0…100 — заполнение секции, если исполнитель прислал оценку; иначе секция показывает shim */
  percent?: number;
}
export interface WorkerProgress {
  state?: string;
  sessionId?: string | null;
  startedAt?: number;
  updatedAt?: number;
  steps?: number;
  /** Накопленный расход дерева сессии при tokenUsageScope=session; старые воркеры присылали последний шаг. */
  tokens?: WorkerTokens | null;
  tokenUsageScope?: 'session';
  /** Токены последнего запроса основной сессии, отдельно от накопленного расхода. */
  contextTokens?: WorkerTokens | null;
  /** Лимит контекста текущей модели (из данных opencode); воркер может не присылать */
  contextLimit?: number | null;
  toolCalls?: number;
  lastTools?: { name?: string; title?: string; at?: number }[];
  lastText?: string;
  /** План попытки крупными подзадачами (копия чек-листа dev-задачи на момент публикации) */
  plan?: WorkerPlanItem[];
  error?: string;
}
interface WorkerEntry {
  devId: number;
  queueId: string;
  createdAt: number;
  attempts: number;
}
/** Display-only phase published by the worker for one supervised attempt. */
export type ExecutionPhase =
  | 'awaiting-dispatch'
  | 'dispatched'
  | 'physically-running'
  | 'drained-held'
  | 'held'
  | 'reconciling'
  | 'released'
  | 'unknown';
export interface WorkerExecutionPhase {
  schema: 1;
  queueId: string;
  devId: number;
  generation: number;
  attempt: number;
  executorId: string;
  phase: ExecutionPhase;
  observedAt: number | null;
}
export type CanonicalQueueState = 'empty' | 'held' | 'ready' | 'unknown';
/** Display-only canonical queue observation; never an admission or authorization source. */
export interface WorkerCanonicalQueueObservation {
  schema: 1;
  state: CanonicalQueueState;
  updatedAt: number | null;
  canonicalCount: number | null;
  archivalLocalPending: number | null;
}
export interface WorkerCurrent extends WorkerEntry {
  /** Ordinary-admission identity of the reserved attempt (new worker snapshots). */
  project?: string | null;
  queueGeneration?: number | null;
  executorId?: string | null;
  executionPhase?: WorkerExecutionPhase | null;
  systemdObservation?: { kind?: string; message?: string } | null;
  status: string;
  startedAt: number;
  attempt?: { number: number; startedAt: number; activeMs: number; branch?: string } | null;
  progress?: WorkerProgress | null;
}
/** Активная задача одного провайдера (параллельный слот воркера): публикуется в снимке. */
export interface WorkerActiveAgent {
  devId: number;
  queueId: string;
  provider: string;
  /** Номер исполнителя, независимо от шлюза */
  slot: number;
  status: string;
  startedAt: number | null;
  attempt?: { number: number; startedAt: number | null; branch?: string | null } | null;
  model: string | null;
  tier: string | null;
  reason: string | null;
  executionPhase?: WorkerExecutionPhase | null;
}
export type QueueExecutorId = 'shared' | 'main' | 'freellmapi';
export interface QueueExecutorTransferRequest {
  devId: number;
  queueGeneration: number;
  expectedRevision: number;
  executorId: QueueExecutorId;
  requestId: string;
}
export interface QueueExecutorTransferReceipt extends Omit<QueueExecutorTransferRequest, 'expectedRevision'> {
  ok: true;
  queueId: string;
  queueAssignmentRev: number;
}
export interface WorkerWaiting extends WorkerEntry {
  requestedExecutorId?: QueueExecutorId;
  queueGeneration?: number | null;
  queueAssignmentRev?: number;

  executorId?: string | null;
  eligibleExecutorIds?: string[];
  status: string;
  reason?: string | null;
  /** Провайдер, которому воркер назначил ждущую задачу; нет, если подбор ещё не выполнялся */
  provider?: string | null;
  providerReason?: string | null;
}
export interface WorkerHistoryEntry {
  executorId?: string | null;
  devId: number;
  queueId: string;
  number: number;
  startedAt: number;
  finishedAt: number | null;
  outcome: string;
  error?: string | null;
  /** Оговорка завершённой работы; технический исход попытки остаётся в outcome. */
  warning?: string | null;
  completionKind?: string | null;
}
/** Статус доступности модели политики воркера: каталог провайдера и результат контрольного запроса. */
export type WorkerModelStatus = 'available' | 'unavailable' | 'unverified' | 'disabled' | 'unsupported';

/** Одна модель из подписки воркера; provider — владелец каталога (nvidia, moonshotai, …). */
export interface WorkerModel {
  id: string;
  name: string;
  provider: string;
  /** Автор модели в нормализованном каталоге; сервис доступа хранится в provider. */
  owner?: string;
  /** Шлюз, если он опубликован в каталоге; отсутствие не заменяется предположением. */
  subprovider?: string | null;
  tier: 'S' | 'A' | 'B' | 'C';
  /** Короткий признак «доступна сейчас» (совместимость со старым воркером); подробнее — status. */
  enabled: boolean;
  /** Статус доступности; нет у снимка старого воркера. */
  status?: WorkerModelStatus;
  /** Причина и пояснение статуса. */
  reason?: string;
  /** Провайдеры, в каталогах которых есть модель (слоты/агрегаторы). */
  offered?: string[];
  /** Провайдер, которым модель проверялась контрольным запросом. */
  probeProvider?: string | null;
  /** Длительность контрольного запроса, мс. */
  durationMs?: number | null;
  /** Момент последней проверки, мс. */
  checkedAt?: number | null;
}

/**
 * Сводка каталога одного провайдера: сколько моделей и от каких владельцев/агрегаторов.
 * `owners` — плоский объект «владелец: сколько моделей»: сервер сборки обрезает снимок по
 * глубине, и вложенный массив объектов терялся бы при хранении.
 */
export interface WorkerCatalogEntry {
  provider: string;
  enabled: boolean;
  key: boolean;
  count: number;
  owners: Record<string, number>;
}

/** Таблица доступности моделей политики в снимке воркера (нет у снимка старого воркера). */
export interface WorkerAvailability {
  checkedAt?: number | null;
  checking?: boolean;
  error?: string | null;
  models: Array<{
    id: string;
    tier: string;
    owner: string;
    offered: string[];
    provider: string | null;
    status: WorkerModelStatus;
    reason: string;
    detail?: string | null;
    durationMs?: number | null;
    checkedAt?: number | null;
  }>;
  catalog: WorkerCatalogEntry[];
}

/** Один шлюз FreeLLMAPI (провайдер за спиной FreeLLMAPI — подпровайдер) во воркере. */
export interface FreellmapiGateway {
  /** Идентификатор шлюза (subprovider, через который идут модели). */
  id: string;
  /** Название шлюза для отображения. */
  name: string;
  /** Доступен ли шлюз сейчас. */
  available: boolean;
  /** Причина недоступности (пусто, если доступен). */
  reason: string | null;
  /** Модели шлюза в каталоге FreeLLMAPI (id без префикса провайдера). */
  models: string[];
  /** Идентификатор пула квоты шлюза (если отслеживается). */
  quotaPoolId: string | null;
  /** Лимиты шлюза (лимит/остаток/зарезервировано — как в конфигурации FreeLLMAPI). */
  limits: { limit?: number | null; remaining?: number | null; reserved?: number | null } | null;
}

/** Состояние слота FreeLLMAPI во воркере: модель, готовность, тир слота и квота. */
export interface WorkerFreellmapiQuota {
  /** Лимит токенов из конфигурации воркера (null — не задан, остаток неизвестен). */
  limit: number | null;
  /** Уже зарезервировано локальным учётом воркера. */
  reservedTokens: number;
  /** Остаток квоты (null, если лимит не задан). */
  remaining: number | null;
  /** Остаток неизвестен, потому что лимит не задан. */
  unknownRemaining: boolean;
}
/**
 * Состояние слота FreeLLMAPI во воркере: модель, готовность, тир слота и квота.
 * Сайт и воркер выкладываются отдельно, поэтому панель обязана переживать снимок старой версии:
 * до появления `quota`/`tier`/`candidates` воркер публиковал квоту плоскими полями (ниже).
 */
export interface WorkerFreellmapi {
  /** Включён ли второй слот FreeLLMAPI. */
  enabled: boolean;
  /** Текущая модель слота (id каталога без префикса провайдера). */
  model?: string | null;
  /** Модель готова к работе (ключ + каталог + контрольный запрос пройдены). */
  ready?: boolean;
  /** Слот помечен нерабочим после сбоя проверки. */
  failed?: boolean;
  /** Момент последней проверки каталога и модели. */
  checkedAt?: number | null;
  /** Сколько моделей в каталоге провайдера. */
  catalogCount?: number;
  /** Первые модели каталога, отсортированные по приоритету. */
  candidates?: string[];
  /** Ошибка последней проверки, если слот нерабочий. */
  error?: string | null;
  /** Пауза между попытками после неудачного контрольного запроса. */
  cooldownUntil?: number | null;
  /** Тир слота FreeLLMAPI (A, B или C); S зарезервирован за NVIDIA. */
  tier?: 'A' | 'B' | 'C' | null;
  /** Шлюзы FreeLLMAPI: подпровайдеры, через которые идут модели (нет в снимке старого воркера). */
  gateways?: FreellmapiGateway[] | null;
  /** Квота: лимит, резерв и остаток токенов (нет в снимке старого воркера). */
  quota?: WorkerFreellmapiQuota;
  /** Старая плоская форма квоты: лимит токенов. */
  limit?: number | null;
  /** Старая плоская форма квоты: зарезервировано локальным учётом. */
  reservedTokens?: number;
  /** Старая плоская форма квоты: остаток. */
  remaining?: number | null;
  /** Старая плоская форма квоты: остаток неизвестен (лимит не задан). */
  unknownRemaining?: boolean;
}

/** Статус техработ, установленный админом — виден на сайте даже когда воркер не на связи. */
export interface WorkerMaintenance {
  /** 'maintenance' — тех работы, 'update' — обновление, null — без техработ */
  status: 'maintenance' | 'update' | null;
  note?: string | null;
  updatedAt?: number;
  updatedBy?: string | null;
}

/** Состояние автообновления Open Code CLI в воркере (раздел openCodeAutoUpdate его конфигурации) */
export interface WorkerOpencodeState {
  /** Автопроверка версии включена в конфигурации воркера */
  enabled: boolean;
  /** Целевая версия из конфигурации; null — берётся тег latest */
  targetVersion: string | null;
  /** Интервал автопроверки, мс */
  intervalMs: number;
  /** Состояние проверки/обновления: unknown, current, queued-owner, applied, error */
  status: string;
  /** Установленная версия CLI, если её удалось определить */
  installedVersion: string | null;
  /** Номер задания обновления в очереди воркера */
  jobId: string | null;
  /** Ошибка последней проверки или обновления */
  error: string | null;
  /** Идёт проверка версии */
  checking: boolean;
  /** Сколько заданий обновления ждёт в очереди */
  pending: number;
}

/** Ответ воркера на постановку задания обновления Open Code CLI */
export interface WorkerOpencodeUpdateResult {
  /** current — обновление не требуется; queued-owner — задание ждёт владельца установки */
  status: string;
  jobId?: string | null;
  kind?: string;
  targetVersion?: string | null;
  installedVersion?: string | null;
  /** Команду обновления выполняет владелец установки (нужен root) */
  requiresRoot?: boolean;
  ownerCommand?: string | null;
  /** Dev-задача, в которую уходит отчёт об обновлении */
  devTaskId?: number | null;
  message?: string;
}

/** Одно измерение статистики модели, собранное обёрткой воркера за попытки. */
export interface WorkerModelStat {
  model: string;
  attempts: number;
  completed: number;
  failed: number;
  tokens: WorkerTokens | null;
  toolCalls: number;
  errors: number;
  toolErrors: number;
  delays: number;
  durationMs: number;
  lastAt: number;
}

/** Источник данных строки каталога — снимок воркера (bootstrap, явный источник). */
export interface ModelCatalogSource {
  kind: 'worker-snapshot';
  /** Момент последней проверки доступности моделей, мс */
  checkedAt: number | null;
}

/** Сводная оценка модели Q/R/S (из аналитики OCW server). */
export interface ModelRatingComponent {
  score: number | null;
  status: string;
  coverage: number;
}

/** Оценки Q/R/S модели. */
export interface ModelRating {
  q: ModelRatingComponent | null;
  r: ModelRatingComponent | null;
  s: ModelRatingComponent | null;
  confidence: 'high' | 'medium' | 'low' | null;
  coverage: number | null;
  /** Момент измерения, мс */
  measuredAt: number | null;
  /** Явный источник данных */
  source: string;
}

/** Строка каталога моделей: данные из снимка воркера + статистика + (опционально) рейтинг. */
export interface ModelCatalogRow {
  id: string;
  name: string;
  owner: string;
  provider: string;
  /** Подпровайдер / шлюз (для FreeLLMAPI — шлюз) */
  subProvider: string | null;
  tier: 'S' | 'A' | 'B' | 'C';
  enabled: boolean;
  status: WorkerModelStatus | null;
  reason: string | null;
  /** Контрольная проверка конкретного маршрута модели, не статистика попыток. */
  probe: ModelProbe;
  /** Средняя длительность попытки, включая инструменты и ожидание. */
  speedMsPerAttempt: number | null;
  /** Стабильность: доля успешных попыток 0..1 */
  stability: number | null;
  /** Средний объём ответа в токенах на попытку; не оценка качества. */
  qualityTokensPerAttempt: number | null;
  /** Есть адресная статистика; отсутствие измерений не равно нулю. */
  hasStats: boolean;
  statsKey: string | null;
  attempts: number;
  completed: number;
  failed: number;
  lastAt: number | null;
  source: ModelCatalogSource;
  rating: ModelRating | null;
}

/** Проверка обновления самого воркера: сравнение его версии с целевой (раздел workerUpdate конфигурации) */
export interface WorkerUpdateState {
  /** Проверка обновлений включена в конфигурации воркера */
  enabled: boolean;
  /** Идёт проверка новой ревизии воркера. */
  checking?: boolean;
  /** Целевая версия из конфигурации; null — цели нет */
  targetVersion: string | null;
  /** Момент последней проверки, мс */
  checkedAt: number | null;
  /** Текущая версия воркера */
  current: string | null;
  /** Известная целевая версия */
  latest: string | null;
  /** Доступно ли обновление (целевая версия новее текущей) */
  available: boolean;
  /** Сообщение о доступном обновлении */
  message: string | null;
  /** Ошибка последней проверки */
  error: string | null;
}

/** Фоновая работа воркера между задачами или параллельно текущей задаче. */
export interface WorkerBackgroundActivity {
  kind: 'checking-models' | 'checking-providers' | 'checking-updates' | 'updating-worker' | 'checking-cli';
  detail?: string;
  progress?: { checked?: number; total?: number; percent?: number };
}

export interface WorkerSnapshot {
  workspace?: WorkspaceSnapshot;
  workerEpoch?: number;
  statisticsProtocol?: string;
  qualityCases?: unknown;
  statisticsAt?: number | string;
  statisticsFailed?: boolean;
  stateVersion?: number;
  manualPaused?: boolean;
  host?: string;
  model?: string | null;
  modelReady?: boolean;
  paused?: boolean;
  error?: string | null;
  activity?: WorkerBackgroundActivity | null;
  /** Ошибка публикации снимка/сверки очереди — видна на сайте, пока не обновится успешно */
  syncError?: string | null;
  /** Статус техработ, установленный админом (виден даже когда воркер не на связи) */
  maintenance?: WorkerMaintenance | null;
  /** Состояние автообновления Open Code CLI (null — воркер его не публикует) */
  opencode?: WorkerOpencodeState | null;
  /** Проверка обновления самого воркера (null — воркер её не публикует) */
  update?: WorkerUpdateState | null;
  resources?: {
    reason?: string;
    memoryHighMiB?: number | null;
    memoryUsedMiB?: number;
    mode?: string;
    availableMiB?: number;
    swapFreeMiB?: number;
    memoryPsi?: number;
    minecraft?: boolean;
    checkedAt?: number;
  };
  current?: WorkerCurrent | null;
  currentByExecutor?: Record<string, WorkerCurrent | null>;
  activeByExecutor?: Record<string, WorkerActiveAgent | null>;
  /** Устаревший снимок по провайдерам. При двух исполнителях на одном маршруте запись неоднозначна. */
  activeByProvider?: Record<string, WorkerActiveAgent | null> | null;
  waiting?: WorkerWaiting[];
  /** Display-only observation of the canonical queue (new worker snapshots). */
  canonicalQueueObservation?: WorkerCanonicalQueueObservation | null;
  /** Зафиксированная миграция, не исполняемая очередь. */
  migrationQueue?: unknown;
  history?: WorkerHistoryEntry[];
  /** Все модели в подписке воркера с признаком доступности (опционально) */
  models?: WorkerModel[];
  /** Инстансы из реестра воркера в живом снимке (статус, текущая задача, длина очереди). */
  instances?: WorkerInstance[] | null;
  /** Таблица доступности моделей политики: статусы по каталогам провайдеров (нет у снимка старого воркера). */
  availability?: WorkerAvailability | null;
  /** Статистика по моделям, собранная обёрткой воркера (токены, ошибки, задержки, время). */
  stats?: WorkerModelStat[];
  /** Контрольные замеры скорости, отдельно от рабочих попыток и оценок качества. */
  speedProbe?: WorkerSpeedProbeSnapshot;
  passiveStats?: PassiveStats;
  /** Состояние слота FreeLLMAPI (второй слот воркера): модель, доступность, тир и квота. */
  freellmapi?: WorkerFreellmapi | null;
  /** Версия воркера (семвер из package.json воркера); null — версия неизвестна */
  version?: string | null;
  updatedAt?: number;
  publishedAt: number;
  publishedBy?: string;
}

/** Один инстанс из реестра воркера в живом снимке (§5, #680). */
export interface WorkerInstance {
  id: string;
  name: string;
  role: 'primary' | 'test';
  provider: string;
  status: 'idle' | 'busy' | 'paused' | 'offline';
  paused?: boolean;
  current: { devId: number; queueId?: string } | null;
  queueLen: number;
}

/** Событие транскрипта сессии воркера (session.jsonl попытки): текст ассистента, вызов инструмента, ошибка, конец */
export interface SessionEvent {
  k: 'text' | 'reasoning' | 'tool' | 'activity' | 'session' | 'step' | 'error' | 'end';
  /** v2 — полный снимок блока; id стабилен между обновлениями. */
  v?: 2;
  id?: string;
  sessionID?: string;
  parentID?: string;
  agent?: string;
  model?: string;
  tierNotice?: string;
  input?: string;
  output?: string;
  error?: string;
  truncated?: boolean;
  tokens?: number;
  /** мс с 1970 */
  t: number | null;
  text?: string;
  /** инструмент: имя, заголовок (команда, путь…), статус */
  name?: string;
  title?: string;
  status?: string;
  /** end: completed | failed | cancelled */
  outcome?: string;
}
/** События трансляции задачи (GET /dev/session?task=…), кроме snapshot */
export interface SessionLive {
  devId: number;
  attempt: number;
  /** Сменился — список начат заново (новый зритель, другая попытка) */
  gen: number;
  reset: boolean;
  /** Сколько событий ушло из кольца сервера до показанных */
  cut: number;
  events: SessionEvent[];
}
export interface SessionLogRequest {
  id: string;
  kind: string;
  devId: number;
  expiresAt: number;
}
export interface SessionSnapshot {
  devId: number;
  /** Воркер держит соединение с сервером сборки */
  online: boolean;
  live: { attempt: number; gen: number; cut: number; events: SessionEvent[] } | null;
  /** Кто-то уже спросил журнал и ждёт ответа */
  request: SessionLogRequest | null;
}
/** Итог по одной сессии дерева попытки (ведёт/ведёт исполнитель), прикладываемый воркером к финалу */
export interface SessionTokenUsage {
  /** Роль сессии в дереве: ведущий / исполнитель */
  role: string;
  /** Название сессии (заголовок) */
  title: string;
  /** Модель сессии */
  model: string | null;
  /** Статус сессии */
  status: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  /** Токены по категориям */
  tokens: {
    input: number;
    output: number;
    reasoning: number;
    cacheRead: number;
    cacheWrite: number;
  };
  /** Число шагов (запросов к модели) сессии */
  steps: number;
}
/** Завершённая попытка: итог лежит на сервере сборки и читается без воркера */
export interface SessionMeta {
  /** «запись очереди#номер попытки» — ключ для чтения */
  attempt: string;
  number: number;
  startedAt: number | null;
  finishedAt: number;
  outcome: string;
  warning?: string | null;
  completionKind?: string | null;
  /** Сколько событий сохранено; truncated — сколько ушло раньше хвоста */
  events: number;
  truncated: number;
  /** Итог по сессиям дерева попытки: null — старая попытка без итога от воркера */
  usage: SessionTokenUsage[] | null;
}
export interface SessionInfo extends Omit<SessionMeta, 'events'> {
  events: SessionEvent[];
}

export const BASE = PACK_SERVER_URL;

/** Роль текущего пользователя из Firebase custom claims (player / admin / …) — для админ-кнопок. */
export async function currentUserRole(): Promise<string | null> {
  const r = await auth?.currentUser?.getIdTokenResult();
  const role = r?.claims?.role;
  return typeof role === 'string' ? role : null;
}

export async function headers(): Promise<Record<string, string>> {
  await authReady;
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const idToken = await auth?.currentUser?.getIdToken();
  if (!idToken) throw new Error('Нет входа на сайт — задачи разработки доступны только с подключённым Firebase');
  h.Authorization = `Bearer ${idToken}`;
  if (appCheck) h['X-Firebase-AppCheck'] = (await getToken(appCheck, false)).token;
  return h;
}

/** Ошибка сервера; status 409 — запись изменилась после чтения */
export class DevError extends Error {
  status: number;
  /** Остаток, из-за которого сервер отказал в «готово» (409): пункты, предшественник, строки отчёта */
  gaps?: string[];
  constructor(message: string, status: number, gaps?: string[]) {
    super(message);
    this.status = status;
    this.gaps = gaps;
  }
}

export const WORKER_BASE = OCW ?? BASE;
function controlChannel() {
  if (typeof window === 'undefined' || !window.BroadcastChannel) return;
  try {
    return new BroadcastChannel('tfc-worker-control:' + (OCW ? 'direct:' : 'legacy:') + WORKER_BASE);
  } catch {
    return undefined;
  }
}
export const controlGate = createControlGate(!!OCW, controlChannel());
export function workerCall<T>(method: string, path: string, body?: object) {
  return call<T>(method, path, body, WORKER_BASE);
}
export async function readStatistics(epoch: number, signal: AbortSignal) {
  if (!OCW) throw new Error('Прямой API выключен');
  const res = await fetch(OCW + '/dev/worker/statistics?workerEpoch=' + epoch, {
    headers: await headers(),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (res.status === 204) return null;
  if (res.status !== 200) throw new DevError('Статистика временно недоступна', res.status);
  return res.json() as Promise<import('./workerStatistics').StatisticsFrame>;
}
export type ServiceDetail = ServiceTask & { apiVersion: string; notes?: { text: string; author?: string }[] };
export async function serviceDetail(id: string) {
  if (!OCW) throw new Error('Прямой API выключен.');
  const data = await call<ServiceDetail>('GET', servicePath(id), undefined, OCW, true);
  if (
    data?.apiVersion !== 'task-service/v1' ||
    data.id !== id ||
    !validServiceFields(data) ||
    (data.notes != null &&
      (!Array.isArray(data.notes) ||
        data.notes.some(
          (note) => typeof note?.text !== 'string' || (note.author != null && typeof note.author !== 'string'),
        )))
  )
    throw new Error('Ответ TaskService не соответствует запрошенной задаче.');
  return data;
}
export async function serviceQueueCapabilities() {
  if (!OCW) throw new Error('Прямой API выключен.');
  return parseQueueCapabilities(await call<unknown>('GET', 'tasks/queue/capabilities', undefined, OCW, true));
}
export async function serviceQueueCommand(command: QueueCommand) {
  if (!OCW) throw new Error('Прямой API выключен.');
  return validateQueueReceipt(command, await call<QueueReceipt>('POST', 'tasks/queue/commands', command, OCW, true));
}
export async function serviceQueue() {
  if (!OCW) throw new Error('Прямой API выключен.');
  const data = await call<{ apiVersion: string; tasks: ServiceTask[] }>(
    'GET',
    'tasks?state=queued&sort=queued_at',
    undefined,
    OCW,
    true,
  );
  const projected = projectTasks(data);
  if (data.tasks.some((t) => t.state !== 'queued' || !validServiceFields(t)))
    throw new Error('TaskService вернул некорректную очередь.');
  return { rows: data.tasks, numbers: projected.native.length ? null : projected.tasks.map((t) => t.id) };
}
export function listWorkerTasks() {
  return OCW
    ? call<{ apiVersion: string; tasks: ServiceTask[] }>('GET', 'tasks', undefined, OCW, true).then((data) => {
        const projected = projectTasks(data);
        if (!data.tasks.every(validServiceFields)) throw new Error('TaskService вернул некорректный список задач.');
        return projected;
      })
    : devApi.list().then((tasks) => ({ tasks, native: [] as ServiceTask[] }));
}
async function call<T>(method: string, path: string, body?: object, base = BASE, service = false): Promise<T> {
  const guarded =
    base === WORKER_BASE &&
    (!OCW || method !== 'GET') &&
    (path === 'worker' ||
      path.startsWith('worker/') ||
      path === 'session/log' ||
      path === 'queue' ||
      path === 'tasks/queue/commands' ||
      /^tasks\/\d+\/requeue$/.test(path));
  const start = controlGate.generation();
  const write = method !== 'GET';
  const check = () => {
    if (!guarded) return;
    const reason = controlGate.rejection(start, write);
    if (reason) throw new DevError(reason, 409);
  };
  let res: Response;
  try {
    const authHeaders = await headers();
    check();
    res = await fetch(`${base}/${service ? '' : 'dev/'}${path}`, {
      redirect: (OCW && base === OCW) || guarded ? 'error' : 'follow',
      cache: guarded || service ? 'no-store' : undefined,
      method,
      signal: AbortSignal.timeout(20_000),
      headers: authHeaders,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if (e instanceof DevError) throw e;
    check();
    if (OCW && base === OCW) throw new DevError('Нет ответа OCW. Проверьте подключение.', 0);
    throw new DevError(`Сервер задач разработки не отвечает (${(e as Error).message})`, 0);
  }
  const out = await res.json().catch(() => {
    if (OCW && base === OCW && res.ok && (path.startsWith('worker/commands/') || /\/(pause|resume)$/.test(path)))
      throw new DevError('Ответ OCW получен не полностью.', 0);
    return {};
  });
  if (guarded) {
    if (res.status === 409) {
      const reason = controlGate.reject(out?.code);
      if (reason) throw new DevError(reason, 409);
    }
    check();
  }
  if (!res.ok && OCW && base === OCW)
    throw new DevError(
      res.status === 409
        ? 'Состояние изменилось. Обновите снимок.'
        : res.status === 403 || res.status === 401
          ? 'Нет доступа к OCW. Проверьте вход и права.'
          : 'Ошибка OCW. Проверьте подключение.',
      res.status,
    );
  if (!res.ok) throw new DevError(out.error ?? `${res.status} ${res.statusText}`, res.status, out.closureGaps);
  return out as T;
}

export type TaskPatch = Partial<
  Pick<DevTask, 'title' | 'body' | 'kind' | 'area' | 'status' | 'priority' | 'assignee' | 'branch' | 'workerMayTake'>
>;

const taskCache = new Map<number, DevTaskFull>();
const cacheTask = (full: DevTaskFull) => {
  taskCache.delete(full.task.id);
  taskCache.set(full.task.id, full);
  if (taskCache.size > 40) taskCache.delete(taskCache.keys().next().value!);
  return full;
};

export const devApi = {
  cached: (id: number) => taskCache.get(id) ?? null,
  list: () => call<{ tasks: DevTask[] }>('GET', 'tasks').then((r) => r.tasks),
  queuedTasks: () => call<{ tasks: DevTask[] }>('GET', 'tasks?status=queued&order=queue').then((r) => r.tasks),
  get: (id: number) => call<DevTaskFull>('GET', `tasks/${id}?notes=200`).then(cacheTask),
  create: (t: TaskPatch & { title: string; checklist?: DevCheck[] }, by: string) =>
    call<DevTaskFull>('POST', 'tasks', { ...t, by }).then(cacheTask),
  /** force + note — закрыть «готово» с оговоркой, когда остаток остаётся (причина уходит в журнал) */
  update: (id: number, baseRev: number, patch: TaskPatch & { force?: boolean; note?: string }, by: string) =>
    call<DevTaskFull>('PATCH', `tasks/${id}`, { ...patch, baseRev, by }).then(cacheTask),
  checks: (id: number, ops: CheckOps, by: string) =>
    call<DevTaskFull>('POST', `tasks/${id}/checks`, { ...ops, by }).then((f) => {
      const old = taskCache.get(id);
      if (old) cacheTask({ ...old, task: { ...old.task, checklist: f.task.checklist, checklistLegacy: undefined } });
      return f;
    }),
  remove: (id: number, baseRev: number) =>
    call('DELETE', `tasks/${id}?baseRev=${baseRev}`).then((result) => {
      taskCache.delete(id);
      return result;
    }),
  note: (id: number, text: string, by: string) => call<DevTaskFull>('POST', `tasks/${id}/notes`, { text, by }),
  /** Порядок очереди воркера: полный список queued-задач, первая — выполняется следующей */
  reorderQueue: (ids: number[], by: string) => call<{ tasks: DevTask[] }>('POST', 'queue', { ids, by }),
  /** Вернуть задачу в очередь воркера после сбоя (из любого состояния, кроме уже в очереди) */
  requeue: (id: number, by: string) => call<DevTaskFull>('POST', `tasks/${id}/requeue`, { by }),
  /** Живой снимок воркера; null — воркер ещё не публиковал состояние */
  workerSnapshot: () => workerCall<{ worker: WorkerSnapshot | null }>('GET', 'worker').then((r) => r.worker),
  /** Адресное назначение одной ожидающей записи, без изменения порядка очереди. */
  transferExecutor: (queueId: string, body: QueueExecutorTransferRequest) =>
    workerCall<QueueExecutorTransferReceipt>('PUT', `worker/queue/${encodeURIComponent(queueId)}/executor`, body),
  /** Управление конкретным ID: сервер подтверждает адресата и состояние, тело запроса не нужно. */
  executorControl: (id: string, operation: 'pause' | 'resume') =>
    workerCall<{ executorId: string; paused: boolean }>(
      'POST',
      `worker/executors/${encodeURIComponent(id)}/${operation}`,
    ),
  /**
   * Поставить весь воркер на паузу: новые задачи не берутся, текущая доигрывает.
   * Ответ — тело worker.status() воркера (снимок состояния после паузы).
   */
  workerPause: () => workerCall<{ worker: WorkerSnapshot | null }>('POST', 'worker/pause'),
  /**
   * Возобновить воркер после паузы: снова берёт задачи из очереди.
   * Ответ — тело worker.status() воркера (снимок состояния после возобновления).
   */
  workerResume: () => workerCall<{ worker: WorkerSnapshot | null }>('POST', 'worker/resume'),
  /**
   * Поставить или снять статус техработ (админ): 'maintenance' — тех работы, 'update' — обновление,
   * null — снять статус. Виден на сайте даже когда воркер не на связи.
   */
  workerMaintenance: (body: { status: string | null; note?: string | null }) =>
    workerCall<{ worker: WorkerSnapshot | null }>('PUT', 'worker/maintenance', body),
  /**
   * Поставить задание обновления Open Code CLI в очередь воркера вручную — работает и при выключенном
   * автообновлении (force). Версия из body.version; пусто — целевая из конфигурации воркера.
   */
  workerOpencodeUpdate: (body: { version?: string | null; force?: boolean }) =>
    workerCall<WorkerOpencodeUpdateResult>('POST', 'worker/opencode-update', body),
  /** Статистика по моделям, собранная обёрткой воркера. */
  workerStats: () => workerCall<{ stats: WorkerModelStat[] }>('GET', 'stats').then(({ stats }) => stats),
  /** Модели и таблица доступности из снимка воркера (GET /dev/worker). */
  modelsList: () =>
    workerCall<{ worker: WorkerSnapshot | null }>('GET', 'worker').then((r) => ({
      models: r.worker?.models ?? [],
      availability: r.worker?.availability ?? null,
    })),
  /** Завершённые сессии воркера по задаче — итоги попыток на сервере сборки, свежие сверху */
  sessions: (id: number) => workerCall<{ sessions: SessionMeta[] }>('GET', `sessions/${id}`).then((r) => r.sessions),
  session: (id: number, attempt: string) =>
    workerCall<{ session: SessionInfo }>('GET', `sessions/${id}/${encodeURIComponent(attempt)}?v=2`).then(
      (r) => r.session,
    ),
  /** Попросить у воркера журнал попытки (последние 256 КиБ); ответ придёт в трансляцию задачи */
  requestLog: (id: number) =>
    workerCall<{ request: SessionLogRequest }>('POST', 'session/log', { task: id }).then((r) => r.request),
  doc: (id: number) => call<{ doc: DevDoc }>('GET', `docs/${id}`).then((r) => r.doc),
  createDoc: (task: number, title: string, by: string) =>
    call<{ doc: DevDoc }>('POST', 'docs', { task, title, content: '', by }).then((r) => r.doc),
  saveDoc: (id: number, baseRev: number, patch: { title?: string; content?: string }, by: string) =>
    call<{ doc: DevDoc }>('PATCH', `docs/${id}`, { ...patch, baseRev, by }).then((r) => r.doc),
  /** Что стоит за ссылкой; сайту нужна только задача записи журнала */
  noteTask: (ref: string) =>
    call<{ task: { id: number } }>('GET', `open?ref=${encodeURIComponent(ref)}`).then((r) => r.task.id),
  link: (from: string, to: string, kind: 'related' | 'blocks', by: string) =>
    call('POST', 'links', { from, to, kind, by }),
  unlink: (from: string, to: string, kind: DevLink['kind']) =>
    call('DELETE', `links?${new URLSearchParams({ from, to, kind })}`),
  /** Подготовить всю ветку зависимостей задачи (предшественников) для отправки воркеру */
  prepareDependencies: (
    id: number,
    by: string,
    opts?: { executor?: string; projects?: string[]; expectedRev?: number; idempotencyKey?: string },
  ) => call<{ ids: number[]; changed: boolean }>('POST', `tasks/${id}/prepare`, { ...opts, by }),
};

export interface ModelProbe {
  checkedAt: number | null;
  durationMs: number | null;
}

/** Только результат выполненного контрольного запроса по маршруту. */
export function workerModelProbe(model: WorkerModel): ModelProbe {
  const hasResult = model.status === 'available' || model.status === 'unavailable';
  const checkedAt = model.checkedAt;
  if (!hasResult || checkedAt == null || !Number.isFinite(checkedAt) || checkedAt <= 0) {
    return { checkedAt: null, durationMs: null };
  }
  const durationMs = model.durationMs;
  return {
    checkedAt,
    durationMs: durationMs != null && Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : null,
  };
}

/** Разворачивает предложения модели по сервисам доступа, сохраняя автора отдельно. */
export function workerCatalogModels(models: WorkerModel[]): WorkerModel[] {
  return models.flatMap((model) => {
    const providers = [...new Set(model.offered?.length ? model.offered : [model.probeProvider ?? model.provider])];
    return providers.map((provider) => {
      const verified = model.probeProvider ? model.probeProvider === provider : providers.length === 1;
      return {
        ...model,
        owner: model.owner ?? model.provider,
        provider,
        subprovider: model.subprovider || null,
        status: verified ? model.status : 'unverified',
        reason: verified ? model.reason : 'Контрольный запрос через этот сервис не опубликован',
        checkedAt: verified ? model.checkedAt : null,
        durationMs: verified ? model.durationMs : null,
      };
    });
  });
}

/** Точное сопоставление ключей writer/телеметрии; неоднозначные и повторные записи не складываются. */
export function workerModelStat(
  models: WorkerModel[],
  stats: WorkerModelStat[],
  model: WorkerModel,
): WorkerModelStat | undefined {
  const sameId = models.filter((entry) => entry.id === model.id);
  const route = (entry: WorkerModel) => `${entry.provider}::${entry.subprovider || ''}`;
  const providerRoutes = new Set(sameId.filter((entry) => entry.provider === model.provider).map(route));
  const allRoutes = new Set(sameId.map(route));
  const keys = new Set([`${model.provider}::${model.subprovider || ''}::${model.id}`]);
  // Текущий writer хранит provider:fullModel, где fullModel = access provider + '/' + catalog id.
  if (providerRoutes.size === 1 && !model.subprovider) keys.add(`${model.provider}:${model.provider}/${model.id}`);
  // Старый простой model id допустим лишь при единственном известном маршруте.
  if (allRoutes.size === 1 && !model.subprovider) keys.add(model.id);
  const matches = stats.filter((entry) => keys.has(entry.model));
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * Каталог моделей: объединяет модели из снимка воркера со статистикой попытки.
 * Рейтинги Q/R/S из аналитики OCW server пока недоступны через pack-сервер —
 * rating = null, источник явно указан как снимок воркера.
 */
export async function modelCatalog(snapshot?: WorkerSnapshot | null): Promise<ModelCatalogRow[]> {
  const { models: publishedModels, availability } = snapshot
    ? { models: snapshot.models ?? [], availability: snapshot.availability }
    : await devApi.modelsList();
  const models = workerCatalogModels(publishedModels);
  const stats = snapshot?.stats ?? (await devApi.workerStats());
  const source: ModelCatalogSource = {
    kind: 'worker-snapshot',
    checkedAt: availability?.checkedAt ?? null,
  };

  return models.map((m) => {
    const stat = workerModelStat(models, stats, m);
    const attempts = stat?.attempts ?? 0;
    const completed = stat?.completed ?? 0;
    const failed = stat?.failed ?? 0;
    const durationMs = stat?.durationMs ?? null;
    const tokensOut = stat?.tokens?.output ?? null;

    return {
      id: m.id,
      name: m.name,
      owner: m.owner ?? m.provider,
      provider: m.provider,
      subProvider: m.subprovider ?? null,
      tier: m.tier,
      enabled: m.enabled,
      status: m.status ?? null,
      reason: m.reason ?? null,
      probe: workerModelProbe(m),
      speedMsPerAttempt: attempts > 0 && durationMs != null ? durationMs / attempts : null,
      stability: attempts > 0 ? completed / attempts : null,
      qualityTokensPerAttempt: attempts > 0 && tokensOut != null ? tokensOut / attempts : null,
      hasStats: stat != null,
      statsKey: stat?.model ?? null,
      attempts,
      completed,
      failed,
      lastAt: stat?.lastAt ?? null,
      source,
      rating: null,
    };
  });
}

/** Предшественники задачи: P блокирует T (source=P, target=T). Возвращает номера P. */
export function blockingPredecessors(full: DevTaskFull): number[] {
  const id = full.task.id;
  return [
    ...new Set(
      full.links
        .filter(
          (l) =>
            l.kind === 'blocks' &&
            l.target.type === 'task' &&
            l.target.task != null &&
            (l.target.task === id || l.target.ref === '#' + id) &&
            l.source.type === 'task' &&
            l.source.task != null &&
            l.source.task !== id,
        )
        .map((l) => l.source.task!),
    ),
  ];
}

/** Предшественники, которые ещё не в очереди и не done — нужно подготовить перед отправкой задачи воркеру. */
export async function predecessorsNotReady(full: DevTaskFull): Promise<Array<{ id: number; title: string }>> {
  const out: Array<{ id: number; title: string }> = [];
  for (const pid of blockingPredecessors(full)) {
    const pf = await devApi.get(pid);
    if (pf.task.status !== 'queued' && pf.task.status !== 'done') {
      out.push({ id: pid, title: pf.task.title });
    }
  }
  return out;
}

/** Результат паузы/возобновления воркера: тело worker.status() — снимок состояния воркера */
export type WorkerControlResult = Awaited<ReturnType<typeof devApi.workerPause>>;

/** Исход daily report v1: пройден / провален / неизвестен. */
export type DailyReportOutcome = 'passed' | 'failed' | 'unknown';

/** Итог приёмки daily report v1: пройдена / провалена / в ожидании / неизвестен. */
export type DailyReportAcceptance = 'passed' | 'failed' | 'pending' | 'unknown';

/** Одна daily report v1 в списке — без сырых payload и без деталей по задачам. */
export interface DailyReport {
  /** Стабильный ID отчёта внутри Dev (ссылка /dev/daily-reports/:id). */
  id: string;
  /** Дата отчёта (YYYY-MM-DD по серверному часовому поясу). */
  date: string;
  /** Начало периода (Unix ms). */
  periodStart: number;
  /** Конец периода (Unix ms). */
  periodEnd: number;
  /** Часовой пояс периода (IANA, например Europe/Moscow). */
  timeZone: string;
  /** Количество задач в периоде. */
  tasksCount: number;
  /** Количество попыток в периоде. */
  attemptsCount: number;
  /** Исход: пройден / провален / неизвестен. */
  outcome: DailyReportOutcome | null;
  /** Приёмка: пройдена / провалена / в ожидании / неизвестен. */
  acceptance: DailyReportAcceptance | null;
  /** Частичные данные — не все источники отчитались. */
  partial: boolean;
  /** Пропущенные данные — источник не доступен. */
  missingData: boolean;
  /** Ссылки на задачи Dev, связанные с отчётом. */
  devIds: number[];
  /** Безопасные идентификаторы свидетельств (не сырые файлы/пути). */
  evidenceIds: string[];
  /** Момент создания записи. */
  createdAt: number;
}

/** Детали выбранного дня — развёрнутый отчёт без сырых payload. */
export interface DailyReportDetail extends Omit<DailyReport, 'devIds' | 'evidenceIds'> {
  /** Задачи Dev с статусами в периоде. */
  tasks: Array<{ id: number; title: string; status: string; area: string | null }>;
  /** Попытки выполнения с outcomes. */
  attempts: Array<{ id: string; taskId: number; outcome: string; createdAt: number }>;
  /** Ссылки на проверяемые свидетельства (без сырых payload). */
  evidence: Array<{ id: string; label: string; kind: string }>;
  /** Человекочитаемое пояснение частичности/отсутствия данных. */
  note?: string | null;
}

/** Закрытый маршрут daily report v1 (базовый клиент задачи #961, только сайт). */
export const dailyReportApi = {
  /** Список daily report v1, свежие сверху. */
  list: () => call<{ reports: DailyReport[] }>('GET', 'daily-reports').then((r) => r.reports),
  /** Детали выбранного дня. */
  get: (id: string) =>
    call<{ report: DailyReportDetail }>('GET', `daily-reports/${encodeURIComponent(id)}`).then((r) => r.report),
};
