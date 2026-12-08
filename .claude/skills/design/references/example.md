# Пример: как вести задачу по дизайну

Дополнение к навыку `design`. Пример показывает порядок шагов на правдоподобной задаче. Код — иллюстрация, а не
факт о репозитории: свои файлы и имена подставлять свои.

## Задача

> «В строке задачи заголовок и метаданные на телефоне занимают три экрана. Сделать компактнее, но чтобы чек-лист и
> действия остались видны».

## 1. План (до правки)

```
Компонент: src/pages/tasks/ui/TaskRow/   ·  Где: pages/tasks/ui (одна страница — shared/ui не нужен)
Цель: на телефоне строка задачи занимает не больше двух строк, но чекбокс, заголовок и действия остаются видны
Правило макета: чекбокс | заголовок + мета (в одну строку, обрезка) | действия справа; на десктопе без изменений
Состояния: default, hover, selected, done, длинный заголовок, много метаданных, 390 px, тёмная тема
Токены: --surface-2, --border, --text-2, --text-3, --radius-sm
Проверка: сценарий tasks в scripts/ui/scenarios.json → capture before → правка → capture after → diff
```

Решения по ходу:

- Компонент остаётся в `src/pages/tasks/ui/TaskRow/` — он нужен одной странице (`src/AGENTS.md`).
- Новые цвета не нужны: хватает токенов `--text-2`/`--text-3` (`src/app/theme/tokens.css`).
- Готовые `Button`, `Tag`, `ImpPill` из `@/shared/ui` переиспользуются, свои кнопки не пишутся.

## 2. Правки

Разметка (TSX) — меняется только структура и семантика:

```tsx
<div className={cx(styles.taskRow, done && styles.done)}>
  <button className={styles.taskCheck} aria-pressed={done} onClick={toggleDone}>
    <Check aria-hidden />
  </button>
  <div className={styles.taskMain}>
    <div className={styles.taskTitle}>{task.title}</div>
    <div className={styles.taskMeta}>
      {resources.length} пунктов · {imp.label}
    </div>
  </div>
  <div className={styles.taskActions}>{actions}</div>
</div>
```

Стили (CSS Modules) — правила из токенов, состояния через классы модуля, мобильный перенос через `@media`:

```css
.taskMeta {
  color: var(--text-2);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.taskActions {
  display: flex;
  gap: 4px;
  flex: none;
}

@media (max-width: 600px) {
  .taskMeta {
    display: none;
  }
}
```

Что важно:

- Классы kebab-case в CSS → camelCase в коде: `.task-meta` → `styles.taskMeta`
  (`vite.config.ts`, `localsConvention = 'camelCaseOnly'`).
- `aria-pressed` вместо класса-шаблона: `.taskCheck[aria-pressed='true']`.
- Отступы — `gap`, не `margin`; цвет — `var(--text-2)`, не литерал.
- Мобильное правило — в `@media (max-width: 600px)`: метаданные скрыты, но заголовок и действия видны.

## 3. Проверка

```bash
npm run ui:shots -- capture before --only tasks          # ДО первой правки
# … правки …
npm run ui:classes -- --component src/pages/tasks/ui/TaskRow/TaskRow.tsx
npm run ui:classes -- --check
npx tsc -b
npm run lint
npx prettier --write src/pages/tasks/ui/TaskRow/TaskRow.tsx src/pages/tasks/ui/TaskRow/TaskRow.module.css
npm run ui:shots -- capture after --only tasks
npm run ui:shots -- diff before after                     # ожидаем ✗ — макет менялся осознанно
```

Дальше:

- Открыть diff-PNG: изменения только в строках задач, не в шапке и не в других блоках страницы.
- Проверить 600 px и 390 px, тёмную тему (сценарий `tasks.dark`, если есть — иначе добавить в
  `scripts/ui/scenarios.json` с a11y-селекторами).
- Пройти тур страницы: цель шага — тег или ARIA, не класс, поэтому перенос разметки его не сломал.
- Проверить, что метаданные на телефоне действительно скрыты, а не обрезаны в нечитаемую полосу.

## Частые ошибки

- Свой `button`/`input` вместо `Button`/`Input` из `shared/ui`.
- `styles['task-row']` вместо `styles.taskRow` — класс молча `undefined`.
- `` `k-${kind}` `` вместо `data-kind` — шаблонный класс в модулях не выживает.
- Литерал цвета (`#fff`, `rgb(…)`) вместо `var(--…)`; тёмная тема «поехала».
- `!important`, чтобы скрыть регрессию вместо её исправления.
- Отступы внутри `shared/ui` вместо отступов у родителя.
- Цель тура или сценария — класс: после переезда он становится хешем, и шаг молча промахивается.
- Проверен только десктоп: 600 px и 560 px ломаются чаще всего.
- `before`-снимок сделан после первой правки — сравнивать не с чем.
- Таблица растянута на всю ширину вместо `TableWrap`.

## 4. Приёмка

Чек-лист — в `SKILL.md`, раздел 7. Здесь — что считать готовым:

- [ ] На 390 px строка занимает не больше двух строк, чекбокс, заголовок и действия видны.
- [ ] На 1440 px вид не изменился без причины: если менялся — это в задаче сказано.
- [ ] Тёмная тема не поехала: новых цветов не появилось.
- [ ] `tsc`, `lint`, `prettier`, `ui:classes --check` — чисто.
- [ ] `before`/`after`/`diff` сделаны и разобраны.
- [ ] Отчёт ведущему — по-русски: что изменилось для игрока, что проверено, что не проверено.
