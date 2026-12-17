# Контракт файлового облака (без TFC)

Файловое облако выделяется в самостоятельный проект. Этот документ фиксирует
контракт клиента, хранилища и превью без зависимости от TFC: нет Firebase auth,
нет типов dev-задач, нет Firestore, нет report verdict.

Источник контракта: `packages/core/src/fileCloud.ts` (модуль `@tfc/core/fileCloud`).
Демонстрация адаптера TFC `FileSource` → `StorageAdapter`:
`src/features/task-files/fileCloud.adapter.ts` (пока не подключён к сайту).

## Границы MVP (что не обещано)

- Нет collaborative editing (совместного редактирования в реальном времени).
- Нет OCR/распознавания содержимого.
- Нет синхронизации с локальным диском / облачным диском.
- Нет версионирования файлов (кроме hand-made `save` + `resolveConflict`).
- Нет отдельного npm SDK по умолчанию — контракт живёт в `@tfc/core` и публикуется
  вместе с ним, только если контракт того потребует.

## StorageAdapter

Базовый контракт хранилища. Реализации: Firestore, HTTP-сервер, локальный диск,
память. Фильтрация по задаче/владельцу — на стороне вызывающего, не в контракте.

```ts
interface StorageAdapter {
  readonly maxFileSize?: number; // байты, опционально
  list(): Promise<FileRecord[]>;
  get(id: string): Promise<FileRecord | null>;
  url(id: string): Promise<string>;
  download(id: string): Promise<void>;
  upload(blob: Blob, opts?: UploadOptions): Promise<FileRecord>;
  remove(id: string, opts?: RemoveOptions): Promise<void>;
  canRead(): boolean;
  canWrite(): boolean;
  canDelete(): boolean;
}
```

### FileRecord (из `@tfc/core/fileAccess`, без изменений)

```ts
interface FileRecord {
  id: string;
  name: string;
  size: number;
  type: string;
  createdAt: number; // мс с 1970
  sha256?: string; // hex; сверка целостности при чтении
}
```

В контракте **нет** `taskId`, `author`, `report`, `kind: 'firestore' | 'server'`.
Хранилище не знает о задачах и отчётах — это добавляет владелец (адаптер TFC или
клиентское приложение).

### Права (explicit rights)

`canRead()`, `canWrite()`, `canDelete()` — функции проверки, а не неявные правила
Firebase. Тип права: `'read' | 'write' | 'delete'`.

### UploadOptions / RemoveOptions

```ts
interface UploadOptions {
  name?: string;
  type?: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}
interface RemoveOptions {
  by?: string;
}
```

## PreviewRegistry

Реестр форматов превью. Регистрирует обработчики и разрешает компонент превью по
расширению файла или MIME-типу. Выбор React-компонента — на стороне UI; здесь
только контракт.

Поддерживаемые форматы MVP: `markdown`, `text`, `image`, `zip`, `pdf`, `docx`.

```ts
type PreviewFormat = 'markdown' | 'text' | 'image' | 'zip' | 'pdf' | 'docx';

interface PreviewHandler {
  format: PreviewFormat;
  extensions: string[]; // без точки, например ['md', 'markdown']
  mimeTypes: string[]; // например ['text/markdown', 'text/x-markdown']
  previewable: boolean; // можно отобразить, а не только скачать
}

interface PreviewRegistry {
  register(handler: PreviewHandler): void;
  resolve(input: string | { mimeType?: string }): PreviewHandler | null;
  list(): readonly PreviewHandler[];
}
```

`resolve` принимает имя файла (с расширением) или объект `{ mimeType }`.

## API сохранения и конфликтов (SaveAPI)

Явное сохранение — read-only превью не сохраняет неявно. Конфликты сравниваются
по hash/version/size.

```ts
interface SaveOptions {
  name?: string;
  type?: string;
  signal?: AbortSignal;
}

interface ConflictInfo {
  existing: FileRecord;
  incoming: FileRecord;
  reason: 'hash' | 'version' | 'size';
}

interface ConflictStrategy {
  kind: 'overwrite' | 'keep-both' | 'keep-existing' | 'prompt';
}

interface SaveAPI {
  save(content: Blob | string, opts?: SaveOptions): Promise<FileRecord>;
  detectConflict(existing: FileRecord, incoming: FileRecord): ConflictInfo | null;
  resolveConflict(record: FileRecord, strategy: ConflictStrategy): Promise<FileRecord>;
}
```

- `save(content, opts)` — сохранить содержимое как файл. Чтение/превью не приводят
  к неявному сохранению.
- `detectConflict(existing, incoming)` — вернёт `null`, если конфликта нет, иначе
  `ConflictInfo` с причиной.
- `resolveConflict(record, strategy)` — применить стратегию: перезаписать,
  сохранить обе версии, оставить существующее или спросить пользователя.

## Адаптер TFC FileSource → StorageAdapter

Существующий `FileSource` (`src/features/task-files/source.ts`) оборачивает
новый контракт без дублирования кода. Адаптер добавляет TFC-специфичное
(`taskId`, `author`, фильтрация по задаче) на своей стороне — это не попадает в
общий контракт.

Пример структуры (файл `src/features/task-files/fileCloud.adapter.ts`, не подключён):

```ts
export function fileSourceFromStorage(adapter: StorageAdapter, taskId?: string): FileSource {
  return {
    enabled: adapter.canRead(),
    files: [], // list() + фильтрация по taskId на стороне TFC
    error: null,
    maxSize: adapter.maxFileSize ?? 0,
    url: (f) => adapter.url(f.id),
    download: (f) => adapter.download(f.id),
    remove: (f) => adapter.remove(f.id),
  };
}
```

`FileRecord` не содержит `taskId`/`author` — адаптер TFC добавляет их в
`TaskFile` при необходимости.

## Что убрано из контракта (по сравнению с TFC-версией)

| Убрано                             | Причина                                       |
| ---------------------------------- | --------------------------------------------- |
| Firebase auth / `requirePlayer`    | Права — explicit `canRead/canWrite/canDelete` |
| `taskId`, `author` в `FileRecord`  | Хранилище не знает о задачах                  |
| Фильтрация по `taskId` в хранилище | На стороне вызывающего/адаптера               |
| `FileReport` (report verdict)      | Отчёты — вне файлового облака                 |
| `kind: 'firestore'                 | 'server'`                                     | Заменено на общий `StorageAdapter` без литеральных种 |
| Неявное сохранение при чтении      | Только явное `save()`                         |

## Проверка контракта

- `npm run lint` — zero errors
- `npx prettier --write` на изменённых файлах
- `npm run build` (`tsc -b` + vite build) — типы проходят
- `npm run ui:boundaries` — границы слоёв src/ соблюдены
