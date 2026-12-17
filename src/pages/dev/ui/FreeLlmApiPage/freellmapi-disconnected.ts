/** Неподключённые шлюзы FreeLLMAPI: порядок по рекомендованности, описание, условия и шаги подключения.
 *
 * Источник: исследования dev-задачи #641 «Воркер: FreeLLMAPI» —
 * `freellmapi-providers.md`, `freellmapi-connection-plan.md`, итоговый отчёт
 * `freellmapi-final-report.md` (вложения задачи #641). Данные взяты из публичной документации
 * провайдеров, реальная регистрация и вызов API не выполнялись. Квоты и лимиты могут меняться —
 * сверяйте с каталогом провайдера (GET /v1/models).
 *
 * Порядок по рекомендованности совпадает с итоговым отчётом #641:
 * OpenRouter → Groq → Google AI Studio → Cloudflare Workers AI → Cohere.
 *
 * Подозрительные проекты («бесплатный неограниченный доступ без хостинга моделей») исключены —
 * см. задачу #663 и `freellmapi-scams-and-packages.md`.
 */

export interface DisconnectedGateway {
  /** Идентификатор шлюза (используется как ключ и часть baseUrl/OpenCode provider id). */
  id: string;
  /** Название шлюза. */
  label: string;
  /** Что это за провайдер (коротко). */
  what: string;
  /** Бесплатный tier и квота. */
  freeTier: string;
  /** Нужна ли платёжная карта / телефон для бесплатного tier. */
  cardRequired: boolean;
  /** OpenAI-совместимый endpoint для подключения в OpenCode. */
  endpoint: string;
  /** Пошаговая инструкция подключения. */
  steps: string[];
  /** Проверочная команда (curl), не содержащая реального ключа. */
  checkCommand: string;
  /** Примечания / не подтверждено документацией. */
  notes?: string[];
  /** Рекомендуемая позиция в списке (1 = первый). */
  rank: number;
}

export const DISCONNECTED_GATEWAYS: DisconnectedGateway[] = [
  {
    id: 'openrouter-free',
    label: 'OpenRouter (:free модели)',
    rank: 1,
    what: 'Агрегатор бесплатных моделей: один ключ открывает доступ к многим моделям с суффиксом :free (nemotron, gemma-4, ling, ernie и др.).',
    freeTier:
      '~50 запросов/день на модели :free без покупки; после покупки ≥ $10 — до 1000 запросов/день. Только модели :free или роутер openrouter/free.',
    cardRequired: false,
    endpoint: 'https://openrouter.ai/api/v1',
    steps: [
      'Зарегистрируйтесь на https://openrouter.ai через email или OAuth (Google/GitHub и др.). Карта для бесплатного tier не нужна; телефон не требуется.',
      'Создайте API-ключ в разделе Keys личного кабинета (примерный путь: https://openrouter.ai/keys).',
      'Добавьте провайдера в конфиг OpenCode: baseUrl https://openrouter.ai/api/v1, apiKey из переменной окружения OPENROUTER_API_KEY, модели с суффиксом :free.',
      'Проверьте: curl с заголовком Authorization: Bearer $OPENROUTER_API_KEY на /api/v1/models должен вернуть список моделей.',
    ],
    checkCommand: 'curl -H "Authorization: Bearer $OPENROUTER_API_KEY" https://openrouter.ai/api/v1/models',
    notes: [
      'Способ регистрации (email vs OAuth) и точное название пункта меню с ключом не подтверждены визуально — см. страницу входа на сайте.',
      'Фолбэк с :free на платную модель тарифицируется — для бесплатного режима перечисляйте только модели :free или роутер openrouter/free.',
    ],
  },
  {
    id: 'groq-free',
    label: 'Groq (Free план)',
    rank: 2,
    what: 'Быстрые open-weight модели (gpt-oss-120b, gpt-oss-20b, qwen3) с реальным бесплатным планом без карты. Есть готовая интеграция с OpenCode.',
    freeTier:
      'gpt-oss-120b/20b, qwen3 — 30 RPM / 1K RPD / 8K TPM / 200K TPD; whisper-large-v3 — 20 RPM / 2K RPD. Лимиты привязаны к организации.',
    cardRequired: false,
    endpoint: 'https://api.groq.com/openai/v1',
    steps: [
      'Зарегистрируйтесь на https://console.groq.com через email или OAuth (Google/GitHub). Карта нужна только для перехода на Developer (платный) tier; для Free не требуется.',
      'Создайте API-ключ в консоли Groq, раздел API Keys (примерный путь: https://console.groq.com/keys).',
      'Добавьте провайдера в конфиг OpenCode: baseUrl https://api.groq.com/openai/v1, apiKey из GROQ_API_KEY.',
      'Проверьте: curl с заголовком Authorization: Bearer $GROQ_API_KEY на /v1/models.',
    ],
    checkCommand: 'curl -H "Authorization: Bearer $GROQ_API_KEY" https://api.groq.com/openai/v1/models',
    notes: [
      'Точное название пункта меню с ключом в консоли Groq не подтверждено визуально.',
      'Есть готовая интеграция Groq с OpenCode (console.groq.com/docs/coding-with-groq/opencode).',
    ],
  },
  {
    id: 'gemini-free',
    label: 'Google AI Studio / Gemini API',
    rank: 3,
    what: 'Самый щедрый бесплатный tier: Gemini 3.8 Flash, 3.6 Flash, 3.5 Flash-Lite, 4 Hydrogen и др. — input/output токены бесплатно.',
    freeTier:
      'Бесплатные модели Gemini с лимитами RPM/TPM/RPD за проект (показываются в AI Studio). RPD сбрасывается в полночь PT. Данные free tier используются Google для улучшения продуктов.',
    cardRequired: false,
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    steps: [
      'Войдите на https://aistudio.google.com через Google-аккаунт. Карта не нужна для free tier.',
      'Создайте API-ключ в AI Studio, раздел «Get API key» → API keys.',
      'Добавьте провайдера в конфиг OpenCode: baseUrl https://generativelanguage.googleapis.com/v1beta/openai/, apiKey из GOOGLE_API_KEY / GEMINI_API_KEY.',
      'Проверьте: curl с заголовком Authorization: Bearer $GOOGLE_API_KEY на /v1beta/openai/models.',
    ],
    checkCommand:
      'curl -H "Authorization: Bearer $GOOGLE_API_KEY" https://generativelanguage.googleapis.com/v1beta/openai/models',
    notes: [
      'Часть проектов может потребовать «verification» (тип не раскрыт в документации) — если появится, подождите или используйте другой Google-аккаунт.',
      'Точные лимиты по каждой модели видны только в консоли AI Studio.',
    ],
  },
  {
    id: 'cloudflare-free',
    label: 'Cloudflare Workers AI',
    rank: 4,
    what: '10 000 Neurons/день бесплатно навсегда на аккаунт; много open-моделей, аккаунт по email. Часть сильных моделей платная.',
    freeTier: '10 000 Neurons/день; text-generation 300 запросов/мин. Аккаунт Cloudflare по email, карта не нужна.',
    cardRequired: false,
    endpoint: 'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1',
    steps: [
      'Зарегистрируйте бесплатный аккаунт Cloudflare на https://dash.cloudflare.com (email). Карта не нужна для бесплатного лимита Neurons.',
      'Получите Account ID из URL консоли и API-токен в профиле Cloudflare (API Tokens).',
      'Добавьте провайдера в конфиг OpenCode: baseUrl https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1, модели с префиксом @cf/, apiKey из CLOUDFLARE_API_TOKEN.',
      'Проверьте: curl с заголовком Authorization: Bearer $CLOUDFLARE_API_TOKEN на /accounts/$CLOUDFLARE_ACCOUNT_ID/ai/v1/models.',
    ],
    checkCommand:
      'curl -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/ai/v1/models',
    notes: [
      'Точное имя пункта с API-токеном в консоли Cloudflare и список бесплатных моделей на дату проверки не уточнены.',
      'Часть сильных моделей (DeepSeek V4, GLM, Kimi, inkling) требует Workers Paid / AI Gateway credits.',
    ],
  },
  {
    id: 'cohere-trial',
    label: 'Cohere (trial key)',
    rank: 5,
    what: 'Запасной шлюз для чата, эмбеддингов и реранка; trial key бесплатен, карта не требуется.',
    freeTier:
      '20 запросов/мин на chat-модели; новые модели — до 1000 вызовов/месяц. Embed 2000 inputs/min, rerank 10 req/min.',
    cardRequired: false,
    endpoint: 'https://api.cohere.ai/compatibility/v1',
    steps: [
      'Зарегистрируйтесь на https://dashboard.cohere.com через email. Карта не требуется.',
      'Создайте trial key на dashboard.cohere.com/api-keys.',
      'Добавьте провайдера в конфиг OpenCode: OpenAI-совместимый Compatibility API https://api.cohere.ai/compatibility/v1, apiKey из COHERE_API_KEY.',
      'Проверьте: curl с заголовком Authorization: Bearer $COHERE_API_KEY на /compatibility/v1/models.',
    ],
    checkCommand: 'curl -H "Authorization: Bearer $COHERE_API_KEY" https://api.cohere.ai/compatibility/v1/models',
    notes: [
      'Точное название раздела с ключом в дашборде Cohere не подтверждено визуально.',
      'Хорошо как резервный/эмбетдинг-шлюз из-за маленькой квоты.',
    ],
  },
];

/** Шлюзы, которые требуют карту или не имеют бесплатного API tier — не подключаются бесплатно. */
export const NOT_RECOMMENDED_GATEWAYS: Array<{ id: string; label: string; reason: string }> = [
  {
    id: 'cerebras',
    label: 'Cerebras',
    reason:
      'Бесплатный пробный период $5, но карта обязательна иначе API неактивен — блокер для бесплатного подключения.',
  },
  {
    id: 'mistral',
    label: 'Mistral API',
    reason: 'Бесплатный режим — только чат Vibe, API-запросы возвращают 402 без prepaid-кредитов.',
  },
  {
    id: 'together',
    label: 'Together AI',
    reason: 'Бесплатный tier не документирован; inference — prepaid credits.',
  },
  {
    id: 'fireworks',
    label: 'Fireworks AI',
    reason: 'Бесплатного inference-tier нет; предоплата картой.',
  },
  {
    id: 'deepinfra',
    label: 'DeepInfra',
    reason: '«To get started, add a card or pre-pay»; бесплатные кредиты не документированы.',
  },
  {
    id: 'perplexity',
    label: 'Perplexity API',
    reason: 'Только платные тарифы / AWS Marketplace.',
  },
  {
    id: 'ai21',
    label: 'AI21 Labs',
    reason: 'Бесплатный API не описан; ориентирован на enterprise.',
  },
  {
    id: 'huggingface',
    label: 'Hugging Face Inference Providers',
    reason: 'Free-пользователи — $0 кредитов в месяц (по сути бесплатного tier нет).',
  },
  {
    id: 'github-models',
    label: 'GitHub Models',
    reason: 'Сервис полностью выведен из эксплуатации 2026-07-30.',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek API',
    reason: 'Стабильного бесплатного tier нет (только возможные пробные кредиты новым аккаунтам).',
  },
];

/** Рекомендуемый порядок подключения (из итогового отчёта #641). */
export const RECOMMENDED_ORDER: string[] = [
  'openrouter-free',
  'groq-free',
  'gemini-free',
  'cloudflare-free',
  'cohere-trial',
];
