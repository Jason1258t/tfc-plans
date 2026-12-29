# State: Player tasks, plans, files and development

Part of [STATE.md](../STATE.md); [site topic index](site.md). UI labels are quoted in Russian as they appear in the code.

## Dev section improvements

- «Разработка» (`/dev`) links to [Forge Spirits](https://forge-spirits.duckdns.org:28789/) in a new tab.
  The panel has its own sign-in. The site reads tasks and reports from the pack server and sends no credentials
  or task parameters to the panel. Old worker routes return to «Задачи». Existing `queued` tasks show
  «В очереди»; the editor cannot put new tasks in that state.
- `pages/dev/model/useDevNavigation` handles deep links to tasks, checklist items, notes, documents and reports.
  `useDevTaskFilters` owns the search, area suggestions, counts, sorting and the separate «Потом» group.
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
  The shared viewer opens ordinary ZIPs from /docs and report ZIPs from /dev. It reads only the selected entry for
  image/text/Markdown/PDF/DOCX previews; nested archives and unsupported or oversized entries are download-only.
- The dev task window (`pages/dev/ui/DevTaskDialog`) keeps its logic in two hooks — `pages/dev/model`
  `useDevTaskDialog.ts` (load, draft, save, checklist, notes) and `useDevTaskFiles.ts` (attachments). Fields: status,
  kind, area and priority in one row, assignee and branch in the next. Area is a free-form short label: the field
  suggests the frequent areas and those already used in tasks, but a new one is accepted (server and MCP too). The
  footer holds «Удалить» and «Отменить задачу» (status «Отменена» — the task stays in the closed list and can be brought
  back by the status field). For a new task the fields sit collapsed under «Остальные поля: вид · область · важность».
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
