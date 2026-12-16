# TaskService v1 — развёртывание и выбор источника задач

Статус: предлагается к приёмке (задача #787). Язык — русский; кодовые идентификаторы оставлены на месте.

TaskService v1 разворачивается в одном из трёх профилей, задаваемых конфигурацией на уровне всего deployment. Выбор делается **при развёртывании**, не динамически. Не делать списка поддерживаемых трекеров switch-ветками в worker core — адаптер выбирается конфигурацией.

## 1. Два уровня настройки (§1.2 контракта)

- `adapter=builtin|tfc|compatible` — какой трекер стоит за TaskService.
- `storage=sqlite|supabase` — только при `adapter=builtin`, выбирается при развёртывании.

Переменные окружения OCW сервера (`/etc/tfc-ocw.env`):

| Переменная                            | Значение по умолчанию   | Смысл                                                     |
| ------------------------------------- | ----------------------- | --------------------------------------------------------- |
| `OCW_TASKS_ADAPTER`                   | `builtin`               | `builtin` \| `tfc` \| `compatible`                        |
| `OCW_TASKS_STORAGE`                   | `sqlite`                | `sqlite` \| `supabase` (только для `builtin`)             |
| `OCW_TASKS_DB_FILE`                   | `<DATA_DIR>/dev.db`     | файл хранилища задач (builtin/sqlite)                     |
| `OCW_TASKS_SUPABASE_URL`              | —                       | URL Supabase project (builtin/supabase)                   |
| `OCW_TASKS_SUPABASE_SERVICE_ROLE_KEY` | —                       | service-role ключ Supabase (только на сервере)            |
| `OCW_PACK_BASE`                       | `http://127.0.0.1:8788` | pack-server (для `adapter=tfc`)                           |
| `OCW_PACK_TOKEN`                      | —                       | pack-ключ для вызовов pack-server API (для `adapter=tfc`) |

## 2. Профили развёртывания

### 2.1 builtin/sqlite (по умолчанию для нового развёртывания)

Встроенный трекер, хранилище SQLite. Новый deployment получает этот профиль по умолчанию.

Что нужно:

- файл хранилища SQLite + миграции локальной доменной службы TaskService (одна служба, два хранилища — SQLite и Supabase);
- постоянный volume для файла БД, процедуры backup/restore, права доступа к файлу (запись только у локальной службы);
- credentials не требуются (локальный файл).

Что не нужно: сеть TFC, Supabase, учётные данные Supabase, копия native DB в TFC.

Как работает: полный минимальный task flow (`create → read → list → update → revision → claim → heartbeat → finish`) проходит локально без сети TFC и без Supabase.

### 2.2 builtin/supabase

Встроенный трекер, хранилище Supabase.

Что нужно:

- хранилище Supabase; те же атомарные операции (транзакции/RPC), что и в builtin/sqlite;
- секрет `service-role` остаётся на сервере, не попадает на клиент/воркер.

Что не нужно: сеть TFC, копия native DB, локальный SQLite файл/volume.

### 2.3 external/tfc (для существующего TFC)

TFC dev tracker как внешний адаптер. Существующая рабочая установка TFC сохраняет явно `external/tfc`; обновление **не** переключает её на пустую native DB.

Что нужно:

- TFC dev tracker как внешний адаптер через контракт `task-service/v1`;
- `OCW_PACK_BASE` и `OCW_PACK_TOKEN` (адрес и ключ pack-server);
- mapping `TaskRef ↔ externalId/URL` ведёт адаптером TFC, не worker core.

Что не нужно: обязательная копия native DB builtin в TFC, локальный SQLite файл/volume, Supabase.

Зеркалирование задач между builtin и TFC не требуется.

## 3. Явные ошибки конфигурации (§6.5)

| Ситуация                                                       | Код ошибки                   | HTTP    | Поведение                                              |
| -------------------------------------------------------------- | ---------------------------- | ------- | ------------------------------------------------------ |
| Недопустимое `adapter` (не `builtin`\|`tfc`\|`compatible`)     | `INVALID_ADAPTER_OR_STORAGE` | 400/422 | Отказ при инициализации, источник не выбирается скрыто |
| Недопустимое `storage` для `builtin` (не `sqlite`\|`supabase`) | `INVALID_ADAPTER_OR_STORAGE` | 400/422 | Отказ при инициализации                                |
| `storage` задан для `adapter=tfc`                              | `INVALID_ADAPTER_OR_STORAGE` | 400/422 | Отказ при инициализации (storage не применим)          |
| Отсутствуют credentials для `storage=supabase`                 | явная ошибка конфигурации    | —       | Развёртывание не завершается, нет скрытого фоллбэка    |
| `adapter=tfc` без `OCW_PACK_BASE`/`OCW_PACK_TOKEN`             | явная ошибка конфигурации    | —       | Развёртывание не завершается                           |

## 4. tasks.storage ≠ analytics.storage (§6.7)

Выбор хранилища задач (`tasks.storage`) независим от аналитического хранилища (`analytics.storage`). При `tasks.storage=sqlite` отсутствие analytics credentials не мешает task flow. Один Supabase project допустим для задач и аналитики через отдельные схемы, миграции и права.

## 5. Смена backend (controlled export/import, §6.6)

Изменение backend в действующей установке — отдельная управляемая процедура, не «на лету», не feature flag над двумя одновременными writers:

1. Quiesce claims — завершить/сбросить активные claim перед переключением.
2. Экспорт задач из текущего источника (через TaskService API: `list` + `read`).
3. Импорт в новый через `create` с сохранением `idempotencyKey` (без дублей).
4. Namespace mapping (компонент `adapter` в TaskRef), ссылки на docs/артефакты, ревизии/lease сохраняются.
5. Rollback при ошибке.

Процедура документирована отдельно; production не переключается автоматически.

## 6. Проверка после развёртывания

- `GET /health` → `{"ok":true,"service":"ocw-server","ready":true}`
- `GET /ready` → хранилище открыто, ключи загружены, `taskStore.tasks` — количество задач
- `GET /tasks/capabilities` → отчёт возможностей адаптера (`apiVersion: "task-service/v1"`, `capabilities.must` все `true`)
- Отсутствие ключа администратора → предупреждение в логе, создать ключ: `node cli.mjs key add host --role admin`
