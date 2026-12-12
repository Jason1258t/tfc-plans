import { defineConfig } from 'firestore-files/rules';

/**
 * Вложения задач (пакет firestore-files). Этот же конфиг читает генератор правил:
 * после правки — `npm run rules:files` (проверка — `npm run rules:check`), затем `npm run deploy:rules`.
 * Функции signedIn(), player() и nick() объявлены в firestore.rules выше блока пакета.
 */
export default defineConfig({
  collection: 'files',
  maxFileSize: 25 * 1024 * 1024,
  chunkSize: 700 * 1024,
  rules: {
    read: 'signedIn()',
    write: 'player()',
    delete: 'player()',
    validate: 'nick($new.author) && ($new.taskId == null || $new.taskId is string)',
  },
});
