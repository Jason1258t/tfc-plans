# TaskService v1 — профиль builtin/supabase (задача #786)

Вторая реализация storage port встроенного трекера задач TaskService v1.
При развёртывании выбирается `builtin/supabase` вместо `builtin/sqlite` без изменения
worker core, task workflow или клиентского API. Это задачи и их журнал, не таблицы аналитики #761:
namespaces/миграции/права разделены, допускается общий Supabase project с отдельными схемами.
TFC dev tracker не нужен, локальная outbox воркера остаётся механизмом доставки.

Основание: уточнение Jason, спецификация #692 / doc:118, контракт doc:135.
Новые задачи не меняют текущий источник production задач автоматически.

## 1. Архитектура

TaskService v1 объявляет версию контракта `task-service/v1`. За задачи отвечает одна доменная служба
с абстракцией репозитория за двумя хранилищами: SQLite (по умолчанию) и Supabase.
Worker core не содержит switch-веток по бэкенду — адаптер выбирается конфигурацией при развёртывании.

```
OCW сервер (config OCW_TASKS_STORAGE=supabase)
  └── task-store-supabase.mjs (репозиторий через Supabase REST + service-role ключ)
        └── Supabase project (Postgres, ts_* таблицы, RPC функции, RLS политики)
```

- service-role секрет хранится только на сервере (`OCW_TASKS_SUPABASE_SERVICE_ROLE_KEY`),
  не попадает в браузер, runner session и логи.
- Клиентские вызовы идут через OCW сервер с ключом OCW (роли admin/worker/site),
  ключи OCW отдельные от pack-ключей.
- Изоляция workspace/project — на уровне Supabase RLS: каждая задача видима только в рамках своего
  `project` (jwt.claims.project), service-role обходит RLS.
- Локальный SQLite файл/volume не требуется; сеть TFC не нужна.

## 2. Переменные окружения

| Переменная                            | Значение по умолчанию    | Назначение                                                     |
| ------------------------------------- | ------------------------ | -------------------------------------------------------------- |
| `OCW_TASKS_STORAGE`                   | `sqlite`                 | `sqlite` \| `supabase` — выбирается при развёртывании          |
| `OCW_TASKS_SUPABASE_URL`              | —                        | URL Supabase project, например `https://<project>.supabase.co` |
| `OCW_TASKS_SUPABASE_SERVICE_ROLE_KEY` | —                        | service-role ключ Supabase, только на сервере                  |
| `OCW_TASKS_DB_FILE`                   | `<DATA_DIR>/dev.db`      | файл SQLite (только для storage=sqlite)                        |
| `OCW_TASKS_BUSY_TIMEOUT_MS`           | `5000`                   | busy retry при конфликте доступа                               |
| `OCW_TASKS_RETENTION_DAYS`            | `14`                     | хранение записей задач                                         |
| `OCW_TASKS_BACKUP_DIR`                | `<DATA_DIR>/task-backup` | директория бэкапов                                             |

Недопустимое сочетание `adapter`/`storage` или отсутствие требуемых credentials — явная ошибка
конфигурации при инициализации, не скрытый фоллбэк.

## 3. Схема и миграции

Файл: `server/ocw-server/migrations/001_init.sql`

Таблицы `ts_*` mirror COLUMNS из `task-store.mjs` (builtin/sqlite):

- `ts_tasks` — задачи (id, title, body, kind, area, priority, project, executor, state, rev,
  claim_*, queued_at, created_at, updated_at, done_at, result, author, depends_on, checklist, docs, artifacts)
- `ts_notes` — журнал задач (append-only, id, task_id, kind, author, text, created_at)
- `ts_docs` — ссылки на документы задач
- `ts_artifacts` — ссылки на артефакты задач
- `ts_idempotency` — ключи идемпотентности (окно 24 ч)
- `ts_meta` — метаданные схемы (schema_version)

Индексы: по state, project, executor, updated_at, queued_at; по task_id для notes/docs/artifacts/idempotency.

RLS включён на всех таблицах. Политики:

- `service_role` — полный доступ (сервер).
- `project` — доступ только к задачам своего проекта (через `request.jwt.claims.project`).

RPC функции (атомарные операции через Postgres):

- `ts_create_task` — создать задачу
- `ts_update_task` — оптимистичное обновление по expectedRev
- `ts_clear_claim_fields` — сбросить claim-поля (finish/release)
- `ts_claim` — атомарный claim с lease/fencing token (проверка ревизии + состояния + аренды)
- `ts_expire_stale_claims` — ленивый сброс истёкших аренд
- `ts_reset_claims_on_start` — сброс всех аренд при старте сервера
- `ts_insert_note` / `ts_insert_doc` / `ts_insert_artifact` — добавление записей
- `ts_idempotency_get` / `ts_idempotency_put` — ключи идемпотентности

Применение миграции: выполнить `001_init.sql` в SQL Editor Supabase project или через `psql`
с service-role ключом. Миграция идемпотентна (`CREATE TABLE IF NOT EXISTS`, `ON CONFLICT DO NOTHING`,
`CREATE OR REPLACE FUNCTION`).

## 4. Интерфейс task-store

`openTaskStoreSupabase({ supabaseUrl, serviceRoleKey, busyTimeoutMs })` возвращает тот же интерфейс,
что и `openTaskStore()` (task-store.mjs):

- `db`, `tx(fn)`
- `getTask(id)`, `listTasks(filter)`
- `insertTask(fields)`, `updateTask(id, changes, expectedRev)`
- `insertNote(task_id, {kind, author, text})`, `listNotes(task_id)`
- `insertDoc(...)`, `insertArtifact(...)`
- `idempotencyGet(key)`, `idempotencyPut(key, {operation, task_id, result, createdAt, expiresAt})`
- `claim(id, {claimId, claimHolder, claimTtl, claimExpiresAt, state, executor, queuedAt}, now)`
- `expireStaleClaims(now)`, `resetClaimsOnStart(now)`
- `clearClaimFields(id, state, now, rev, {doneAt, result})`
- `stats()`, `backup(destDir)`, `close()`

Все мутирующие операции выполняются через Postgres RPC функции — атомарность claim/lease/fencing
и оптимистичная блокировка по ревизии без протекания SQL диалекта в scheduler.

## 5. Недоступность Supabase

- Операция (`create`/`claim`/`finish`/`update`) при недоступности Supabase возвращает
  `SOURCE_UNAVAILABLE` (503).
- Нет скрытого переключения на SQLite: storage выбирается один раз при старте сервера (`server.mjs`).
- Нет создания задач во втором backend.
- После восстановления источника клиент повторяет операцию с тем же `idempotencyKey` — возврат
  первого результата без дубля.
- exactly-once не объявляется на основе транспорта; гарантия на уровне ключа идемпотентности
  и durable journal.

## 6. Резервное копирование и импорт

### Backup

`store.backup(destDir)` выгружает все `ts_*` таблицы в JSON файлы в `destDir` (по умолчанию
`./task-backup-supabase`). pg_dump через REST API не доступен, поэтому экспорт — через чтение всех
строк таблиц. Для полноценного бэкапа Supabase проекта используйте встроенные инструменты Supabase
(Database backups).

### Controlled import

Импорт задач из другого источника (например, из `builtin/sqlite`) — управляемая процедура:

1. Экспорт задач из текущего источника (через TaskService API: `list` + `read`).
2. Импорт в новый через `create` с сохранением `idempotencyKey` (без дублей).
3. Проверка ревизий и состояний после импорта.
4. Rollback при ошибке — переключение обратно не выполняется автоматически.

Не делать feature flag над двумя одновременными writers. Один writer на задачу — только TaskService
через выбранный адаптер.

## 7. Conformance suite

Тот же набор сценариев, что для `builtin/sqlite`:

- минимальный task flow: create → read → list → update → revision → claim → heartbeat → finish
- два конкурирующих воркера (только один получает claim, другой — 403/409)
- stale revision (update/finish с несовпадающим expectedRev — 409)
- expiry/restart (истечение claimTtl без heartbeat → возврат в open, старый владелец не может finish)
- недоступность и recovery (SOURCE_UNAVAILABLE, нет фоллбэка, idempotent replay)
- namespace collision (одинаковый externalId в разных адаптерах — разные задачи)
- negative auth (INSUFFICIENT_RIGHTS, INVALID_ADAPTER_OR_STORAGE, NOT_FOUND)

Semantics: состояния, зависимости (delivery-readiness), workerMayTake=true по умолчанию,
подготовка цепочки зависимостей (prepareDependencies по doc:135) — на уровне task-api/scheduler,
общие для обоих storage. Разные SQL диалекты не просачиваются в scheduler.

## 8. Fresh deployment

Fresh deployment с `builtin/supabase` проходит тот же task flow без TFC:

1. Настроить Supabase project, применить миграцию `001_init.sql`.
2. Выдать service-role ключ, положить в `OCW_TASKS_SUPABASE_SERVICE_ROLE_KEY` (только сервер).
3. Задать `OCW_TASKS_STORAGE=supabase` и `OCW_TASKS_SUPABASE_URL`.
4. Запустить OCW сервер: `DATA_DIR=<папка> node server.mjs`.
5. Проверить `GET /health` и `GET /ready`.

Негативные auth и concurrent claim проверяются через тот же conformance suite.
Реальную удалённую проверку не объявлять выполненной без настроенного Supabase project.

## 9. Соответствие чек-листу #786

| Пункт                                                              | Статус       | Комментарий                                                |
| ------------------------------------------------------------------ | ------------ | ---------------------------------------------------------- |
| 1. Schema и миграции, RPC, revision+fencing+idempotency            | done         | `migrations/001_init.sql`, `task-store-supabase.mjs`       |
| 2. Авторизация service/user, изоляция workspace, RLS               | done         | RLS политики, service-role только на сервере               |
| 3. Тот же conformance suite, семантика без протекания диалектов    | done         | `task-api.mjs` общий, task-store интерфейс идентичен       |
| 4. Недоступность Supabase — SOURCE_UNAVAILABLE, нет фоллбэка       | done         | `checkSupabaseResponse`, выбор storage при старте          |
| 5. Fresh deployment, негативные auth, concurrent claim             | не проверено | требует настроенного Supabase project                      |
| 6. setup, credentials, migrations, backup/export, import           | done         | этот документ + `.env.example` + `migrations/001_init.sql` |
| 7. workerMayTake=true по умолчанию, prepareDependencies по doc:135 | done         | на уровне task-api/scheduler, общий для обоих storage      |
