# Перенос кода файлового облака на StorageAdapter

Этот документ описывает структуру переноса существующего кода файлового облака
(из `src/features/task-files/` и `src/entities/file/`) в независимые компоненты
на базе `StorageAdapter`, чтобы код не дублировался между TFC-сайтом и автономным
клиентом, а права доступа оставались обратн совместимыми.

Статус: подготовка (пункт 3 задачи #914). До host-шага не публиковать и не
менять production-хранилище (Firestore, `firestore.rules` не трогать).

## 1. Какие файлы переносятся и куда

### Переносимые (копируются в чистые компоненты, без Firebase/типов задач/Firestore)

| Исходный файл (сайт)                                  | Куда переносится                                                              | Что переносится                                                                  |
| ----------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `src/features/task-files/FilePreview/FilePreview.tsx` | `packages/file-cloud-demo/src/components/FilePreviewPure/FilePreviewPure.tsx` | Превью Markdown/текст/изображение поверх `StorageAdapter` + файл (`FileRecord`). |
| `src/features/task-files/Gallery/Gallery.tsx`         | `packages/file-cloud-demo/src/components/GalleryPure/GalleryPure.tsx`         | Фотогалерея поверх `StorageAdapter`: сетка изображений + просмотр на весь экран. |
| `src/features/task-files/Attachments/Attachments.tsx` | `packages/file-cloud-demo/src/components/AttachmentsPure/AttachmentsPure.tsx` | Список вложений поверх `StorageAdapter`: скачивание, удаление, загрузка.         |
| `src/features/task-files/TaskFiles/TaskFiles.tsx`     | `packages/file-cloud-demo/src/components/TaskFilesPure/TaskFilesPure.tsx`     | Объединённое поле: галерея + список вложений.                                    |
| `packages/core/src/fileCloud.ts`                      | (уже существует)                                                              | Контракт `StorageAdapter`, `FileRecord`, `PreviewRegistry`, `SaveAPI`.           |
| `packages/file-cloud-demo/src/storage.ts`             | (уже существует)                                                              | `MemoryStorageAdapter` — референсная реализация `StorageAdapter` в памяти.       |

### Новые файлы (пункт 3)

- `packages/file-cloud-demo/src/components/FilePreviewPure/` — `FilePreviewPure.tsx`, `FilePreviewPure.module.css`, `index.ts`
- `packages/file-cloud-demo/src/components/GalleryPure/` — `GalleryPure.tsx`, `GalleryPure.module.css`, `index.ts`
- `packages/file-cloud-demo/src/components/AttachmentsPure/` — `AttachmentsPure.tsx`, `AttachmentsPure.module.css`, `index.ts`
- `packages/file-cloud-demo/src/components/TaskFilesPure/` — `TaskFilesPure.tsx`, `TaskFilesPure.module.css`, `index.ts`
- `packages/file-cloud-demo/src/components/util.ts` — общий хелпер `cx`
- `src/features/task-files/fileCloud.adapter.ts` — добавлена `storageAdapterToFileSource`

### Не переносятся (остаются на сайте, без изменений)

- `src/features/task-files/source.ts` — `FileSource` интерфейс + `useStoreSource` — остаются как есть.
- `src/features/task-files/FilePreview/`, `Gallery/`, `Attachments/`, `TaskFiles/` — существующие компоненты сайта не меняются.
- `src/entities/file/files.ts`, `fileStorage/`, `store.ts`, `index.ts` — TFC-специфичные функции (Firebase, `requirePlayer`, `isPlayer`) остаются.
- `packages/core/src/fileAccess.ts` — общий `FileAccess`/`FileAdapter` остаётся.

## 2. Чистые компоненты на StorageAdapter

Все новые компоненты принимают `StorageAdapter` (из `@tfc/core/fileCloud`) и `FileRecord[]` (или загружают через `adapter.list()`). Они **не импортируют**:

- Firebase (`firebase/app-check`, `firebase/firestore`, `auth`, `db`),
- типы задач (нет `taskId`, `author`, `FileMeta` с TFC-метаданными),
- Firestore (`db`, `subscribeFiles`, `useFiles`),
- `@/entities/file` (сайт-specific сущности).

Права проверяются через `adapter.canRead()` / `adapter.canWrite()` / `adapter.canDelete()`.

### `FilePreviewPure`

Превью файла в оверлее: Markdown через `react-markdown`, текст, изображение. Кнопки «скачать» и «скопировать ссылку». Если `!adapter.canRead()` —_download скрыт.

### `GalleryPure`

Фотогалерея: фильтрует изображения (`type` начинается с `image/` или расширение изображения), сетка + диалог просмотра на весь экран. Кнопка удаления показана только если `adapter.canDelete()`.

### `AttachmentsPure`

Список вложений (не-изображения): имя, размер, дата, кнопки скачать / удалить. Кнопки управляются правами `canRead` / `canDelete`.

### `TaskFilesPure`

Объединённое поле: `GalleryPure` + `AttachmentsPure` + строка max size. Одна реализация preview/gallery/attachments для сайта и автономного клиента.

## 3. Где устраняется дублирование

До переноса:

- На сайте: `FilePreview`, `Gallery`, `Attachments`, `TaskFiles` в `src/features/task-files/` — работают через `FileSource` (`useStoreSource`, Firestore).
- В демо: `FileList`, `Gallery`, `MarkdownPreview`, `ZipPreview` в `packages/file-cloud-demo/src/components/` — работают через `MemoryStorageAdapter`.

После переноса:

- Одна реализация preview/gallery/attachments на `StorageAdapter` (`*Pure` компоненты).
- ТFC-сайт продолжает использовать свои существующие компоненты через `FileSource` (без изменений).
- Автономный клиент использует `*Pure` компоненты через `MemoryStorageAdapter` (или любой другой `StorageAdapter`).
- Адаптер `storageAdapterToFileSource` оборачивает `StorageAdapter` в `FileSource` — если нужно, чтобы сайт перешёл на чистые компоненты, это делается через адаптер, а не через дублирование логики.

## 4. Как TFC FileSource остаётся адаптером (не дублирование)

`storageAdapterToFileSource(adapter: StorageAdapter, taskId?: string): FileSource` — оборачивает `StorageAdapter` в существующий TFC `FileSource` (`src/features/task-files/source.ts`).

- `FileSource.files` — заполняется через `adapter.list()` + фильтрацию по `taskId` на стороне TFC (фільтрация по задаче — не часть контракта `StorageAdapter`).
- `FileSource.url/download/remove` — делегируются `adapter.url/download/remove`.
- `FileSource.enabled` — `adapter.canRead()`.
- `taskId`/`author` не попадают в `FileRecord` — они добавляются адаптером TFC при необходимости (как и сейчас).

Это **обёртка**, а не дублирование: логика preview/gallery/attachments живёт в одном экземпляре (`*Pure` компоненты), а `FileSource`只是 даёт TFC-сайту совместимый интерфейс к тому же хранилищу.

## 5. Права доступа без смены (обратная совместимость)

| StorageAdapter право | TFC-сайт (существующая проверка)                        | Сохранение                                                      |
| -------------------- | ------------------------------------------------------- | --------------------------------------------------------------- |
| `canRead()`          | `requirePlayer` / `isPlayer` для чтения, `filesEnabled` | Проверка остаётся на сайте; `canRead()` отражает то же право.   |
| `canWrite()`         | `requirePlayer('Загрузить файл')` в `uploadFile`        | Проверка остаётся; `canWrite()` — явная функция того же права.  |
| `canDelete()`        | `requirePlayer('Удалить файл')` в `removeFile`          | Проверка остаётся; `canDelete()` — явная функция того же права. |

Существующие проверки прав на сайте (`requirePlayer`, `isPlayer`, `playerOnly`) **не убираются** и не меняются. `canRead/canWrite/canDelete` — это явные функции того же права, удобные для автономного клиента, где нет Firebase auth. При переносе на сайт адаптер может mapping-ить `canRead()` на существующие проверки, а не заменять их.

## 6. План обратной совместимости

1. Существующий код сайта (`src/features/task-files/`, `src/entities/file/`) **не меняется** — новые компоненты дополнительные.
2. `fileSourceFromStorage` оставлен как алиас на `storageAdapterToFileSource` для обратной совместимости.
3. `useStoreSource` продолжает работать через Firestore (`useFiles`) — без изменений.
4. Production-хранилище (Firestore, `firestore.rules`) не меняется до host-шага.
5. Автономный клиент (`packages/file-cloud-demo`) использует `MemoryStorageAdapter` — никакой зависимости от Firebase.

## 7. Ограничения

- До host-шага не публиковать и не менять production-хранилище.
- Не обещать collaborative editing, OCR, синхронизацию диска.
- Не менять файлы в основном clone main — вся работа в worktree.
- Эрабельный TS только в `packages/core`. В `src/` — React OK.
- Не ломать существующий код сайта — новые компоненты дополнительные, существующие не меняются.

## 8. Проверка приёма

- Есть чистые компоненты на `StorageAdapter` (без Firebase/типов задач/Firestore).
- Показан адаптер `StorageAdapter → TFC FileSource` (не дублирование).
- Документировано, как права доступа сохраняются (`canRead/canWrite/canDelete` → существующие проверки).
- Есть документ переноса (что куда, без дублирования, обратная совместимость).
- Линт, форматирование, типы проходят без ошибок:
  - `npm run lint` (zero errors)
  - `npx prettier --write` на созданных/изменённых файлах
  - `npx tsc -b` (или `tsc --noEmit` для новых файлов)
  - `npm run ui:boundaries` (так как затронут `src/`)

## Стадия #916: опубликованный транспортный модуль без смены интерфейса

Обычная production-сборка использует `tfc-file-cloud@0.1.1/fileAccess`,
как в объединённом релизе Hosting. Для отдельной canary-сборки по-прежнему
нужны режим `file-cloud-canary` и `VITE_FILE_CLOUD_CLIENT=registry`.
В остальных режимах используется `@tfc/core/fileAccess`. Для отката
production пересоберите с `VITE_FILE_CLOUD_CLIENT=local` или используйте
проверенную предыдущую сборку, если выкатываете с `--no-build`.
Это выбор общего кода проверки целостности, выдачи URL и скачивания,
а не смена API/Firestore, прав, списка задач, форматов или редактора.

Сайт продолжает использовать свои просмотрщики Markdown, PDF, DOCX, TXT, ZIP,
галереи и портал отчётов. Публичный пакет не заменяет эти компоненты: его
`FilePreviewPure` не предоставляет полный набор сайта. Подключать его вместо них
можно только после независимой проверки всех форматов и защищённых сценариев.
