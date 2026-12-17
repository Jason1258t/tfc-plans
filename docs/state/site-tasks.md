# State: Player tasks, plans, files and development

Part of [STATE.md](../STATE.md); [site topic index](site.md). UI labels are quoted in Russian as they appear in the code.

## Dev section improvements

- Task cards expose «Воркеру разрешено брать задачу» (`workerMayTake`, default true); edits use the task revision.
  Disable it after removing the task from the queue. Queue buttons are hidden for forbidden tasks; manual work
  remains available. A blocked task can wait in the queue: before choosing it the worker asks the tracker to
  prepend its permitted dependency chain, preserving the tail. A busy/forbidden dependency leaves the queue unchanged.

- The worker queue has its own tab «Очередь воркера» (`?section=queue`, `ui/WorkerQueuePanel`): every `queued`
  task in execution order — the order is the server's `queued_at`. Dragging a row by its handle or using ↑/↓
  sends the full new order to `POST /dev/queue`; arrows also work on mobile and with a keyboard. A drop shows
  the insertion position and refuses if the queue changed during dragging. A second pair of arrows moves a task
  straight to the front or the end of the queue. Each row offers «Снять с очереди»
  (back to `todo`) and shows resource waits with their reason. The autonomous OpenCode Worker pulls
  tasks in this order; a task is put into the queue by the «Передать воркеру» button in the task card and in the
  task row itself.
- The task row (`DevPage`) carries the worker button next to the copy button, so the card does not have to be
  opened: «Передать воркеру» for `backlog`/`todo`, «Снять с очереди» for `queued`, and «Вернуть в очередь»
  (`POST /dev/tasks/:id/requeue`, confirmed) for `doing`/`review` — a task the worker took and abandoned returns to
  the end of the queue with its checklist, journal and branch intact. The list updates from the server answer;
  refusals (forbidden tasks, a queue that changed) arrive as a notification.
- The worker tab is a dark, locally themed agent workspace in both site themes, with Inter and IBM Plex Mono,
  a local-time dot clock, a live action capsule (Dots Engine Agent status patterns), and coloured connectivity.
  Orbit marks queue synchronisation; circular Plasma reproduces the Focus example for a matching queue.
- Worker connectivity, model, resources and queue sync live in a floating card on the left of the worker tab.
  Resources include the reason for throttling, the adaptive cgroup budget and its consumption; sufficient host RAM
  removes the ceiling even while Minecraft is running. The execution indicator distinguishes running, memory
  throttling, critical freeze, queue pause, background checks, idle and stale state; API connectivity remains a
  neutral separate label. `snapshot.activity` names provider/model checks, worker updates and Open Code CLI checks,
  with only the progress published by the worker. A running task stays the main status; concurrent background
  activity appears separately, including on a paused queue. Without a task, an active check replaces the idle
  placeholder. Older snapshots fall back to `availability.checking`, `update.checking` and `opencode.checking`.
  The gear opens a settings overlay with model/resource details and CLI update controls; the admin-only technical
  status buttons live inside that dialog. Pause/resume stays outside, and interactive controls are outside the drag
  header. A manual technical status is separate from connectivity and actual execution. Policy details live in the README of the worker repository (`opencode-worker`).
  From 1280 px the page widens to 1560 px and reserves a 380 px rail plus a 24 px gap, keeping the card clear of
  the current task, queue and controls by default. Page heading and tabs stay above both areas. Drag the card's
  header to move it, or focus it and use arrow keys (Shift for larger steps). The browser remembers its position;
  double-clicking the header or pressing Home/Enter/Space returns it to the rail. Moving, resizing the window or
  expanding the card keeps it within the viewport below the site header. Below 1280 px the card stays in the page
  flow above the current task. Its original typography, spacing and indicators are preserved; task dialogs cover it.
  Queue rows place kind, area and wait metadata below the title, leaving more room for the task name and its controls.
  The workspace heading and idle card are compact; tabs and outcome filters scroll within their own area on small screens.
  - «Модели воркера» (`ui/WorkerModels`) shows the worker's model policy with real availability. The worker publishes
    `models[].status`/`reason` plus an `availability` table built from provider catalogs and control requests; the widget
    renders «Доступна», «Недоступна», «Не проверена», «Провайдер выключен», «Нет в каталоге». A snapshot from an older
    worker without `availability` falls back to the former `enabled` flag. «Подробно» groups models by tier with the
    reason, last check and duration, and lists provider/aggregator catalogs with model counts by owner — what each slot
    actually offers. Availability is not selection: «не проверена» or an offer from a disabled slot is a normal state, and
    the configured model is not the only one the catalog has. In the worker panel the widget is compact and links to the
    full catalogue («Все модели» → `/dev/models`); the old `WorkerStats` table is removed — its data now lives in the
    catalogue.

- Каталог моделей (`/dev/models`, `ui/ModelCatalog`) — список «Провайдер | подпровайдер | Модель» со строкой-плашкой:
  скорость генерации (мс/попытка), рейтинг стабильности (доля успешных), рейтинг качества (токенов на попытку) и тир.
  Данные берутся с pack-сервера: модели и статистика — из снимка воркера (`GET /dev/worker`, `GET /dev/stats`).
  Есть сортировка по любому рейтингу (клик по заголовку) и фильтр по провайдеру. Там, где измерений ещё мало, вместо нуля
  показывается «—». Клик по строке открывает страницу модели. В строке видны источник данных, момент проверки и причина
  недоступности модели; неопределённые значения не показываются как 0.

- Above the queue, `ui/WorkerActivity` shows a full-width «Текущая задача» card:
  attempt, elapsed active time, steps, tool calls, tokens, «Прогресс работы» and the live transcript with
  «Свежий лог». Token statistics with `tokenUsageScope=session` accumulate the main session and its executors,
  including resumed history; context occupancy uses only the main session's latest request and includes cache reads/writes.
  Older worker snapshots are labelled «Токены последнего шага» instead of claiming session totals.
  Progress sections are the large subtasks from the task checklist (`ui/WorkerProgressBar`):
  completed items are filled, the first open one is the current shim (or a partial fill when an executor reports
  a percent), the rest stay empty; a failed attempt marks only the current item. Without a plan the bar keeps one
  shim section instead of a section per model step — the step count is in «Шаги». Below the queue, «История попыток» lists the latest snapshot's attempts (up to 30), with task
  titles, start/end times, duration, outcomes and the full error supplied by the snapshot. Outcome filters and
  «Показать все» keep the list compact. «Открыть отчёт» loads that attempt's saved transcript and latest message
  on demand, without a live subscription or a connection to the worker; an unavailable report offers a retry.
  History badges reconcile the latest attempt of each task with its tracker status. A task marked `done` with
  a failed attempt, `reportGaps` or a completion warning shows yellow «Готово с оговоркой» and no requeue action;
  its technical attempt outcome remains in the report. Earlier failed attempts and failures of unfinished tasks
  stay red. The same presentation appears on the agent page and in the task's session list, using already loaded
  tasks. «С оговоркой» is a separate history filter; a completed attempt carrying a warning also uses this badge.
  The task dialog matches warning metadata from the loaded snapshot by the complete `queueId#number` key;
  older sessions outside that snapshot still use the task's `reportGaps` and completion status.
  Session logs live on this panel, outside the task dialog. `WorkerTranscript` renders both live and saved
  sessions as an OpenCode terminal pane: IBM Plex Mono with Latin/Cyrillic, themed semantic colours, Markdown
  assistant text, collapsible published reasoning and tools with input/output/error, steps and timestamps.
  The v2 reducer updates stable block ids; old transcripts append as before. Lazily loaded Dots Engine
  matrices mark worker connectivity, execution, queue sync, pending requests and live tool/reasoning blocks.
  The transcript header reflects explicit generation/reasoning/tool activity; connectivity is separate. Reduced motion uses a
  static mark; work indicators stop offline/end/history. An unavailable queue uses a static light-grey dot crescent on a barely visible matrix.
  The blinking face remains available as the reusable `WaitingFace` component. Scrolling up pauses following; «К последнему» restores it.
  Truncation is labelled; the existing raw log request remains available. Confirmed child sessions carry
  agent/model labels and the attempt's tier-selection notice; their completed content has independent replay.
  The API keeps a snapshot-based text view for already-open older clients (without `v=2`).
- The worker status card carries a queue sync indicator (`ui/WorkerActivity/QueueSync`) instead of a copy of the
  waiting list: it compares the worker's waiting entries with the site's `queued` order by `devId`, excluding the
  current task already accepted by the worker (environment preparation precedes the site's `doing` transition). Same list and
  order — purple Focus «Очередь синхронизирована»; different — blue Orbit «Ожидаем синхронизацию очереди» and a «Показать очередь воркера» button that expands the queue the worker holds now, with positions
  and wait reasons. With a stale snapshot or the task list not loaded yet the queue is unknown (grey) and there is no
  button — the worker may be ahead. Worker entries stay visible there even when the tracker task is already `doing`
  (for example, between retries) and is absent from the editable `queued` list.
- Game reports (`tfc report`) live in `/dev` tabs «Краш-репорты» · «Логи» (`?section=crash|log`); old report links
  redirect, stored files and report ids are unchanged. CLI/MCP generate `/dev?report=…` links. The tabs read
  players' reports from the pack server (`pages/dev/model/reports.ts`: list on mount and on focus, download with
  size check, delete) — `/dev` does not subscribe to Firestore `files`; «Файлы» does not list report docs
  (`report.kind`).
- Stand reports have their own tab «Отчёты стенда» (`?section=stand`): name, time, author, decision summary,
  acceptance verdict and ZIP download with logs, frames and scenario scripts. Search includes the decision and job ID;
  report links select and highlight their row. This is a downloaded copy of the worker catalogue, refreshed automatically;
  rows offer copying the link and downloading the archive. Reports use the pack server, without Firestore reads.
- `/dev` attachments live on the pack server: `features/task-files` gallery and list take a `FileSource` (default:
  the Firestore store for players' tasks), `pages/dev/model/files.ts` uploads (XHR progress, SHA256), reads with
  size/hash check, downloads and deletes; files come with the task, limit 50 MiB. No global Firestore `files`
  subscription is needed for dev tasks or report tabs.
- Dev tasks use the same picker, drop, clipboard paste, compression, progress/errors and download/delete UI as
  player tasks. `dev:<id>` is the local upload-queue key; attachment metadata and content live on the pack server,
  tracker data in SQLite. New-task files upload after creation; deleting a task removes its files first, with
  file-list/upload readiness checks.
- The attachments of a dev task are one big field (`features/task-files`: `FileZone` + `TaskFiles`): drop a file
  anywhere in it — images go to the gallery, the rest to the file list. An ordinary ZIP stays `.zip` — it is NOT
  renamed to `*.report.zip` just to be viewed. Only a file explicitly named `*.report.zip` (a special report created
  explicitly, e.g. via `dev_file_put report=true`) opens in the report viewer
  `/dev/tasks/:task/reports/:file`; the `.report.zip` suffix identifies the report attachment. Agents name a report
  the same way (`dev_file_put report=true`); an ordinary archive stays `.zip`.
  The shared file viewer (`features/file-viewer`) reads original paths, an image gallery and read-only text/Markdown
  from the archive in the browser; binary files can be downloaded individually.
- The dev task window (`pages/dev/ui/DevTaskDialog`) keeps its logic in two hooks — `pages/dev/model`
  `useDevTaskDialog.ts` (load, draft, save, checklist, notes) and `useDevTaskFiles.ts` (attachments). Fields: status,
  kind, area and priority in one row, assignee and branch in the next. Area is a free-form short label: the field
  suggests the frequent areas and those already used in tasks, but a new one is accepted (server and MCP too). The
  footer holds «Удалить» and «Отменить задачу» (status «Отменена» — the task stays in the closed list and can be brought
  back by the status field). For a new task the fields sit collapsed under «Остальные поля: вид · область · важность».
  «Исполнитель воркера» выбирается из живого снимка воркера (`instances[]` — инстансы реестра с ролями основной/тестовый
  и провайдером); если в снимке нет реестра, остаётся свободное поле. Адресованная задача попадает только кNamed
  инстансу, неадресованную берёт основной.
- A new dev task starts with one free-form field (up to 60,000 characters, including pasted text) and a separate
  attachment zone. «Создать» also works without Gemini: the first nonempty line becomes the title, the beginning
  of the text becomes the short description. The complete original text is attached as `исходный-запрос.md` after
  creation, alongside the selected files. «Остальные поля» includes manual card preparation.
- «Разобрать» (`pages/dev/ui/DevSmartDraft`) sends the free-form text and pending attachments to Gemini and opens
  the proposed title, description, kind, area, priority and checklist for review. Unclear points come back as
  questions. Changing the source text clears the proposed card; «Отменить разбор» restores the previous card.
  Fast models are tried in order, at most 30 seconds each; an exhausted quota, overload or timeout moves to the
  next model. «Остановить» cancels waiting without losing text or attachments, and late answers cannot replace
  the draft. «Найти ссылки» uses Google Search grounding and offers appending found pages to the description.
  Accepted: AI input is bounded to the first 10 attachments, up to 3 PNG/JPEG/WebP images of 2.5 MB each and 40,000
  characters of file text, at most 20,000 per file, to bound request size. All attachments are saved regardless.
- The task window also lists the worker's sessions of the task: «Сессии · N» with the attempt number, its outcome,
  start and end time, and the token spend of that session (`pages/dev/ui/DevSessions`, `model/useTaskSessions`).
  The pack server now returns the token summary the worker attaches to each finished attempt (`GET /dev/sessions/:taskId`
  carries `usage` per attempt — role, title, model, status, times, tokens by category and steps), so the site no
  longer downloads transcripts to count tokens. Each session row shows a compact widget (total tokens and share of the
  task) and expands into a per-category breakdown (input, output, reasoning, cache read/write) with steps and share.
  An overall summary above the list sums every session. Older attempts without a server summary keep the previous
  client-side calculation from the transcript (first eight automatically, the rest on request).
- The links section in a dev task card starts collapsed and shows the number of links.
- Dev task descriptions use the live Markdown editor with preview and inline task toggles; there are bug/addon
  description templates, editable checklist text with a progress count, and close protection for pending files and
  unsent notes.
- Task list keeps an in-memory cache across navigation and refreshes every 10 seconds while visible. Open tasks
  refresh without replacing unsaved edits. Sending operations show progress; errors retain the draft.
- The reviewed card description uses the shared live Markdown editor with bounded height. Its creation limit is
  2400 characters on client and server (accepted — the complete source text is an attachment and detailed plans
  live in documents). Going over the limit shows «Вынести описание в .md-файл». New-task free-form input has its
  own larger limit above and never turns a paste into a file while typing. In existing-task description editing,
  pasted text from 800 characters becomes a `.md` attachment, with an explicit notice.
- Checklist and journal collapse; only the last five completed checklist entries are shown initially, with a toggle
  for the rest. Journal has its own scroll area.
- Reports use `<DATA_DIR>/reports.db` + `reports/<sha256>` (`lib/reports.mjs`), uploaded by `tfc report`;
  the site reads them through the pack server (`FileReport` in `entities/file`). Row: type
  label, size, author, time, file count, note, inner file names, task link; buttons copy-for-agent
  (`Отчёт «…» — tfc-report:<id> — …/dev?report=<id>`), download, delete. `?report=<id>` opens the right tab,
  highlights and scrolls to the row.

## Сводка исполнителей

- На вкладке «Задачи» раздела `/dev` над списком задач показана сводка исполнителей (`ui/AgentList`, `AgentList`): все инстансы из живого снимка воркера в одном списке — основной и тестовые, роль видна в каждой строке.
- По каждому исполнителю: имя и роль, статус (готовит к работе / работает / пауза / нет связи), текущая задача со ссылкой на карточку (`/dev?task=<id>`), длина его очереди, модель и тир, а также оценки модели из каталога (#683): скорость (мс/попытка), стабильность (доля успешных) и качество (токенов на попытку). Если замеров ещё нет — показывается «—».
- Старый снимок воркера без реестра инстансов показывает прежние два слота провайдеров (NVIDIA и FreeLLMAPI) как раньше.
- Клик по строке исполнителя открывает страницу агента (`/dev/agent/<провайдер>`); клик по текущей задаче открывает карточку задачи.
- Переходы по задаче ведут на `/dev?task=<id>` (карточка задачи), а не на несуществующий `/dev/tasks/<id>`.

## Страницы провайдеров

- Список интегрированных провайдеров — `/dev/providers` (`ui/ProvidersList`, `ProvidersList`): состояние каждого
  провайдера (готов или причина), число моделей в каталоге, объём попыток за сутки и неделю. Вход — из панели воркера
  (клик по строке исполнителя) и из каталога моделей (кнопка «Страница провайдера» при фильтре по провайдеру).
- Страница отдельного провайдера — `/dev/providers/:provider` (`ui/ProviderPage`, `ProviderPage`): готовность
  провайдера и причина, если не готов; модель и тир; объём работы (попытки, успешные и ошибки, задачи за сутки и
  неделю, токены по категориям); скорость (токенов в секунду, время выполнения); модели с доступностью, тиром и
  ссылкой на страницу модели; лимиты и квота за период. Ключи, адрес прокси и содержимое worker.env в ответы API
  не попадают. Нет данных — честные пустые состояния.
- Страница агента `/dev/agent/:provider` (`ui/AgentPage`, `AgentRedirect`) остаётся входом на страницу основного
  инстанса этого провайдера — при загрузке перенаправляет на `/dev/executor/<id>` основного инстанса (`role: primary`).
  Если в снимке воркера нет реестра инстансов — ведёт на страницу провайдера `/dev/providers/:provider`.
- Страница инстанса исполнителя `/dev/executor/:id` (`ui/ExecutorPage`, `ExecutorPage`) — полная активность воркера
  этого инстанса: шапка с именем, ролью, провайдером, моделью, состоянием и причиной; активность — токены по категориям
  и по сессиям (формат итога — #686), время — длительность и простой, попытки, шаги; консоль — живой вывод текущей
  попытки (`WorkerSession`), отчёты прошлых (`WorkerAttemptReport`); своя история попыток (только попытки этого
  инстанса) со ссылкой на задачу; своя очередь (ждущие задачи с его провайдером); оценки скорости и качества (#683),
  когда они есть.

## Страница модели

- Страница отдельной модели — `/dev/models/:provider/:subprovider/:model` (`ui/ModelPage`, `ModelPage`): ключ «провайдер | подпровайдер | модель»; каждая часть ключа кодируется отдельно, поэтому слэш в id модели и пустой подпроваридер не ломают маршрут.
- Шапка: провайдер, подпровайдер, модель, внутренний тир S/A/B/C и доступность из снимка воркера; источник — снимок воркера (GET /dev/worker) и статистика попыток (GET /dev/stats).
- Объём работы: попытки, завершённые, ошибки, шаги, токены по категориям (вход/выход/рассуждения/кеш), время выполнения, момент последней попытки.
- Скорость: токенов в секунду, мс на попытку, задержки; время до первого токена (TTFT) и замеры зонда скорости (#673) — «нет данных», пока модель не публиковала замеры.
- Стабильность: доля завершённых попыток, доля сбоев, ошибок на попытку; ошибки 429 снимком воркера не выделяются отдельно; доступность за период — статус из снимка.
- Качество: рейтинг Q/R/S, доверие, охват, свежесть — «нет данных», полная аналитика доступна только через OCW сервер (#761, #763).
- Бенчмарки: зонд скорости (#673) и оценка качества (#674) — «нет данных» без настроенного OCW сервера.
- Лимиты и квота: квота модели не отслеживается снимком на уровне модели; для FreeLLMAPI — квота шлюза на странице провайдера.
- Тир и рекомендация: внутренний тир и общая характеристика тира; персонализированная рекомендация — после оценки качества #765.
- История за период: переключатель сутки/неделя, попытки за период, пустое состояние, когда данных нет. Данные — статистика попыток (#672).
- Связанные данные: исполнители этого провайдера из реестра инстансов воркера (ссылки на страницы исполнителей) и последние попытки воркера из снимка; кнопки «К каталогу моделей» и «Страница провайдера».
- Вход: из каталога моделей (клик по строке) и со страницы провайдера (таблица моделей).

## Страница FreeLLMAPI

- Страница FreeLLMAPI — `/dev/freellmapi` (`ui/FreeLlmApiPage`, `FreeLlmApiPage`): второй слот воркера,
  шлюзы (подпровайдеры FreeLLMAPI) и их модели, доступность и причина, квота, скорость. Шлюзы берутся из
  снимка воркера (`freellmapi.gateways[]`); статичная таблица «топовые модели — провайдеры и заявленные лимиты»
  убрана (не источник истины).
- Неподключённые шлюзы — списком по рекомендованности из исследований #641
  (`freellmapi-providers.md`, `freellmapi-connection-plan.md`, итоговый отчёт): что это, квота, нужна ли карта,
  шаги подключения. Подозрительные проекты (#663) не попадают в список.
- Подключение нового шлюза — подготовленная инструкция для хозяина: управление шлюзами через API воркера не
  доказано контрактом #671, шлюз добавляется на стороне FreeLLMAPI. Ключ в форму не вводится, не попадает в
  логи, снимки и ответы API.
- Состояние подключения видно на странице: отправлено, проверяется, готов, ошибка с причиной — по снимку
  воркера (`freellmapi.enabled/ready/failed/checkedAt/error`).
- Ключи и адреса прокси в ответы API не попадают.

## Dev task indicators

- Every priority has a coloured dot using the theme's `--imp-*` scale: low grey, normal blue, high amber, urgent
  red; its Russian label is available through a tooltip and accessibility text. The task editor shows the same
  indicator beside «Важность».
- Checklist progress in task rows and the editor uses a circular indicator, percentage and completed/total count.
  Empty checklists have no indicator.

## Documents (file storage)

`/docs` (`/files` points there): whole storage in one list — search by name, author, task and schematic, filter by
kind, upload without a task, download, delete. Rule: schematic-library sources cannot be deleted from here.

Service reports belong to [development](#dev-section-improvements), not this file list.

## Tasks and plans

- Tasks: list, priority, Elo comparison («Что важнее?»: full ranking list, ⇅ between neighbour rows swaps their
  ratings, equal ratings → the raised one gets +1), groups (drag in the left list to reorder — writes `order`;
  desktop only, HTML5 DnD), resource checklist, attachments and gallery, place on the map.
- **Листинг пользователей**: справочник ников `users/{ник}` — пишется при каждом заходе (firstSeen/lastSeen, uid).
  В левом меню задач — раздел «Люди»: участники с их открытыми задачами, клик фильтрует список по человеку.
  «Исполнитель» в задаче — поле с подсказкой известных ников (можно вписать любой) плюс «Взять себя»/«Отказаться».
  Позволяет назначить задачу любому игроку/агенту, а потом сказать «запусти работу по назначенным задачам»
  (MCP `tasks_list assignee=…` уже умеет; `users_list` показывает участников).
- **Окно задачи**: важность, статус, группа, исполнитель и «Где» — одной компактной строкой без подписей (значки
  внутри полей). «Где» видно в строке меты («Где: x z или город»); у заданного места — чип с координатами и ссылка
  на карту значком; на узком экране важность уходит на свою строку и переносится по кнопкам. Порядок окна:
  название → мета → описание → планы → файлы → «Ресурсы и чеклист» (чеклист последним). Кнопка «Новый план» ставит
  план в очередь (строка-предпросмотр «План: <название>», крестик отменяет), кнопка в подвале меняет подпись на
  «Создать с планом».
- **Разделитель списка как в исходнике**: план или описание, набранное «1)», в просмотре рисуется со скобкой
  (у ol ставится data-delim по строке исходника, CSS-счётчик добавляет «)»), «1.» — с точкой, вложенные — «2.1)».
  В живом редакторе маркер вне курсора берёт разделитель из исходника (пакет cm-live-markdown).
- **Letter lists «а) / б)»**: not CommonMark, so `Markdown` pre-processes the source — a letter marker `X)` becomes
  `1)` of the same width (nesting by indent is unchanged), `ol[data-letters]` / `li[data-mark]` take the letter from
  the original source line, CSS shows `attr(data-mark)`. A list starts at a block start with any letter or
  mid-paragraph with `a)` / `а)`; then any letter; not inside fenced code; only `)` (so «т. е.» stays text). Task
  boxes `а) [ ]` toggle (TASK_BOX knows letters). Editor side — cm-live-markdown `letterLists`: Enter continues with
  the next letter and shifts the rest, Tab/Backspace/Ctrl+Enter work.
- **Task image gallery**: saved images and images of a new-task draft are one list, so a draft thumbnail also opens
  the full-screen view (the view says «не загружено — появится после создания задачи»). Hovering a thumbnail shows
  a cross that deletes the image after a confirmation (the view's trash does the same); on touch screens the cross
  is always visible.
- Sync status (`src/shared/api/sync.ts` + `SyncBadge`): Firestore uses a persistent local cache, so a browser that
  can't reach the server (e.g. failing App Check) silently shows its own copy; the site signals it (badges below).
  Subscriptions listen with metadata: header badge «нет связи» (fromCache > 6 s or `navigator.onLine` false, with
  unsent count), «отправка» (pending > 1.5 s), «ошибка сохранения» (rejected write, dismissable); a clock on a task
  card while its write is pending. To reproduce without a real outage: Firestore `disableNetwork` / `enableNetwork`.
  The host's PC that cannot pass App Check is undiagnosed (tracked as #435).
- Copy-for-agent button on each task row (`TaskRow`, small, faint until row hover): copies
  `Задача «title» — id <id> — <origin>/?task=<id>`. MCP `resolve` (task_get/artifact_get etc.) extracts the id from
  such a string or a `?task=`/`?doc=` link.
- Plans (Markdown docs) with items and a Gemini agent; `- [ ]` checkboxes toggle by click in view mode (plans and
  task descriptions).
- **Images in plans**: paste / drop / «Картинка» button → `prepareFile` (WebP ≤ 2560 px, as task attachments) →
  firestore-files with the plan's `taskId` (so they also show in the task gallery; deleting there breaks the plan
  image). Markdown `![подпись](file:<id>)`, placeholder `uploading:<key>` while loading (`src/lib/planImages.ts`);
  `Markdown` renders `file:` images everywhere; works in both the textarea and the live editor. Uploads carry meta
  `artifactId` (owner plan). On closing the plan (unmount / `pagehide`) files this editor saw and whose links are
  gone are deleted — not on every autosave, so Ctrl+Z can't resurrect a link to a deleted file. On opening, owned
  files without links older than 10 min are swept (crash, removal by another player).
- **When an image file is deleted**: the rule is «no references left» — before deleting, the site searches all plans
  and task descriptions; the file goes only if **no** plan and **no** task refers to it. The `artifactId` /
  `descTaskId` in the metadata is the «native» owner — a hint which files to check, not a condition for deletion
  (the pure rule is in `src/lib/planImageRefs.ts`). An image copied into another plan or task description survives
  deletion of the source plan and disappears together with the last reference; deleting a task works the same way.
  The sweep on opening also picks up files whose owner was deleted; it runs only when the list of plans and tasks is
  loaded fresh from the server — from the cache it may be incomplete. Accepted: guide bodies are not searched (the
  guide editor has no image upload) — a link to a file in a guide is not protected from deletion.
- **Live editor** (CodeMirror 6 `LiveMarkdown`, enabled wherever editing is switched on explicitly — read-only views
  stay `Markdown`: plans open in «Просмотр», guides open read-only; the plan textarea is live only with `?live=1`
  in the URL, stored in `localStorage` as `tfc_live_md`, `?live=0` turns it off). Lazy chunk ~100 KB gzip (`markdown()` is
  avoided — it pulls HTML/CSS/JS highlighting, +70 KB). Hides marks outside the cursor: headings, emphasis, links,
  items `[[id]]` (chips), checkboxes (clickable), bullets, quotes, hr, images; Enter continues lists. Tables render
  as a block widget (`StateField`, React `Markdown` inside) outside the cursor; click → raw row. Commands:
  Tab/Shift+Tab nest/outdent list items with their children (ordered renumbering of the first item; Shift+Tab at top
  level removes the marker), Tab/Shift+Tab move between table cells, Backspace right after a marker removes it,
  Ctrl+B/I/E, Ctrl+Shift+X, Ctrl+K link, Ctrl+Enter checkbox. Nested list markers: ordered items show outline
  numbers «3.1.», «3.2.1.», bullets repeat the dot per level «• •» — in `Markdown` (CSS counters, `ol start` →
  `counter-reset`; applies to every Markdown view on the site) and in `LiveMarkdown` (widget from the syntax tree);
  the source stays plain `1.` / `-`. Real IME and mobile keyboards are untested — host's check, #435.
- `MarkdownField` (lazy `LiveMarkdown` in a bordered field) is used in: plan «Текст», task description «Править»
  (autosave after 800 ms, like plans), guide editor form, schematic description, pack update notes, recipe hints.
  `onMediaChange` reports image srcs; `useTextImages` shares upload + cleanup for plans (meta `artifactId`) and task
  descriptions (meta `descTaskId`, files also carry `taskId` → shown in the task gallery). Deleting a task deletes
  its files unless another plan or task still refers to them.
- Autosave never clears «dirty» while newer edits are pending (`ArtifactPane`, also the textarea) — otherwise the
  old text is pulled back from Firestore for ~0.6 s and could merge with new typing (deleted list items «came
  back»). `LiveMarkdown` ignores its own echoed value.
- **Package `cm-live-markdown`**: the editor lives in its own repo https://github.com/Jason1258t/cm-live-markdown
  (sibling folder `../cm-live-markdown`): core `liveMarkdown(options)` without React, `cm-live-markdown/react`
  wrapper, `@codemirror/*` as peers, demo (`npm run demo`), Russian README. Site side —
  `src/components/LiveMarkdown/` only passes options: item token `[[id|4]]` (redrawn by `refreshLivePreview` after
  `loadItems`), images `file:`/`uploading:` via `imageSrc`, tables via our `Markdown`, Russian phrases;
  colours/fonts — `--lmd-*` variables in `markdown.css`. The site uses `^0.1.7`, which has: a standalone line
  `--- Label ---` renders a labeled divider and a standalone `--` renders an em dash outside the cursor (source
  unchanged; code, links, tables and custom tokens are excluded from dash replacement); `[text]`, `[text][]`,
  `[text][label]` and `![alt]` without a URL and without a matching `[label]: url` definition stay plain text
  (brackets visible, inline formatting inside still works; Ctrl+click ignores them — matches react-markdown's view);
  escapes (`\[`, `\*`…) hide the backslash outside the cursor.
- Release process: bump in the package, tag, push, then the user publishes — the npm account has 2FA
  (`npm publish --otp=…` is the user's step; npm stages the release until it is approved on npmjs.com, leaving a
  `0.0.0-stage` placeholder version) — then `npm i cm-live-markdown@^x` here. `npm publish` 404 = expired npm login
  (`npm whoami` → 401): `npm login` first.
