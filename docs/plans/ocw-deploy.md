# OCW сервер: план доставки и rollback

## Установка (доставка)

1. **Код** — копия папки `server/ocw-server/` → `/opt/tfc-ocw` (установщик `deploy/install.sh` копирует `server.mjs`, `cli.mjs`, `lib/`, `proto/`, `package.json`, `README.md`).
2. **Настройки** — `/etc/tfc-ocw.env` (создаётся при первом запуске из `.env.example`, затем не перезаписывается). Главное: `PORT=8791`, `HOST=127.0.0.1`, `DATA_DIR=/var/lib/tfc-ocw`.
3. **Служба** — `tfc-ocw.service` (systemd, `User=tfcocw`, `KillMode=mixed`, `TimeoutStopSec=infinity`, sandbox `ReadWritePaths=/var/lib/tfc-ocw`). Слушает только `127.0.0.1:8791`; наружу смотрит отдельный прокси/мост.
4. **Первый ключ администратора** — `sudo -u tfcocw env DATA_DIR=/var/lib/tfc-ocw node cli.mjs key add host --role admin`. Выдаётся один раз; последний админ-ключ отозвать нельзя.
5. **Порядок**: код → systemd → ключ → `systemctl restart tfc-ocw`. Настройки, ключи и данные (`/var/lib/tfc-ocw`) установщик не трогает при обновлении.

## Откат (rollback)

**При отказе при доставке/обновлении OCW сервера:**

1. `systemctl stop tfc-ocw` — останавливает службу, дожидаясь завершения текущих операций (kill mixed, infinity timeout).
2. Вернуть код к предыдущей версии: `git checkout <старая версия>` в `/opt/tfc-ocw` (или скопировать резервную копию папки кода).
3. `systemctl start tfc-ocw` — запускает старую версию; данные и ключи в `DATA_DIR` не менялись.
4. Если откат нужен также для pack server (`/dev/*` маршруты): убрать `OCW_PROXY_BASE` из `/etc/tfc-pack.env` pack server и `systemctl restart tfc-pack` — тогда `/dev/*` снова обрабатываются pack server локально (совместимость отключена, как до подключения OCW).

**Backup `dev.db` до миграции:** при первом запуске OCW сервер копирует `worker_snapshot` и `worker_sessions` из pack-server `dev.db` (`packDataDir`). Перед копированием делается резервная копия в `<packDataDir>/dev-backup/dev-before-ocw-migration-<дата>.db` (идемпотентно, повтор не дублирует). Если миграция не удалась — восстановить pack dev.db из этой копии.

**Флаги публикации:** `AUTO_PUBLISH=dry-run` по умолчанию (pack server). `live` только явно (решение хоста). Откат публикации — `tfc admin rollback` (переключение снимка), данные на сайт не откатываются автоматически.

## Проверка после доставки

- `curl http://127.0.0.1:8791/health` → `{"ok":true,"service":"ocw-server","ready":true}`
- `curl http://127.0.0.1:8791/ready` → хранилище открыто, ключи загружены
- `systemctl status tfc-ocw` → активна, включена при загрузке
- Pack server выключен → OCW health/live sessions/аналитика живы (независимые процессы, свои данные в `DATA_DIR`)
