# Публикация и подключение файлового облака (@tfc/file-cloud)

Подготовка кандидата репозитория (пакет `@tfc/file-cloud`) к самостоятельной публикации и подключению к `tfc-plans`.

Статус: **этап 1 (задача #914) — сейчас**. Этапы 2 и 3 — позже, с хостом.

---

## Этап 1. Автономная подготовка (задача #914 — сейчас)

Цель: подготовить файлы кандидата репозитория так, чтобы пакет можно было опубликовать, не меняя production-хранилища.

### Что проверить

1. **Контракт** — `packages/file-cloud/src/fileCloud.ts` и `src/fileAccess.ts`:
   - `StorageAdapter` — без Firebase, без типов задач, без Firestore
   - `PreviewRegistry` — форматы `markdown`, `text`, `image`, `zip`, `pdf`, `docx`
   - `SaveAPI` — только явное `save()`, read-only превью не сохраняет неявно
   - `FileRecord` — только `id`, `name`, `size`, `type`, `createdAt`, `sha256?`

2. **Демо** — `packages/file-cloud-demo/` работает с `MemoryStorageAdapter`, синтетическими файлами, без backend.

3. **Типы** — `tsc -p tsconfig.json --noEmit` проходит без ошибок.

4. **Линт** — `oxlint src --max-warnings 0` (zero errors).

5. **Сборка** — `tsc -p tsconfig.json --noEmit` (или полный `tsc -b` из корня) проходит.

### Что НЕ делать на этом этапе

- Не публиковать на npm.
- Не менять `firestore.rules`, `firestore.indexes.json`, production Firestore.
- Не подключать пакет к сайту tfc-plans.
- Не обещать collaborative editing, OCR, синхронизацию диска.

---

## Этап 2. Публикация / установка с хостом (задача #915 — Später)

Цель: опубликовать первый выпуск и подключить к `tfc-plans`.

### Способы publikacji

**Вариант A — npm registry (рекомендуется для SDK):**

```bash
# 1. Собрать и проверить
cd packages/file-cloud
npm run build
npm run lint

# 2. Проверить tarball локально
npm pack
# Посмотреть содержимое .tgz:
tar tzf tfc-file-cloud-0.1.0.tgz

# 3. Опубликовать (с 2FA/OTP)
npm publish --otp <код>
# При 2FA без --otp npm запросит код интерактивно
```

**Вариант B — отдельный GitHub репозиторий (если npm не требуется):**

- Создать репозиторий на GitHub, скопировать `packages/file-cloud/` туда.
- Подключать через `npm install github:owner/repo#branch` или как git-зависимость.

### Подключение к tfc-plans

После публикации (вариант A):

```bash
# В корне tfc-plans
npm install @tfc/file-cloud@0.1.0
# Добавить "packages/file-cloud" в workspaces корневого package.json, если хотим локальную разработку
```

Или как workspace-зависимость (локальная разработка без npm publish):

```json
{
  "workspaces": ["packages/*", "packages/file-cloud", "scripts", "cli", "server/pack-server", "server/ocw-server"]
}
```

### Проверка чистой установки

```bash
# В чистой директории
npm install @tfc/file-cloud
# Проверить, что экспорты доступны
node -e "import('@tfc/file-cloud/fileCloud').then(m => console.log(Object.keys(m)))"
```

---

## Этап 3. Интеграция (задача #916 — Später)

Цель: подключить клиент к сайту и порталу отчётов, удалить старые дубли.

### Что сделать

1. **Подключить клиент к сайту** — импортировать `*Pure` компоненты из `@tfc/file-cloud` вместо локальных копий в `src/features/task-files/`.
2. **Подключить к порталу отчётов** — использовать `StorageAdapter` для вложений отчётов.
3. **Удалить старые дубли** — после подтверждения хоста удалить дублирующие реализации preview/gallery/attachments на сайте.
4. **Адаптер `StorageAdapter → TFC FileSource`** — `storageAdapterToFileSource` оборачивает новый контракт в старый `FileSource` для обратной совместимости.

### Не делать до host-шага

- Не менять `firestore.rules`.
- Не удалять существующие компоненты сайта без подтверждения хоста.
- Не публиковать промежуточные версии.

---

## Команды (справочник)

| Команда                                    | Назначение                          |
| ------------------------------------------ | ----------------------------------- |
| `cd packages/file-cloud && npm run build`  | Проверка типов (`tsc --noEmit`)     |
| `cd packages/file-cloud && npm run lint`   | Линтинг (zero errors)               |
| `cd packages/file-cloud && npm run format` | Форматирование (`prettier --write`) |
| `cd packages/file-cloud && npm pack`       | Сборка tarball для проверки         |
| `tar tzf tfc-file-cloud-*.tgz`             | Посмотреть содержимое tarball       |
| `npm publish --otp <код>`                  | Публикация на npm (с 2FA)           |
| `npm install @tfc/file-cloud@0.1.0`        | Установка в tfc-plans               |
| `npm install @tfc/file-cloud --dry-run`    | Проверка установки без изменений    |

---

## Ограничения MVP (кратко)

- Нет collaborative editing, OCR, синхронизации диска.
- Нет Firebase/Firestore/auth в автономном клиенте.
- Нет production-хранилища в демо (всё в памяти).
- HTML/скрипты/макросы не исполняются.
- Офисные файлы не отправляются внешнему конвертеру без решения владельца.
- ZIP: пределы числа/размера распаковки, защита от path traversal.
- Битый/зашифрованный/неподдерживаемый файл — понятное сообщение + явное скачивание.
- Read-only preview не сохраняет документ неявно.

---

## Связь с задачами и документами

| Связь              | Описание                                                               |
| ------------------ | ---------------------------------------------------------------------- |
| **#913** (done)    | Блокирует #914: текст/код, PDF, DOCX через адаптеры                    |
| **#914** (текущая) | Выделение файлового облака; блокирует #915                             |
| **#915** (todo)    | С хостом создать проект и опубликовать первый выпуск                   |
| **#916** (todo)    | Интеграция: подключить клиент к сайту и порталу отчётов, удалить дубли |
| **doc:142**        | План файлового облака                                                  |
| **doc:143**        | План файлового облака                                                  |
