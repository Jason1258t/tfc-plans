# handoff.md — подзадача 2 (tfc-pack-read → Code Mode)

## Что готово

1. **Создан `scripts/mcp/code-mode-read.mjs`** — экспортирует все 75 read-инструментов tfc-pack-read как именованные async-функции `(args) => Promise<string | { text, images[] }>`. Handler'ы берутся из `tools.mjs` (те же самые, что использует `server-read.mjs`), поэтому ответы идентичны MCP-версии. Инструменты не зависят от транспорта — можно вызывать напрямую: `import { item_get } from './code-mode-read.mjs'`.
2. **Обновлён `scripts/mcp/server-read.mjs`** — импортирует `* as cm` из `code-mode-read.mjs` и строит `byName` с `handler: cm[t.name]`, беря `name`/`description`/`inputSchema` из `TOOLS_READ` (tools-read.mjs). MCP-сервер продолжает использовать те же handler-функции; ответы идентичны.
3. **Scratchpad `/tmp/scratchpad-read.mjs`** — импортирует модуль, проверяет, что все 75 экспортов — async-функции, вызывает 8 инструментов (`items_search`, `item_get`, `recipes_for`, `guide_get`, `jar_find`, `mods_list`, `tag_members`, `reference_get`) и сравнивает с прямым чтением файлов/jar. **Результат: 8/8 пройдено, 0 неудач.**
4. **`npx oxlint scripts/mcp`** — без ошибок (только старый warning в `tools.mjs`, не трогал).
5. **`npx prettier --write`** на `code-mode-read.mjs` и `server-read.mjs` — выполнено (`code-mode-read.mjs` без изменений, `server-read.mjs` отформатирован).
6. **Обновлён `scripts/mcp/AGENTS.md`** — раздел «Code layout» дополнен строками для `code-mode-read.mjs` и `server-read.mjs`. `docs/mcp.md` не менялся (структура инструментов, имена, описания, схемы не изменились).

## Что НЕ трогал (границы подзадачи 2)

- `server.mjs` (объединённый сервер) — не в этой подзадаче.
- write-инструменты (`guide_put`, `task_create`, `stand_submit` и др.) — подзадача 3.
- `scripts/mcp-dev/` и `scripts/mcp-ocw/` — подзадачи 4 и 5.
- Öffentliche API инструментов (имена, описания, схемы) — не менялись.

## Где остановился / что дальше

- Подзадача 2 завершена: модуль создан, сервер использует его, scratchpad прошёл, lint/prettier OK, handoff.md написан.
- Дальше (не в этой подзадаче): подзадача 3 — Code Mode версия `tfc-pack-write` (записывающие инструменты).

## Подзадача 3 (tfc-pack-write → Code Mode)

### Что готово

1. **Создан `scripts/mcp/code-mode-write.mjs`** — экспортирует все 18 write-инструментов tfc-pack-write как именованные async-функции `(args) => Promise<string | { text, images[] }>`:
   `guide_put`, `config_propose`, `quest_chapter_put`, `task_create`, `task_update`, `artifact_put`, `datapack_put`, `schematic_put`, `schematic_print_recheck`, `addon_version_put`, `addon_devserver`, `pack_devserver`, `pack_client`, `stand_submit`, `addon_stand`, `stand_wait`, `stand_runtime`, `schematic_print_check`.
   Handler'ы берутся из `tools.mjs` (те же самые, что использует `server-write.mjs`), ответы идентичны MCP-версии. Инструменты не зависят от транспорта — можно вызывать напрямую: `import { guide_put } from './code-mode-write.mjs'`.

2. **Обновлён `scripts/mcp/server-write.mjs`** — импортирует `* as cm` из `code-mode-write.mjs` и строит `byName` с `handler: cm[t.name]`, беря `name`/`description`/`inputSchema` из `TOOLS_WRITE` (tools-write.mjs). MCP-сервер продолжает использовать те же handler-функции; ответы идентичны. `baseRevision` проверка сохранена (не менялась — handler'ы те же из `tools.mjs`).

3. **Scratchpad `/tmp/scratchpad-write.mjs`** — импортирует модуль, проверяет, что все 18 экспортов — AsyncFunction с arity=1. **Результат: 18/18 пройдено, 0 неудач.** Запись в Firestore не вызывалась — только экспорт и сигнатура.

4. **`npx oxlint scripts/mcp`** — без ошибок (только старый warning в `tools.mjs`, не трогал).

5. **`npx prettier --write`** на `code-mode-write.mjs` и `server-write.mjs` — выполнено (оба файлы без изменений, уже отформатированы).

6. **Обновлён `scripts/mcp/AGENTS.md`** — раздел «Code layout» дополнен строками для `code-mode-write.mjs` и `server-write.mjs`. Публичный API инструментов (имена, описания, схемы) не менялся. `docs/mcp.md` не менялся.

### Что НЕ трогал (границы подзадачи 3)

- `server.mjs` (объединённый сервер) — не в этой подзадаче.
- `server-read.mjs`, `code-mode-read.mjs` — подзадача 2, не менялись.
- read-инструменты (tfc-pack-read) — не в этой подзадаче.
- `scripts/mcp-dev/` и `scripts/mcp-ocw/` — не трогал.
- Firestore write через baseRevision — не ломал (handler'ы те же из tools.mjs).

### Где остановился / что дальше

- Подзадача 3 завершена: модуль создан, сервер использует его, scratchpad прошёл, lint/prettier OK, handoff.md обновлён.
- Дальше (не в этой подзадаче): подзадача 4 и 5 (mcp-dev, mcp-ocw).

## Подзадача 4 (tfc-plans-dev → Code Mode)

### Что готово

1. **Создан `scripts/mcp-dev/code-mode-dev.mjs`** — экспортирует все 30 инструментов tfc-plans-dev как именованные async-функции `(args) => Promise<string | { text, images[] }>`:
   `git_state`, `worktree_add`, `worktree_preview`, `commit`, `ship`, `hooks_smoke`, `worktree_remove`,
   `dev_file_get`, `dev_file_put`, `dev_list`, `dev_get`, `dev_create`, `dev_update`, `dev_note`, `dev_doc_put`,
   `dev_check`, `dev_start`, `dev_finish`, `dev_log`, `dev_find`, `dev_doc_get`, `dev_doc_edit`, `dev_doc_append`,
   `dev_doc_list`, `dev_open`, `dev_link`, `dev_unlink`, `worker_diagnose`, `worker_logs`, `worker_control`.
   Handler'ы берутся из `tools.mjs` (те же самые, что использует `server.mjs`), ответы идентичны MCP-версии.
   Инструменты не зависят от транспорта — можно вызывать напрямую: `import { git_state, commit, ship } from './code-mode-dev.mjs'`.
2. **Обновлён `scripts/mcp-dev/server.mjs`** — импортирует `* as cm` из `code-mode-dev.mjs` и строит `byName` с
   `handler: cm[t.name]`; `name`/`description`/`inputSchema` берутся из `TOOLS` (tools.mjs). MCP-сервер продолжает
   использовать те же handler-функции; ответы идентичны.
3. **Scratchpad `/tmp/scratchpad-code-mode-dev.mjs`** — импортирует модуль, проверяет, что все 30 экспортов —
   AsyncFunction с arity=1. **Результат: 30/30 пройдено, 0 неудач.** Реальные git-операции (commit, ship,
   worktree_add/remove) не вызывались — только экспорт и сигнатура.
4. **`npx oxlint scripts/mcp-dev`** — без ошибок.
5. **`npx prettier --write`** на `code-mode-dev.mjs` и `server.mjs` — выполнено (оба файлы без изменений, уже отформатированы).
6. **Обновлён `docs/mcp-dev.md`** — раздел «Code Mode (прямые вызовы без MCP-обёртки)». Публичный API инструментов
   (имена, описания, схемы) не менялся.

### Что НЕ трогал (границы подзадачи 4)

- `scripts/mcp/` (read/write серверы, уже готовы) — не трогал, включая `scripts/mcp/AGENTS.md`.
- `scripts/mcp-ocw/` — подзадача 5, не трогал.
- `server.mjs` логики вызова handler — только подмена `handler` на `cm[t.name]`; ответы идентичны.
- Реальные git-мутации (commit, ship, worktree_add/remove) — не вызывались при проверке.

### Где остановился / что дальше

- Подзадача 4 завершена: модуль создан, сервер использует его, scratchpad прошёл, lint/prettier OK, docs и handoff.md обновлены.

### Как НЕ надо

- Не создавать новый worktree — работа только в текущем.
- Не коммитить, не пушить, не мержить — только изменения в рабочей папке worktree.
- Не запускать вложенные opencode/CLI.
- Не менять systemd, службы, права, конфиги master.
- Не дублировать описания инструментов в docs — они документируют себя через `description`.

## Подзадача 5 (tfc-plans-ocw → Code Mode)

### Что готово

1. **Создан `scripts/mcp-ocw/code-mode-ocw.mjs`** — экспортирует все 11 инструментов tfc-plans-ocw как именованные
   async-функции `(args) => Promise<string | { text, images[] }>`:
   `ocw_state`, `ocw_queue`, `ocw_find`, `ocw_diagnose`, `ocw_errors`, `ocw_logs`, `ocw_sessions`, `ocw_live`,
   `ocw_diff`, `ocw_export`, `ocw_control`.
   Handler'ы берутся из `tools.mjs` (те же самые, что использует `server.mjs`), ответы идентичны MCP-версии.
   Инструменты не зависят от транспорта — можно вызывать напрямую:
   `import { ocw_state, ocw_queue } from './code-mode-ocw.mjs'`.
2. **Обновлён `scripts/mcp-ocw/server.mjs`** — импортирует `* as cm` из `code-mode-ocw.mjs` и строит `byName` с
   `handler: cm[t.name]`; `name`/`description`/`inputSchema` берутся из `TOOLS` (tools.mjs). MCP-сервер продолжает
   использовать те же handler-функции; ответы идентичны. Живой API вызовов (callOcw, callPack) не сломан — handler
   берётся из существующего `tools.mjs`.
3. **Scratchpad `/tmp/scratchpad-ocw.mjs`** — импортирует модуль, проверяет, что все 11 экспортов — AsyncFunction с
   arity=1. **Результат: 11/11 пройдено, 0 неудач.** Реальные API-операции (worker API, pack server) не вызывались —
   только экспорт и сигнатура.
4. **`npx oxlint scripts/mcp-ocw`** — без ошибок.
5. **`npx prettier --write`** на `code-mode-ocw.mjs` и `server.mjs` — выполнено (оба файлы без изменений, уже
   отформатированы).
6. **Обновлён `docs/mcp-dev.md`** — раздел «Code Mode (прямые вызовы без MCP-обёртки)» для `tfc-plans-ocw`. Публичный
   API инструментов (имена, описания, схемы) не менялся.

### Что НЕ трогал (границы подзадачи 5)

- `scripts/mcp/` и `scripts/mcp-dev/` — подзадачи 2-4, не трогал.
- `tools.mjs` — handler'ы берутся оттуда без изменений.
- Живой API вызовов (callOcw, callPack) — не сломан.
- Публичный API инструментов (имена, описания, схемы) — не менялся.
- Реальные API-операции (worker API, pack server) — не вызывались при проверке.

### Где остановился / что дальше

- Все подзадачи 2-5 завершены: `tfc-pack-read`, `tfc-pack-write`, `tfc-plans-dev`, `tfc-plans-ocw` имеют Code Mode
  версии, серверы используют их, scratchpad прошли, lint/prettier OK, docs и handoff.md обновлены.
- Дальше — не в этой подзадаче: финиш задачи #638 (сдача результата через dev_finish / ship по решению ведущего).

## Подзадача 6 (интеграция OCW — автоотчётность кодом)

### Что готово

1. **`scripts/mcp-dev/code-mode-dev.mjs` дополнен хелперами автоотчётности:**
   - `devCheckAfter(taskId, itemNumbers)` — отмечает пункты чек-листа dev-задачи через `dev_check` после успешной git/workflow операции. Вызывается явно агентом или автоматически при флаге `autoCheck` в инструменте.
   - `devNoteAfter(taskId, text, opts)` — добавляет `dev_note` с результатом операции.
   - `devFinishAfter(taskId, report, opts)` — завершает dev-задачу через `dev_finish` с итоговым отчётом.
   - `autodiagnoseOnError(fn, opts)` — обёртка: при ошибке `fn()` собирает `worker_diagnose` (если `queueId`) и пишет `dev_note` (если `taskId`), затем пробрасывает ошибку.
   - Флаг `autoCheck` добавлен в обёртки `commit`, `ship`, `worktree_add`, `worktree_remove`: после успешной операции автоотмечает чек-лист (`taskId` + `checkItems`). Поля автоотчёта (`autoCheck`, `taskId`, `checkItems`, `autoReport`) снимаются из args перед передачей в handler — публичная схема MCP-инструментов не меняется.

2. **`scripts/mcp-ocw/code-mode-ocw.mjs` дополнен `standSubmitAndWait(a)`** — единый вызов `stand_submit` (с `wait: 0`) + `stand_wait`, парсит id из ответа и возвращает финальный результат. `autoReport` + `taskId` дополнительно пишут `dev_note`. Импортирует `stand_submit`/`stand_wait` из `../mcp/code-mode-write.mjs` и `devNoteAfter` из `../mcp-dev/code-mode-dev.mjs`.

3. **Scratchpad `/tmp/scratchpad-ocw-integration.mjs`** — импортирует модули, проверяет, что `devCheckAfter`, `devNoteAfter`, `devFinishAfter`, `autodiagnoseOnError`, `standSubmitAndWait` (и существующие экспорты) — `AsyncFunction`. Реальные API/git не вызываются. **Результат: все пройдено.**

4. **`npx oxlint scripts/mcp-dev scripts/mcp-ocw`** — без ошибок.

5. **`npx prettier --write`** на `code-mode-dev.mjs` и `code-mode-ocw.mjs` — выполнено (оба файла без изменений, уже отформатированы).

6. **Документация в коде:** JSDoc/комментарии на русском для вывода, имена и описания полей на английском; публичный API MCP не менялся.

### Что НЕ трогал (границы подзадачи 6)

- Публичный API существующих MCP инструментов (имена, описания, схемы) — не менялся.
- `server.mjs` / `server-write.mjs` / `server-read.mjs` — не менялись, MCP-серверы продолжают работать.
- Реальные git-операции (commit, ship) и реальные записи в dev-трекер (dev_check, dev_finish) при проверке не вызывались — только предоставлены функции.
- `tools.mjs` handler'ы — без изменений.

### Где остановился / что дальше

- Подзадача 6 завершена: все 4 пункта реализованы, scratchpad/линт/prettier OK, handoff.md дополнен.
- Дальше — финиш задачи #638 (сдача результата через dev_finish / ship по решению ведущего).

---

## Задача #773 «Проверить вечную проблему с поиском chromium у воркера» (текущая сессия)

### Причина (подтверждена)

- Google Chrome 158 установлен под пользователем `ocworker` в
  `/var/lib/ocworker/agent/.local/opt/google-chrome/opt/google/chrome/google-chrome`
  с рабочим symlink `.local/bin/google-chrome`.
- `PATH=/opt/ocw-tools/bin:/usr/local/bin:/usr/bin:/bin` — не включает `~/.local/bin`; `CHROME_PATH` не задан.
- `findChrome()` в `scripts/ui/shots.mjs` ищет только `/usr/bin/google-chrome`, `/usr/bin/chromium` и т.д. — ни одного нет на home-server.
- Из-за этого браузерная проверка (ocw-browser-check → shots.mjs) падала с «Chrome не найден — укажи путь в CHROME_PATH», и воркер то и дело создавал задачи на установку chromium.

### Исправление

- `scripts/ui/shots.mjs` `findChrome()`: добавлены кандидаты
  `${homedir()}/.local/bin/google-chrome` и
  `${homedir()}/.local/opt/google-chrome/opt/google/chrome/google-chrome`
  (сразу после `CHROME_PATH`, до системных путей).

### Проверка

- `node --check scripts/ui/shots.mjs` — OK.
- `node scripts/ui/shots.mjs list` — сценарии загружаются, exit 0.
- Реальный запуск `launchChrome()` через исправленный `findChrome`: Chrome найден, стартовал и закрылся — exit 0 (после очистки застрявшей блокировки профиля SingletonLock).
- `npm run lint` — exit 0, ошибок нет.

### Где остановился / что дальше

- Не закоммичено: `scripts/ui/shots.mjs` + `handoff.md`.
- Далее: `commit` (только worktree), `ship` (merge --no-ff → push → удалить worktree), `dev_finish id=773` с итоговым отчётом.
