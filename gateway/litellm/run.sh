#!/usr/bin/env bash
# Запуск LiteLLM шлюза (FreeLLMAPI) в eigenen venv (без root).
set -euo pipefail

cd "$(dirname "$0")"

VENV=/var/lib/ocworker/agent/.local/venvs/litellm
if [ ! -x "$VENV/bin/python3" ]; then
  echo "venv не найден: $VENV" >&2
  exit 1
fi
# shellcheck disable=SC1091
source "$VENV/bin/activate"

# Подгрузить переменные окружения из .env, если есть (ключи провайдеров, master_key).
if [ -f .env ]; then
  set -a
  . ./.env
  set +a
fi

# Порт шлюза (OpenCode подключается к baseUrl http://<хост>:4000/v1).
PORT="${LITELLM_PORT:-4000}"

exec python3 -m litellm --config config.yaml --port "$PORT" --host 0.0.0.0
