import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projectInventory, publishField, sanitizeFeed } from '../gateway/freellmapi/provider-feed.mjs';

const now = 1_800_000_000_000;
const docs = 'https://firestore.googleapis.com/v1/projects/tfc-plans-fd2c/databases/(default)/documents';

test('host projection uses readonly SQLite and only returns distinct provider IDs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'provider-feed-'));
  try {
    const db = join(dir, 'fixture.db');
    execFileSync('sqlite3', [
      db,
      'CREATE TABLE api_keys (platform TEXT, encrypted_key TEXT); INSERT INTO api_keys VALUES ("google","unread-secret"), ("groq","other-secret"), ("google","third-secret");'.replaceAll(
        '"',
        "'",
      ),
    ]);
    assert.deepEqual(projectInventory(db, now), { complete: true, checkedAt: now, providerIds: ['google', 'groq'] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('publisher cleans extra fields and refuses unsupported or duplicate/invalid records', () => {
  const safe = sanitizeFeed(
    'providerInventory',
    { complete: true, checkedAt: now, providerIds: ['groq'], key: 'secret' },
    now,
  );
  assert.deepEqual(safe, { complete: true, checkedAt: now, providerIds: ['groq'] });
  const entry = {
    providerId: 'provider',
    title: 'Provider',
    summary: 'Synthetic',
    signupUrl: 'https://provider.test/',
    termsUrl: 'https://provider.test/terms',
    reviewedAt: now,
    secret: 'not part of contract',
  };
  assert.equal('secret' in sanitizeFeed('providerRecommendations', [entry], now)[0], false);
  assert.throws(() => sanitizeFeed('providerRecommendations', [entry, entry], now));
  assert.throws(() => sanitizeFeed('recoveryCommand', [], now));
});

test('publisher patches only one field with existing update time and never changes other fields', async () => {
  const calls = [];
  const input = { complete: true, checkedAt: now, providerIds: [] };
  await publishField('providerInventory', input, {
    docs,
    now,
    getToken: async () => 'synthetic',
    encodeValue: (value) => ({ synthetic: value }),
    decodeValue: (value) => value.synthetic,
    request: async (target, options) => {
      calls.push({ target, options });
      const current = { url: { stringValue: 'https://fixture.test' } };
      if (options.method === 'PATCH') {
        return new Response(JSON.stringify({ fields: { ...current, ...JSON.parse(options.body).fields } }));
      }
      return new Response(
        JSON.stringify({
          updateTime: '2026-12-18T12:00:00Z',
          fields: { url: { stringValue: 'https://fixture.test' } },
        }),
      );
    },
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].target.pathname.endsWith('/gatewayAdmin/freellmapi'), true);
  assert.equal(calls[1].options.method, 'PATCH');
  assert.equal(calls[1].target.searchParams.get('updateMask.fieldPaths'), 'providerInventory');
  assert.equal(calls[1].target.searchParams.get('currentDocument.updateTime'), '2026-12-18T12:00:00Z');
  assert.deepEqual(JSON.parse(calls[1].options.body), { fields: { providerInventory: { synthetic: input } } });
});
