# LiteLLM шлюз для FreeLLMAPI

OpenAI-совместимый шлюз (BerriAI LiteLLM) между OpenCode и бесплатными провайдерами.
Разворачивается на `home-server` в пользовательском venv без прав root.

## Что делает

Принимает запросы в формате OpenAI API на `http://<хост>:4000/v1/...` и перенаправляет их
к бесплатным провайдерам по цепочке fallback:

1. OpenRouter `:free` — облако, один ключ, дневные лимиты.
2. Groq Free — облако, быстрое инференс, бесплатный tier.
3. Gemini Free — облако, бесплатный tier.
4. Локальная модель через Ollama (`llama3.1:8b`) — без ключа, без квот провайдеров,
   данные не уходят из локальной сети.

Если один провайдер исчерпал квоту или недоступен, LiteLLM переходит к следующему.

## Требования на хосте

- Python 3 + `pip` (уже есть на `home-server`).
- venv с `litellm` (установлен один раз, см. ниже).
- Ollama, запущенный на `http://localhost:11434` (уже есть, модели загружены).
- Интернет — для скачивания пакета и обращения к облачным провайдерам.

## Установка (один раз)

```bash
python3 -m venv ~/.local/venvs/litellm
~/.local/venvs/litellm/bin/pip install litellm==1.113.3
```

Версия закреплена (`litellm==1.113.3`).

## Конфигурация

- `config.yaml` — описание моделей и цепочки fallback.
- `.env.example` — пример переменных окружения. Скопируйте в `.env` и задайте реальные
  значения. Реальные ключи провайдеров и `LITELLM_MASTER_KEY` не хранятся в репозитории.

Переменные:

- `LITELLM_MASTER_KEY` — ключ шлюза. OpenCode передаёт его как `apiKey`.
- `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY` — ключи конечных провайдеров.
- `OLLAMA_API_KEY` — не требуется Ollama (заглушка).

## Запуск

```bash
cd gateway/litellm
cp .env.example .env
# отредактируйте .env, задав реальные ключи
bash run.sh
```

Шлюз слушает `http://0.0.0.0:4000`. OpenCode подключается:

- `baseUrl`: `http://<хост>:4000/v1`
- `apiKey`: значение `LITELLM_MASTER_KEY`
- модель: `free-gateway` (или любая из `model_list`)

## Проверка

```bash
# Список моделей шлюза
curl -s http://localhost:4000/v1/models | python3 -m json.tool | head -40

# Контрольный запрос через шлюз
curl -s http://localhost:4000/v1/chat/completions \
  -H "Authorization: Bearer $LITELLM_MASTER_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"free-gateway","messages":[{"role":"user","content":"Ответь одним словом: OK"}],"max_tokens":16}' | python3 -m json.tool
```

## Что проверено (на этом хосте)

- `pip install litellm==1.113.3` (+ `litellm[proxy]`) в пользовательском venv — успешно.
- `litellm --config config.yaml` запускает прокси на `http://127.0.0.1:4000`, все 5
  моделей из `config.yaml` видны в `/v1/models`.
- `/v1/chat/completions` через локальную модель `ollama-local` (Ollama на `11434`)
  возвращает ответ в формате OpenAI (`choices[0].message.content`).
- Совместимость с OpenCode: официальный клиент `openai` с
  `base_url=http://127.0.0.1:4000/v1` и `apiKey=<LITELLM_MASTER_KEY>` успешно
  получает список моделей и делает чат-запрос — как подключает OpenCode провайдера
  `openai` с кастомным `baseUrl`.

## Ограничения

- Без ключей конечных провайдеров (OpenRouter, Groq, Gemini) через шлюз работают только
  шаги, не требующие ключа — локальная Ollama. Живая приёмка облачных шагов требует
  ключей от администратора (блокировка — см. итоговый отчёт задачи #661).
- Fallback в LiteLLM срабатывает на временные ошибки (rate limit, таймаут, 5xx), но **не**
  на `401 Unauthorized` (неверный/отсутствующий ключ первого провайдера не приводит к
  переходу ко второму). Для рабочей цепочки OpenRouter → Groq → Gemini → Ollama нужны
  валидные ключи облачных провайдеров.
- LiteLLM сам не хостит модели — он только проксирует запросы к провайдерам.
- Разворачивание как системной службы (systemd) не входит в эту задачу: не меняются
  службы, конфиги и права `master`.
