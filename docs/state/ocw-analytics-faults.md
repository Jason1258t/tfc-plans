# OCW аналитика: fault/conformance сценарии

Описывает ожидаемое поведение аналитики OpenCode Worker при неисправностях и пограничных условиях, и как каждое сценарий проверяется. Дополняет `docs/state/ocw-analytics-schema.md` (схема `an_*`, миграции 003–006, RLS, агрегаты, retention). Не является кодом; не содержит секретов.

## Хранилище и цель аналитики

- **Supabase проект:** `emwfpnnaqtpvrbnkgdsu` (OpenCode Worker Analytics). Запись и чтение идут через сервер OCW (service-role ключ), браузер/раннер ключ не получают.
- **Код записи:** `server/ocw-server/lib/analytics-repo.mjs` (`openAnalyticsRepo`, `recordBatch`, bounded file outbox, экспоненциальный backoff, `SOURCE_UNAVAILABLE`, `OUTBOX_FULL`).
- **Маршруты сервера:** `server/ocw-server/server.mjs` (`POST /analytics/events` — запись, только `admin/worker`; `GET /analytics/:name` — чтение безопасных view через `analyticsClient`; task flow не зависит от аналитики).
- **Миграции:** `server/ocw-server/migrations/003_analytics_schema.sql`, `004_analytics_aggregates.sql`, `005_analytics_rls.sql`, `006_analytics_aggregates_maintenance.sql` (одна транзакция, идемпотентно, `ADD COLUMN IF NOT EXISTS`, `CREATE OR REPLACE`).
- **Конфиг:** `server/ocw-server/lib/config.mjs` (`OCW_ANALYTICS_*` — URL, service-role ключ, outbox директория/размер, retry max/backoff, retention).
- **TaskService:** `server/ocw-server/lib/task-store*.mjs` — отдельное хранилище задач; аналитика не пишет и не читает задачи, не блокирует нативный task flow.
- **Локальная durable outbox:** `queue.db`-парадигма воркера (файлы на диске под `OCW_ANALYTICS_OUTBOX_DIR`, по умолчанию `<dataDir>/analytics-outbox`) — механизм доставки, не центральный архив.

## Сценарии

### 1. Повтор batch (duplicate events с тем же producer_id+event_id)

**Описание.** Collector может доставить один и тот же batch событий дважды (повтор сетевого запроса, повторная доставка из outbox). События различаются парой `producer_id + event_id`.

**Ожидаемое поведение.**

- Вставка в `analytics.an_raw_events` идёт с `on_conflict (producer_id, event_id)` и `resolution=merge-duplicates` (Supabase) / `ON CONFLICT DO NOT NULL` на уровне клиента — дубли игнорируются.
- Повтор не удваивает строки и не удваивает суммы в агрегатах (`event_count`, `success_count`, `tokens_in_total` и т.п. считаются по уникальным событиям).
- Возвращается `skippedDuplicates > 0` для повторных событий; `accepted` учитывает только реально вставленные.

**Как проверяется.**

1. Отправить batch с событиями, у которых одинаковые `producer_id` + `event_id`, дважды подряд через `POST /analytics/events`.
2. Проверить, что в `an_raw_events` осталась ровно одна строка на пару (producer_id, event_id).
3. Проверить `skippedDuplicates` во втором ответе > 0, а `accepted` — только за новые события.
4. Вызвать `analytics.refresh_aggregates` для периода и убедиться, что агрегаты не удвоились (суммы совпадают с однократной поставкой).

**Статус:** реализовано в коде (`analytics-repo.mjs` `supabaseInsert` с `on_conflict`, `writeToSupabase` `skippedDuplicates`).

---

### 2. Out-of-order события

**Описание.** События одного периода могут прийти не по времени (`occurred_at` не монотонно) — например, `end` раньше `start`, или события с разными `occurred_at` в одном batch.

**Ожидаемое поведение.**

- Каждое событие — своя строка в `an_raw_events` по `UNIQUE(producer_id, event_id)`; порядок приёма не важен.
- Агрегаты (`analytics.refresh_aggregates`) группируют события по `(model, endpoint, executor, profile)` в окне `[period_start, period_end)` и считают `event_count`, `success_count`, `error_count`, `avg_duration_ms`, `tokens_in_total`, `tokens_out_total`, `asOf = max(occurred_at)`, `sourceCount`, `coverage`. Результат не зависит от порядка вставки.
- Повторный вызов `refresh_aggregates` для того же периода перезаписывает строку (upsert), итог актуализируется.

**Как проверяется.**

1. Отправить события одного периода с `occurred_at` в обратном порядке (end → start → update).
2. Проверить, что все строки вставлены (нет ошибок, нет потерь).
3. Вызвать `refresh_aggregates(project, '7d', period_start)` и сверить `event_count` с числом уникальных событий, `asOf` — с максимальным `occurred_at`, суммы токенов — с суммой по всем событиям.
4. Повторить вызов `refresh_aggregates` — строка обновляется, не дублируется.

**Статус:** реализовано в коде (миграция 003 `UNIQUE(producer_id, event_id)`, 006 `refresh_aggregates` upsert).

---

### 3. Restart сервера / offline → reconnect

**Описание.** Сервер OCW останавливается (перезагрузка, останов контейнера) или теряет связь с Supabase, затем восстанавливается. Outbox должен пережить рестарт, так как записи лежат в файлах на диске.

**Ожидаемое поведение.**

- Outbox-записи (файлы `*.json` в `OCW_ANALYTICS_OUTBOX_DIR`) сохраняются на диске и доступны после перезапуска процесса.
- При старте сервера фоновый таймер (`ensureFlushTimer`, интервал `Math.min(retryBackoffMs, 5000)`, `unref`) восстанавливается и начинает достоверную доставку накопленных записей.
- При повторной доставке тех же событий идемпотентность (сценарий 1) предотвращает удвоение.
- TaskService при старте сбрасывает неистёкшие claim (`taskStore.resetClaimsOnStart()` в `server.mjs`) — рабочие задачи не «зависают» на claim от мёртвого экземпляра.
- Аналитика не останавливает рабочие задачи: запись в outbox не блокирует `POST /tasks/*`.

**Как проверяется.**

1. Запустить сервер с `OCW_ANALYTICS_ENABLED=1` и корректными credentials, но недоступным Supabase (например, неверный URL/без сети).
2. Сделать несколько `POST /analytics/events` — события попадают в outbox (файлы на диске), ответ `503` / `outbox: true`.
3. Остановить сервер, убедиться, что файлы outbox на месте.
4. Снова запустить сервер — фоновый таймер iniziaет flush, записи доставляются в Supabase при восстановлении связи, outbox опустеет.
5. Проверить, что task flow (создание/чтение задач) работал во время остановки аналитики и после перезапуска.

**Статус:** реализовано в коде (`analytics-repo.mjs` `ensureFlushTimer`/`flushOutbox`, outbox на диске; `server.mjs` `resetClaimsOnStart`).

---

### 4. Отказ Supabase (5xx / сеть)

**Описание.** Supabase недоступен (HTTP 5xx, таймаут, сеть, DNS). Analytics не должна падать, прятать ошибку или перенаправлять запись куда-то ещё.

**Ожидаемое поведение.**

- `POST /analytics/events` возвращает `503` с кодом `SOURCE_UNAVAILABLE` (или `OUTBOX_FULL` при переполнении — сценарий 6).
- События пишутся в **bounded local outbox** (файлы на диске), а не в любой второй бэкенд.
- Фоновая доставка retry с экспоненциальным backoff: `backoff = retryBackoffMs * 2^(attempts-1)` до `retryMax` попыток, затем запись помечается `dead` (остаётся в outbox, не удаляется тихо).
- **Нет скрытого фоллбэка на второй backend** — только Supabase (один целевой источник) + локальный outbox.
- **Нет записи в TaskService** — аналитика не пишет задачи, не вызывает `task-store*.mjs`, не блокирует `task flow`.
- При отсутствии credentials вообще — аналитика отключена или пишет в bounded outbox с честным статусом (`SOURCE_UNAVAILABLE`, `disabled: true`).

**Как проверяется.**

1. Указать несуществующий `OCW_ANALYTICS_SUPABASE_URL` (или перекрыть сетевой доступ) и оставить `OCW_ANALYTICS_ENABLED=1`.
2. Отправить `POST /analytics/events` — ответ `503`, `code: 'SOURCE_UNAVAILABLE'`, `outbox: true` (или `sourceUnavailable: true`).
3. Убедиться, что появились файлы в `OCW_ANALYTICS_OUTBOX_DIR`.
4. Поднять Supabase (или восстановить сеть) — дождаться фонового flush, изучить, что outbox очистился и записи попали в `an_raw_events`.
5. Проверить код: нет вызова второго бэкенда и ninguna записи в TaskService из `analytics-repo.mjs`.

**Статус:** реализовано в коде (`analytics-repo.mjs` `recordPath` → `enqueueOutbox`, `checkSupabaseResponse` 503→`SOURCE_UNAVAILABLE`, экспоненциальный backoff в `attemptDeliverOne`, `OUTBOX_DEAD` не удаляется).

---

### 5. Устаревшая сводка (stale aggregate)

**Описание.** Агрегат за период не отражает текущее состояние (нет событий в окне, период не покрыт, последнее событие далеко). Потребитель не должен принимать stale за актуальное.

**Ожидаемое поведение.**

- Колонки атрибутивности `stale` (boolean), `asOf` (timestamptz, время последнего события), `sourceCount` (число уникальных `producer_id`), `coverage` (доля покрытия периода 0..1) добавляются миграцией 006 и видны через `analytics.v_aggregates_by_project`.
- `stale = true` если `event_count = 0` или `coverage < 1` (см. 006, логика `refresh_aggregates`).
- Потребитель (сайт/отчёт) должен ориентироваться на `stale`, `asOf`, `sourceCount`, `coverage`, а не считать отсутствие событий равным нулю с признаком актуальности.
- Статусы измерения (вычисляются потребителем): `measured`, `provisional`, `insufficient`, `stale` (см. `docs/state/ocw-analytics-schema.md` §«Статус измерения»).

**Как проверяется.**

1. Наполнить `an_raw_events` событиями только за часть периода.
2. Вызвать `refresh_aggregates` и прочитать строку через `analytics.v_aggregates_by_project` (или `GET /analytics/aggregates`).
3. Убедиться, что `stale = true`, `asOf` = время последнего события, `coverage < 1`, `sourceCount` отражает число источников.
4. Потребительский код: при `stale = true` не отображать значение как актуальное (`measured`); показывать признак неполноты/устаревания с `asOf`.

**Статус:** реализовано в коде (миграция 006 колонки `stale/asOf/sourceCount/coverage`, функция `refresh_aggregates`, view `v_aggregates_by_project`); документация статусов — в `docs/state/ocw-analytics-schema.md`.

---

### 6. Задержка записи (backpressure, outbox заполнен)

**Описание.** Если Supabase недоступен долго, outbox заполняется до лимита `OCW_ANALYTICS_OUTBOX_MAX_SIZE` (по умолчанию 1000 записей).

**Ожидаемое поведение.**

- При `outboxFreeSlots <= 0` запись не принимается: честный отказ с кодом `OUTBOX_FULL`, HTTP `503`, поле `retryable: true` (`analytics-repo.mjs` `enqueueOutbox`).
- События не discard'ятся тихо — клиент видит ошибку и может повторить позже.
- Рабочие задачи продолжают работать: аналитика не блокирует `task flow`, `POST /tasks/*` не зависит от результата `recordBatch`.
- Outbox ограничен по размеру (bounded) — не растёт бесконечно и не истощает диск.

**Как проверяется.**

1. Задать маленький `OCW_ANALYTICS_OUTBOX_MAX_SIZE` (например, 5) и сделать Supabase недоступным.
2. Выполнить больше 5 `POST /analytics/events` — первые 5 уходят в outbox, 6-я и далее возвращают `503`, `code: 'OUTBOX_FULL'`, `retryable: true`, `outboxFull: true`.
3. Параллельно выполнить `POST /tasks/…` — рабочие задачи создаются/читаются обычным образом (аналитика не блокирует).
4. Восстановить Supabase — фоновый flush освобождает слоты, `OUTBOX_FULL` больше не возвращается.

**Статус:** реализовано в коде (`analytics-repo.mjs` `enqueueOutbox` `free <= 0` → `OUTBOX_FULL 503 retryable: true`; `server.mjs` статус 503 при `outboxFull`).

---

### 7. Schema mismatch (старые/новые колонки)

**Описание.** Между версиями кода и схемы БД могут появиться отсутствующие (старые клиенты/код) или новые (миграция ещё не применена/частично применённая) колонки.

**Ожидаемое поведение.**

- Все миграции идемпотентны: `CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION/VIEW/PROCEDURE`, `CREATE INDEX IF NOT EXISTS`. Повторное применение не ломается.
- Новые колонки (`stale`, `asOf`, `sourceCount`, `coverage` в `an_aggregates` — миграция 006) заполняются значениями по умолчанию (`stale default false`, `sourceCount default 0`, `coverage default 0`, `asOf`nullable).
- Код (`analytics-repo.mjs`, `analytics-client.mjs`) не ломается на отсутствующих опциональных колонках — читает/пишет только известные наборы полей; отсутствие колонки не вызывает падения сервера.
- `ts_*` таблицы TaskService и схема `public` не затрагиваются миграциями аналитики.

**Как проверяется.**

1. Применить миграции 003–006 дважды подряд — ошибок нет (`ADD COLUMN IF NOT EXISTS`, `CREATE OR REPLACE`).
2. Убедиться, что `an_aggregates` содержит колонки `stale`, `asOf`, `sourceCount`, `coverage` со значениями по умолчанию для старых строк.
3. Запустить сервер с кодом `analytics-repo.mjs` против БД, где часть колонок отсутствует — сервер стартует, `recordBatch`/`flush` не падают на отсутствующих опциональных колонках (пишут только известные поля).
4. Проверить, что `ts_*` таблицы не изменены миграциями аналитики.

**Статус:** реализовано в коде (миграции 003–006 с `IF NOT EXISTS`/`ADD COLUMN IF NOT EXISTS`/`CREATE OR REPLACE`; `analytics-repo.mjs` пишет фиксированный набор полей).

---

### 8. service-role ключ не попадает в браузер/раннер/логи

**Описание.** service-role ключ Supabase даёт полный доступ ко всем строкам всех проектов (обходит RLS). Он должен оставаться только на сервере.

**Ожидаемое поведение.**

- `OCW_ANALYTICS_SUPABASE_SERVICE_ROLE_KEY` читается только в `server/ocw-server/lib/config.mjs` и используется в `server/ocw-server/lib/analytics-repo.mjs` и `analytics-client.mjs` (заголовки `apikey`/`Authorization: Bearer`).
- Запись (`POST /analytics/events`) и чтение (`GET /analytics/:name`) делаются сервером от своего имени через service-role; браузерный/сайтовый клиент получает только данные через безопасные view (`v_aggregates_by_project`, `v_client_metrics`, `v_client_attempts`, `v_client_sessions`) с фильтрацией по `project`.
- Ключ не логируется: в `analytics-repo.mjs`/`analytics-client.mjs` ошибки содержат статус и обрезанное тело (`body.slice(0, 200)`), без ключа; `config` не печатается в логи.
- Клиентская запись (`INSERT`/`UPDATE`/`DELETE` через `anon`/`authenticated`) отключена — нет политик RLS на запись (миграция 005).
- service-role ключ не попадает в клиентские бандлы, переменные окружения браузера, логи раннера.

**Как проверяется.**

1. Прочитать `config.mjs`, `analytics-repo.mjs`, `analytics-client.mjs`, `server.mjs` — ключ используется только на сервере (переменные окружения сервера), никогда не передаётся клиенту.
2. Убедиться, что в репозитории нет закоммиченного `.env` с реальным ключом и что ключ не появляется в `console.error`/`console.log` (ошибки обрезаны, без ключа).
3. Проверить RLS: клиент с ключом `anon`/`authenticated` не может сделать `INSERT` в `analytics.an_*` (нет политик записи).
4. Попробовать прочитать агрегат через `GET /analytics/aggregates` — сервер возвращает данные, клиент не видит ключ.

**Статус:** реализовано в коде (заголовки service-role только на сервере, RLS политики чтения только своего project, нет политик записи для клиента, логи без ключа).

---

## Аналитика не блокирует нативный task flow

TaskService (`task-store*.mjs`, `createTaskApi`, маршруты `POST/GET/PATCH /tasks/*`) полностью независим от аналитики:

- `POST /analytics/events` — отдельный маршрут, результат не влияет на ответ task-маршрутов.
- При `OCW_ANALYTICS_ENABLED` не задан или credentials отсутствуют — `analyticsRepo = null`, `recordBatch` возвращает `disabled: true` / `SOURCE_UNAVAILABLE`, task flow продолжает работу.
- При отказе Supabase — запись уходит в bounded outbox или возвращает `503 SOURCE_UNAVAILABLE` / `OUTBOX_FULL`; task flow не прерывается и не ждёт доставки аналитики.
- Аналитика не пишет в `ts_*` таблицы и не читает из них; выбор хранилища задач (`builtin`/`supabase`/`tfc`) независим от аналитики.

## Ссылки

- Код записи аналитики: `server/ocw-server/lib/analytics-repo.mjs`
- Маршруты сервера: `server/ocw-server/server.mjs` (`POST /analytics/events`, `GET /analytics/:name`, `resetClaimsOnStart`)
- Клиент чтения: `server/ocw-server/lib/analytics-client.mjs`
- Конфиг: `server/ocw-server/lib/config.mjs` (`OCW_ANALYTICS_*`)
- Миграции: `server/ocw-server/migrations/003_analytics_schema.sql`, `004_analytics_aggregates.sql`, `005_analytics_rls.sql`, `006_analytics_aggregates_maintenance.sql`
- Схема и статус измерений: `docs/state/ocw-analytics-schema.md`
- Supabase проект: `emwfpnnaqtpvrbnkgdsu` (запись и чтение только через сервер OCW, service-role ключ)

## Секреты

В этом документе и в связанном коде **нет секретов**: service-role ключ Supabase存在 только в переменных окружения сервера (`OCW_ANALYTICS_SUPABASE_SERVICE_ROLE_KEY`), не коммитится в репозиторий, не попадает в браузер, раннер или логи. Таблицы аналитики не хранят ключи API и полные промпты (колонка `config` — только несекретный конфиг исполнителя, см. миграцию 003 и `limitConfig` в `analytics-repo.mjs`).
