import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import filesConfig, { type FilesConfig } from '../src/files.config.ts';

describe('files.config (конфиг вложений задач, firestore-files)', () => {
  it('коллекция вложений — files', () => {
    assert.strictEqual((filesConfig as FilesConfig).collection, 'files');
  });
  it('максимальный размер файла — 25 МБ', () => {
    assert.strictEqual((filesConfig as FilesConfig).maxFileSize, 25 * 1024 * 1024);
  });
  it('размер чанка — 700 КБ', () => {
    assert.strictEqual((filesConfig as FilesConfig).chunkSize, 700 * 1024);
  });
  it('чтение разрешено только авторизованному', () => {
    assert.strictEqual((filesConfig as FilesConfig).rules.read, 'signedIn()');
  });
  it('запись и удаление — только игроком', () => {
    assert.strictEqual((filesConfig as FilesConfig).rules.write, 'player()');
    assert.strictEqual((filesConfig as FilesConfig).rules.delete, 'player()');
  });
  it('валидация требует автора и опциональную строковую taskId', () => {
    const validate = (filesConfig as FilesConfig).rules.validate;
    assert.ok(typeof validate === 'string' && validate.includes('nick($new.author)'));
    assert.ok(validate.includes('$new.taskId is string'));
  });
});
