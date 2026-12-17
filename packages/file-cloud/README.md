# @tfc/file-cloud

Файловое облако — контракт хранилища, реестр превью и чистые React-компоненты без Firebase, без Firestore, без типов TFC-задач.

Пакет выделяется из [tfc-plans](https://github.com/Jason1258t/tfc-plans) в самостоятельный проект (задача #914, пункт 4).

## Что в пакете

| Слой                                                   | Что                                                                                              | Зависимости                 |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | --------------------------- |
| **Контракт** (`src/fileCloud.ts`, `src/fileAccess.ts`) | `StorageAdapter`, `PreviewRegistry`, `SaveAPI`, `FileRecord`, права `canRead/canWrite/canDelete` | нет (erasable TS)           |
| **Компоненты** (`src/components/*Pure`)                | `FilePreviewPure`, `GalleryPure`, `AttachmentsPure`, `TaskFilesPure`                             | `react`, `react-dom` (peer) |
| **Утилиты**                                            | `formatSize`, `cx`                                                                               | нет                         |

`@tfc/core` (`fileCloud`, `fileAccess`) — это общая часть контракта. Файловое облако — уровень над ней: чистые компоненты и реестр превью, которые можно подключить к любому хранилищу через `StorageAdapter`.

## Установка

Пакет ещё не публикуется на npm (до этапа с хостом — задача #915). Пока подключайте через workspace:

```bash
# В корне tfc-plans (workspace)
npm install @tfc/file-cloud  # после публикации на npm
# Или локально, как workspace-пакет:
# добавить "packages/file-cloud" в workspaces корневого package.json
```

Использование (React):

```tsx
import { StorageAdapter } from '@tfc/file-cloud/fileCloud';
import { TaskFilesPure } from '@tfc/file-cloud/components/TaskFilesPure';

// Любая реализация StorageAdapter: память, HTTP, Firestore через адаптер
const adapter: StorageAdapter = ...;

<TaskFilesPure adapter={adapter} onAdd={(files) => adapter.upload(files[0])} />
```

Контракт без React (Node/скрипты):

```ts
import { StorageAdapter, SaveAPI } from '@tfc/file-cloud/fileCloud';
// или
import { sha256Hex, createFileAccess } from '@tfc/file-cloud/fileAccess';
```

## Структура опубликованного пакета

В npm-пакет попадают (`"files"` в `package.json`):

- `src/` — исходники контракта и компонентов (TypeScript, исходники поставляются как есть; сборка — `tsc --noEmit`)
- `README.md` — этот файл
- `LICENSE`

Не входят в опубликованный пакет (остаются в демо/сайте):

- `packages/file-cloud-demo/` — самостоятельная демонстрация с `MemoryStorageAdapter`, синтетическими файлами и Vite-сервером
- `src/features/task-files/` на сайте tfc-plans — существующие TFC-компоненты не меняются
- `docs/plans/file-cloud-migration.md` — документ переноса (в репозитории tfc-plans)

## Ограничения MVP

- **Нет collaborative editing** — совместного редактирования в реальном времени
- **Нет OCR/распознавания содержимого** — изображений, PDF, DOCX
- **Нет синхронизации с локальным диском или облачным диском** — только явная загрузка/скачивание через `StorageAdapter`
- **Нет production-хранилища в демо** — всё в памяти (`MemoryStorageAdapter`); данные сбрасываются при перезагрузке
- **Нет Firebase/Firestore/auth в автономном клиенте** — права задаются через `canRead()/canWrite()/canDelete()` адаптера
- **HTML/скрипты/макросы не исполняются** — Markdown рендерится без скриптов, ZIP не распаковывается с исполнением
- **Офисные файлы не отправляются внешнему конвертеру без решения владельца** — только явное действие пользователя
- **ZIP**: пределы числа/размера распаковки, защита от path traversal (внутри архива записи не выходят за пределы целевой папки)
- **Битый/зашифрованный/неподдерживаемый файл** — понятное сообщение об ошибке + явная кнопка скачивания
- **Read-only preview не сохраняет документ неявно** — сохранение только через явно вызванное `save()`

## Связь с задачами

- **#913** (done) — блокирует #914: текст/код, PDF, DOCX через адаптеры
- **#914** (текущая) — выделение файлового облака; блокирует #915
- **#915** (todo) — с хостом создать проект и опубликовать первый выпуск
- **#916** (todo) — интеграция: подключить клиент к сайту и порталу отчётов, удалить старые дубли
- **doc:142**, **doc:143** — планы файлового облака

## Проверка

```bash
cd packages/file-cloud
npm run build     # tsc --noEmit (типы)
npm run lint      # oxlint (zero errors)
npm run format    # prettier --write
```
