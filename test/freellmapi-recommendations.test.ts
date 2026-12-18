import assert from 'node:assert/strict';
import test from 'node:test';
import { providerRecommendations } from '../src/pages/dev/model/providerRecommendations.ts';

const now = 1_800_000_000_000;
const day = 86_400_000;
const offer = (providerId: string, extra = {}) => ({
  providerId,
  title: providerId,
  summary: 'Synthetic, reviewed',
  signupUrl: 'https://provider.example.test/signup',
  termsUrl: 'https://provider.example.test/terms',
  reviewedAt: now - day,
  ...extra,
});
const inventory = (providerIds: string[], checkedAt = now - day) => ({ checkedAt, providerIds, complete: true });

test('fails closed on absent, old, partial or malformed inventory', () => {
  for (const providerInventory of [
    undefined,
    inventory([], now - 8 * day),
    inventory(['']),
    { checkedAt: now, providerIds: [] },
    { checkedAt: now, providerIds: [], complete: false },
  ]) {
    assert.deepEqual(providerRecommendations({ providerInventory, providerRecommendations: [offer('groq')] }, now), {
      status: 'unavailable',
    });
  }
});

test('excludes configured providers regardless of duplicate rows or aliases, even with no healthy models', () => {
  assert.deepEqual(
    providerRecommendations(
      {
        providerInventory: inventory([' Groq ', 'Groq', 'gemini', 'openrouter']),
        providerRecommendations: [offer('groq'), offer('Google AI Studio'), offer('openrouter')],
      },
      now,
    ),
    { status: 'ready', offers: [] },
  );
});

test('deduplicates offers; rejects expired, future, malformed URLs and non-reviewed entries', () => {
  const valid = offer('example-llm', { reviewedAt: now - 500 });
  assert.deepEqual(
    providerRecommendations(
      {
        providerInventory: inventory([]),
        providerRecommendations: [
          offer('Example-Llm'),
          valid,
          offer('future', { reviewedAt: now + 1 }),
          offer('too-old', { reviewedAt: now - 46 * day }),
          offer('bad-url', { signupUrl: 'javascript:alert(1)' }),
          offer('credentials', { termsUrl: 'https://user:pass@provider.example.test/' }),
        ],
      },
      now,
    ),
    { status: 'ready', offers: [valid] },
  );
});
