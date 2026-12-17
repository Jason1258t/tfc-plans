# File Cloud Demo

Самостоятельная демонстрация файлового облака без backend TFC — без Firebase, без Firestore, без сервера сборки. Всё работает в браузере с локальными синтетическими файлами.

## Что показано

- **Список файлов** с поиском по имени и фильтрацией по типу (Markdown, текст, изображения, ZIP)
- **Предпросмотр Markdown** — через `react-markdown` (без TFC-ссылок, без `file:` scheme, без привязки к Firebase)
- **Предпросмотр ZIP-архива** — дерево записей через `fflate`
- **Фотогалерея** — изображения из синтетических файлов
- **Загрузка, скачивание, удаление** — через `StorageAdapter` из `@tfc/core/fileCloud`
- **Явные права** — `canRead()` / `canWrite()` / `canDelete()` от адаптера

## Как запустить

В корне репозитория (node_modules уже установлены):

```bash
# Перейти в папку демо
cd packages/file-cloud-demo

# Режим разработки (Vite dev server)
npm run dev

# Сборка для production
npm run build

# Предпросмотр собранной сборки
npm run preview

# Проверка типов
npm run typecheck

# Линтинг
npm run lint

# Форматирование
npm run format
```

Демо загружает синтетические файлы (Markdown, текст, SVG-изображения, ZIP-архив) при старте — никакой сетевой backend не нужен.

## Структура

```
packages/file-cloud-demo/
├── package.json      # зависимости и скрипты (dev/build/preview/lint/typecheck/format)
├── vite.config.ts    # Vite + React плагин, alias @tfc/core → ../../packages/core/src
├── tsconfig.json     # TypeScript, erasableSyntaxOnly, paths к @tfc/core
├── index.html        # точка входа
├── README.md         # этот файл
└── src/
    ├── main.tsx      # React точка входа
    ├── App.tsx       # корень приложения: навигация, загрузка файлов, превью
    ├── storage.ts    # MemoryStorageAdapter + SyntheticFile генератор
    ├── lib/
    │   └── formatSize.ts
    └── components/
        ├── FileList.tsx      # список файлов с поиском, фильтром, загрузкой
        ├── FileCard.tsx      # строка файла: иконка, имя, тип, размер, права, действия
        ├── MarkdownPreview.tsx  # модальное окно с Markdown-предпросмотром
        ├── ZipPreview.tsx      # модальное окно с деревом записей ZIP
        ├── Gallery.tsx       # фотогалерея с просмотром на весь экран
        └── RightBadge.tsx    # значок права доступа (есть/нет)
```

## Ограничения MVP

- **Нет collaborative editing** — совместного редактирования в реальном времени
- **Нет OCR** — распознавания содержимого изображений
- **Нет синхронизации диска** — с локальным диском или облачным диском
- **Нет production-хранилища** — всё в памяти (`MemoryStorageAdapter`); данные сбрасываются при перезагрузке страницы
- **Нет Firebase** — geen auth, geen Firestore, geen serveur

## Контракты

Используются общие контракты из `@tfc/core`:

- `@tfc/core/fileCloud` — `StorageAdapter`, `PreviewRegistry`, `SaveAPI`, права доступа
- `@tfc/core/fileAccess` — `FileRecord`, `FileAccess`
