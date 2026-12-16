# OCW аналитика: схема Supabase (таблицы an_*)

Раздел devoted к analytic storage OpenCode Worker. Не дублирует doc:118; описывает только результирующую схему и правила её применения.

## Хранилище и место миграций

- SQL миграции: `server/ocw-server/migrations/003_analytics_schema.sql`, `004_analytics_aggregates.sql`, `005_analytics_rls.sql` и `006_analytics_aggregates_maintenance.sql` (после `002_prepare_dependencies.sql`).
- Миграция `006` добавляет функцию `analytics.refresh_aggregates`, процедуру `analytics.retention_cleanup`, колонки `stale/asOf/sourceCount/coverage` в `an_aggregates` и обновлённое представление `analytics.v_aggregates_by_project`.
- Каждая миграция применяется одной транзакцией (`psql --single-transaction --set ON_ERROR_STOP=1 --file ...`) и идемпотентна (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`, `CREATE POLICY IF NOT EXISTS`, `CREATE OR REPLACE VIEW`).
- Таблицы живут в отдельной схеме `analytics` (не `public`), чтобы не смешиваться с `ts_*` TaskService и системными объектами. `ts_*` таблицы не затрагиваются и не восстанавливаются.
- `server/ocw-server` без npm-зависимостей: только Node.js, SQL через Supabase/psql.

## Объекты аналитики

Все таблицы имеют префикс `an_` и колонку `project` для изоляции по проекту (RLS ready). Включён `row level security`; политики доступа добавлены в миграции `005_analytics_rls.sql`. Доступ через `service_role` (сервер) не ограничен RLS; остальные роли получают доступ только по политикам проекта.

| Таблица                          | Содержание                                                           | Ключ идемпотентности                                                        |
| -------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `analytics.an_raw_events`        | Сырые события генерации (start/update/end и прочие различимые типы)  | `UNIQUE(producer_id, event_id)`                                             |
| `analytics.an_requests`          | Запросы: модель, эндпоинт, типы, результат                           | `UNIQUE(logical_request_id)`                                                |
| `analytics.an_attempts`          | Попытки: задача, исполнитель, статус, токены, время                  | `UNIQUE(attempt_id)`                                                        |
| `analytics.an_sessions`          | Сессии: роль, связь с задачей и попыткой                             | `UNIQUE(session_id)`                                                        |
| `analytics.an_benchmark_runs`    | Прогоны бенчмарков: manifest, конфиг, бюджет                         | `UNIQUE(run_id)`                                                            |
| `analytics.an_benchmark_results` | Результаты бенчмарков: кейс, скор, верикт, evidence                  | —                                                                           |
| `analytics.an_external_evidence` | Внешние свидетельства: URL, издатель, дата, версия, скор, выборка/CI | `UNIQUE(evidence_id)`                                                       |
| `analytics.an_aggregates`        | Предвычисленные агрегаты (7д/30д)                                    | `UNIQUE(project, period, period_start, model, endpoint, executor, profile)` |
| `analytics.an_policy_versions`   | Версии policy: дата вступления, пороги, формулы                      | `UNIQUE(policy_version)`                                                    |

## Политики доступа (RLS) — миграция 005

Миграция `005_analytics_rls.sql` применяется одной транзакцией и идемпотентна. Она создаёт:

1. **RLS включён** на всех таблицах `analytics.an_*` (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`).
2. **service_role — полный доступ** (серверный OCW analysis repo adapter). Политика `*_service_role_full` (for all, `using (true)`, `with check (true)`) фиксирует намерение; `service_role` в Supabase обходит RLS. Ключ хранится только на сервере, никогда не попадает в браузер/раннер/логи. Выданы все права на таблицы.
3. **Клиентская политика read** (`*_client_read`, for select, to `anon, authenticated`): только строки своего `project`, фильтр `coalesce(request.jwt.claims->>'project','') = project`. Только `SELECT`.
4. **Клиентская запись отключена.** Политик `INSERT`/`UPDATE`/`DELETE` для `anon`/`authenticated` не создаётся — браузерный/сайтовый клиент не может писать analytics напрямую. Запись только через серверный repo adapter с `service-role`. Если нужна вставка клиентом — только через строго ограниченную RPC с валидацией (не входит в эту миграцию).
5. **Безопасные клиентские представления** (read-only) со строгой фильтрацией по `project` внутри:
   - `analytics.v_aggregates_by_project` — предвычисленные агрегаты (7д/30д) только своего project.
   - `analytics.v_client_metrics` — сводные метрики генерации только своего project (без раскрытия сырых событий).
   - `analytics.v_client_attempts` — попытки исполнения только своего project.
   - `analytics.v_client_sessions` — сессии только своего project.
     На представления выдан `grant select` для `anon, authenticated`.

## Негативные сценарии (проверены политиками)

- **Проект A не видит проект B:** клиент с `project=A` не получает строки `project=B` ни из сырой таблицы (политика `client_read` отфильтровывает), ни из любого безопасного представления (фильтр `project = claim` внутри представления). Распространяется на `an_raw_events`, `an_requests`, `an_attempts`, `an_sessions`, `an_benchmark_runs`, `an_benchmark_results`, `an_external_evidence`, `an_aggregates`, `an_policy_versions`.
- **Клиент не пишет:** отсутствие политик `INSERT`/`UPDATE`/`DELETE` для `anon`/`authenticated` означает отказ при любой попытке записи через клиентский ключ.
- **service_role обходит RLS — только сервер:** полный доступ ко всем строкам всех проектов имеет только серверный `service-role` ключ.
- **Без project claim / с чужым project — отказ/пусто:** `coalesce(request.jwt.claims->>'project','')` даёт `''`, что не совпадает с `NOT NULL project` любой строки — результат пуст.

## Хранение секретов (подтверждение)

В таблицах аналитики **нет колонок с полными ключами API и полными промптами** (обеспечено схемой миграций 003/004, не отменяется 005). Колонка `config` содержит только несекретный конфиг исполнителя. Это зафиксировано в правилах заполнения ниже.

## Правила заполнения

- `start/update/end` различаются по `event_type` (или версии события); финал не теряется при раннем `start` за счёт идемпотентной вставки по `UNIQUE(producer_id, event_id)`.
- `origin` принимает значения `live | probe | benchmark`.
- Ключи API и полные промпты не включаются по умолчанию: колонка `config` содержит только несекретный конфиг исполнителя; в таблицах нет колонок с полными ключами или полными промптами.
- `an_aggregates` пересчитывается аналитикой отдельно (period `7d` / `30d`, группировка по модели/эндпоинту/исполнителю/профилю).
- `an_policy_versions` хранит версии policy с датой вступления, порогами и формулами.

## Агрегаты, retention и атрибутивность (миграция 006, п.5 #761)

### `analytics.refresh_aggregates(project, period, period_start)`

SQL-функция, вычисляющая агрегат за период из `analytics.an_raw_events` и записывающая/обновляющая строку в `analytics.an_aggregates` по уникальности
`(project, period, period_start, model, endpoint, executor, profile)` (upsert).

- `period` — `7d` или `30d`; окно событий: `[period_start, period_start + period)`.
- Группировка по `(model, endpoint, executor, profile)`.
- Считаются: `event_count`, `success_count` (`outcome='success'`), `error_count` (`outcome='error'`), `asOf` (`max occurred_at`), `sourceCount` (count distinct `producer_id`), `coverage`, `stale`. `avg_duration_ms`/`tokens_in_total`/`tokens_out_total` берутся из связанных таблиц `an_attempts`/`an_requests` (в `an_raw_events` их нет) и заполняются отдельно при наличии данных.
- `updated_at = now()` при каждом пересчёте.
- Идемпотентно: повторный вызов для того же периода перезаписывает строку.
- Доступ: `service_role` — полный (`EXECUTE`); клиент читает только через `analytics.v_aggregates_by_project`.

### Колонки атрибутивности в `an_aggregates` (видимы потребителю через view)

| Колонка       | Тип                                                  | Значение                                                                                                                      |
| ------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `stale`       | `boolean` (NOT NULL, default false)                  | `true` если в окне нет событий (`event_count = 0`) или период не покрыт событиями (`coverage < 1`).                           |
| `asOf`        | `timestamptz`                                        | Время последнего события в периоде (`max(occurred_at)`). Источник правды для актуальности значения.                           |
| `sourceCount` | `bigint` (NOT NULL, default 0)                       | Число уникальных `producer_id` (источников событий) в периоде.                                                                |
| `coverage`    | `double precision` (NOT NULL, default 0, check 0..1) | Доля периода, покрытого событиями: `(max(occurred_at) - period_start) / (period_end - period_start)`, обрезанная до `[0, 1]`. |

### Статус измерения

Статус производен от сочетания `stale` и `sourceCount`/`coverage` и вычисляется потребителем:

- `measured` — есть события (`event_count > 0`) и период покрыт событиями (`coverage >= 1`, агрегат не stale).
- `provisional` — есть события, но период не полностью покрыт (`coverage < 1`, `stale = true` из-за покрытия).
- `insufficient` — событий мало/нет (`event_count = 0` или `sourceCount = 0`), `stale = true`.
- `stale` — агрегат не пересчитывался в текущем окне (последнее событие далеко, `asOf` устарело); определяется потребителем по `asOf` и `stale`.

Неизвестное ≠ ноль: отсутствие событий даёт `stale = true` / `insufficient`, а не `0` с признаком актуальности.

### Retention (миграция 006)

Процедура `analytics.retention_cleanup(p_raw_retention_days, p_aggregate_retention_days)`:

- Удаляет сырые события `an_raw_events` со `occurred_at < now() - raw_retention_days` (по умолчанию 30 дней, настраивается `OCW_ANALYTICS_RAW_RETENTION_DAYS`).
- Удаляет агрегаты `an_aggregates` с `period_start < now() - aggregate_retention_days` (по умолчанию 365 дней, настраивается `OCW_ANALYTICS_AGGREGATE_RETENTION_DAYS`).
- Идемпотентно, безопасно: удаление только по `occurred_at` / `period_start`, без семантики неоконченных сессий (см. документацию policy).
- Вызывается серверным кодом с `service_role`; пороги передаются явно (БД не читает переменные окружения).
- Индекс `an_raw_events(occurred_at)` для retention уже есть (п.1) и дублируется в 006 идемпотентно.

### Безопасное клиентское представление

`analytics.v_aggregates_by_project` возвращает все колонки агрегатов плюс `stale`, `asOf`, `sourceCount`, `coverage`, только строки своего `project` (фильтр `project = coalesce(request.jwt.claims->>'project', '')`). Клиент не имеет доступа к `an_raw_events` и к другим проектам.

## Индексы

На каждой таблице: индексы по `project` и по соответствующим фильтрам (`producer_id`, `task_id`, `attempt_id`, `session_id`, `model`, `event_type`, `origin`, `status`, `outcome` и др.) с сортировкой по времени, плюс cursor-индекс `(occurred_at|started_at|created_at|retrieved_at desc, id desc)` для курсорной пагинации. Для retention — `an_raw_events(occurred_at)`.

## Связь с другими хранилищами

Аналитика не является центральным архивом: `queue.db` (локальная durable outbox воркера) остаётся механизмом доставки; pack server не хранит копию статистики. `tasks.storage` (TaskService) не равно `analytics.storage`; выбор хранилища задач независим от аналитики.

## Fault/conformance сценарии

Полный набор сценариев неисправностей и conformance-проверок аналитики (повтор batch, out-of-order, рестарт/офлайн, отказ Supabase, stale агрегат, backpressure/outbox-full, schema mismatch, защита service-role ключа) — в `docs/state/ocw-analytics-faults.md`, со ссылками на код и Supabase проект `emwfpnnaqtpvrbnkgdsu`.

## Независимость task storage от аналитики (п.8 #761)

- **`tasks.storage` ≠ `analytics.storage`.** TaskService (таблицы `ts_*`, миграции `001`/`002`, конфиг `OCW_TASKS_*`) и аналитика (таблицы `an_*`, миграции `003`–`006`, конфиг `OCW_ANALYTICS_*`) — отдельные хранилища, отдельные миграции, отдельные credentials. Выбор хранилища задач (`builtin/sqlite` | `builtin/supabase` | `external/tfc`) задаётся конфигурацией при развёртывании и не зависит от аналитики.
- **Отсутствие аналитических credentials не блокирует нативный task flow.** `analyticsConfig.enabled` по умолчанию `false`; без `OCW_ANALYTICS_SUPABASE_URL`/`OCW_ANALYTICS_SUPABASE_SERVICE_ROLE_KEY` аналитика отключена (`disabled: true`) или пишет в bounded local outbox с честным статусом `sourceUnavailable`. TaskService (создание/чтение/выполнение задач, claim, finish) продолжает работать без сети TFC и без Supabase аналитики.
- **Outbox bounded и статус честный.** Локальный outbox аналитики (`<DATA_DIR>/analytics-outbox/`) ограничен по размеру (`OCW_ANALYTICS_OUTBOX_MAX_SIZE`, по умолчанию 1000 записей). При переполнении — отказ `OUTBOX_FULL` (503, `retryable: true`); события не discard'ятся тихо, рабочие задачи не останавливаются. Фоновый таймер восстанавливает доставку при восстановлении Supabase.
- **Pack server не хранит копию статистики.** Аналитика пишется только в Supabase проекта `emwfpnnaqtpvrbnkgdsu` (OpenCode Worker Analytics). queue.db — локальная durable outbox, не центральный архив.
