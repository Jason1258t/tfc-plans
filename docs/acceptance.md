# Документация приёмки кейсов и задач (задача #696)

Формат сценария приёмки для бенчмарков и обычных задач без своей арены.
Используются существующие project checks / browser / stand. Результат — JSON
`passed/failed/unverified/skipped` со ссылкой на доказательство для benchmark
processor #762. Judge и версия проверок pin'ятся.

## Формат кейса (case/usecase)

Файл `scripts/acceptance/cases/<id>.json` по схеме `scripts/acceptance/schema.json`:

| Поле                                | Назначение                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| `schemaVersion`                     | Версия формата, `"1"`.                                                        |
| `caseId`                            | Уникальный идентификатор кейса.                                               |
| `title`                             | Название кейса.                                                               |
| `input`                             | Входные данные: адаптер, команда, параметры среды.                            |
| `expected`                          | Ожидаемое поведение: код завершения, содержимое вывода.                       |
| `verification.criteria[].id`        | Идентификатор критерия.                                                       |
| `verification.criteria[].title`     | Описание критерия.                                                            |
| `verification.criteria[].mandatory` | Обязательный критерий: без него не бывает `passed`.                           |
| `verification.criteria[].adapter`   | `project` / `browser` / `stand`.                                              |
| `verification.criteria[].command`   | Команда адаптера.                                                             |
| `verification.adapters[]`           | Какие адаптеры требуются кейсу.                                               |
| `verification.holdout`              | Независимый holdout: отдельные входы/ожидания, не входящие в основной прогон. |
| `budget`                            | Бюджет времени/памяти/токенов.                                                |
| `judge.version`                     | Версия оценщика (судьи), pin'ится.                                            |
| `judge.pinned`                      | `true` — версия закреплена.                                                   |

## Вердикты

- `passed` — все обязательные критерии пройдены, evidence приложен.
- `failed` — хотя бы один обязательный критерий не пройден.
- `unverified` — обязательный критерий не проверяется (нет среды/браузера/стенда или нет evidence). Не считается успехом.
- `skipped` — кейс пропущен (не применим к текущей среде).

Отсутствие 증거 не превращается в `passed`: без evidence обязательный критерий — `unverified`.

## Адаптеры

| Адаптер   | Что проверяет                                                         | Когда `unverified`                       |
| --------- | --------------------------------------------------------------------- | ---------------------------------------- |
| `project` | `scripts/quality-check.mjs` шаги (lint, format, types, bundle, ...)   | шаг не существует или не запустился      |
| `browser` | Проверка сайта в браузере (ocw-browser-check, shots.mjs, classes.mjs) | браузер не доступен в сессии             |
| `stand`   | Whole-pack стенд (stand_submit / stand_wait, scenario.json)           | стенд не доступен через мост отправителя |

Адаптер подключается только для требуемых кейсов (поле `verification.adapters`). Если среда недоступна — `unverified` с причиной, а не `passed`.

## Запуск

```
node scripts/run.mjs acceptance/runner.mjs scripts/acceptance/cases/<id>.json [--by <ник>]
```

Вывод — JSON по схеме `scripts/acceptance/result.schema.json`,годный для benchmark processor #762.

## Повтор и отсутствие evidence

Один и тот же кейс при повторном запуске даёт одинаковый вердикт (детерминированно).
Если evidence отсутствует (нет логов, скриншотов, scenario.json, dev_file id), критерий остаётся `unverified`.

## Документация без привязки к арене

Этот формат не требует и не создаёт общую тестовую платформу или арену. Он используется как вход для benchmark processor #762 и для обычных dev-задач; арена (#687/#688) — отдельная очередь, не prerequisite этого этапа.

## Тестовые кейсы

- `case-001-format` — project check формата: `passed`.
- `case-002-broken` — несуществующий шаг project check: `failed` (намеренно сломанный).
- `case-003-fixed` — тот же шаг формата: `passed` (исправленный).
- `case-004-browser-unverified` — browser без браузера: `unverified`.
- `case-005-stand-unverified` — stand без стенда: `unverified`.
