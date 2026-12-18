import assert from 'node:assert/strict';
import test from 'node:test';
import { freellmapiAdminConfig } from '../src/pages/dev/model/freellmapi.ts';

test('older private config keeps the admin link without exposing recovery help', () => {
  assert.deepEqual(freellmapiAdminConfig({ url: 'https://admin.example.test' }), {
    url: 'https://admin.example.test/',
    recoveryCommand: null,
  });
});

test('accepts one bounded line of protected recovery text, without a public fallback', () => {
  const url = 'https://admin.example.test/';
  assert.deepEqual(freellmapiAdminConfig({ url, recoveryCommand: '  echo fixture-only  ' }), {
    url,
    recoveryCommand: 'echo fixture-only',
  });
  for (const recoveryCommand of ['line one\nline two', 'a'.repeat(513), true]) {
    assert.equal(freellmapiAdminConfig({ url, recoveryCommand })?.recoveryCommand, null);
  }
  assert.equal(freellmapiAdminConfig({ recoveryCommand: 'echo fixture-only' }), null);
  assert.equal(freellmapiAdminConfig({ url: 'http://admin.example.test/', recoveryCommand: 'fixture' }), null);
});
