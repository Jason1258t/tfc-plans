---
name: supabase-mcp
description: Подключение агентов и воркера к Supabase MCP проекта tfc-plans — проектный OAuth-сервер, конфиг Codex, PAT воркера, глобальный сервер OpenCode supabase-worker. Используй для «подключить агента/воркера к Supabase MCP».
---

# Подключение агентов и воркера к Supabase MCP

Сборка tfc-plans использует хостовую базу Supabase (`emwfpnnaqtpvrbnkgdsu`). URL — конфигурация, не секрет. Каждый клиент авторизуется сам (OAuth); коммит конфига не авторизует другой компьютер и не даёт доступа автономному воркере.

## 1. Проектный opencode.json (OAuth, коммитится)

В корне репозитория `opencode.json` регистрирует удалённый сервер `supabase` на URL проекта Supabase. Без путей машины и без секретов — OAuth-учётные данные остаются в локальном хранилище клиента.

Каждый клиент авторизуется отдельно: `claude /mcp` → Supabase → Authenticate, `opencode mcp auth supabase` или `codex mcp login supabase`. Токена в коммите нет.

## 2. Пользовательский конфиг Codex — ~/.codex/config.toml

Добавь блок `[mcp_servers.supabase]` с тем же URL (без секретов). Интерактивная авторизация:

```
codex mcp login supabase
```

Токена в конфиге нет. Точный синтаксис блока заголовков требует сверки с документацией Codex.

## 3. Unattended PAT воркера — ~/.config/tfc/worker.env

Ключ `SUPABASE_ACCESS_TOKEN`, права `0600`. Значение не коммитится, не передаётся аргументами команд и не пишется в журнал. Секрет подаётся через защищённый временный файл/SSH stdin; стаaging после проверки удаляется.

## 4. Глобальный OpenCode сервер supabase-worker — ~/.config/opencode/opencode.json

Удалённый сервер с заголовком `Authorization: Bearer {env:SUPABASE_ACCESS_TOKEN}`. Имя уникальное — `supabase-worker`, а не `supabase`, потому что проектная `opencode.json` полностью заменяет одноимённый глобальный сервер.

`SUPABASE_ACCESS_TOKEN` подставляется из окружения воркера.

## 5. Настройка воркера

Выполняется от имени воркера через `ocw run`, без перезапуска активной попытки. Воркер использует `HOME=/var/lib/ocworker/agent`, `XDG_CONFIG_HOME=/var/lib/ocworker/agent/.config` — там читается глобальный `opencode.json` с сервером `supabase-worker`.

## 6. Проверки

- Официальный MCP SDK: `listTools` + `execute_sql (select 1)` — с хоста (home-server), не через фикстуры.
- `OpenCode serve --stdio` с `HOME`/`XDG_CONFIG_HOME` как у runner, затем `GET /api/agent` (инициализация встроенных плагинов) и `GET /api/mcp` (до инициализации может быть пустой список). Проверочную сессию удалить.

Не переключай хранилище задач/аналитики.
