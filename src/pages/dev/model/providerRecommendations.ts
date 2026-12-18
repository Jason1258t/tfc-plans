const DAY = 24 * 60 * 60 * 1000;
const INVENTORY_MAX_AGE = 7 * DAY;
const REVIEW_MAX_AGE = 45 * DAY;

export interface ProviderRecommendation {
  providerId: string;
  title: string;
  summary: string;
  signupUrl: string;
  termsUrl: string;
  reviewedAt: number;
}

export type ProviderRecommendations = { status: 'unavailable' } | { status: 'ready'; offers: ProviderRecommendation[] };

const objectFields = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

function providerId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const slug = value.trim().toLowerCase().replace(/[_ ]+/g, '-');
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) return null;
  return ['google-ai-studio', 'google-ai', 'gemini', 'google-gemini'].includes(slug) ? 'google' : slug;
}

function isFresh(value: unknown, now: number, maxAge: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= now && now - value <= maxAge;
}

function boundedText(value: unknown, limit: number): string | null {
  const clean = typeof value === 'string' ? value.trim() : '';
  return clean && clean.length <= limit ? clean : null;
}

function reviewedUrl(value: unknown): string | null {
  const input = boundedText(value, 500);
  if (!input) return null;
  try {
    const url = new URL(input);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** Only an explicit, fresh, complete list of configured provider IDs permits offers. */
export function providerRecommendations(value: unknown, now: number): ProviderRecommendations {
  const fields = objectFields(value);
  const inventory = objectFields(fields?.providerInventory);
  const ids = inventory?.providerIds;
  if (
    inventory?.complete !== true ||
    !Array.isArray(ids) ||
    ids.length > 200 ||
    !isFresh(inventory.checkedAt, now, INVENTORY_MAX_AGE)
  ) {
    return { status: 'unavailable' };
  }
  const connected = new Set<string>();
  for (const id of ids) {
    const normalized = providerId(id);
    if (!normalized) return { status: 'unavailable' };
    connected.add(normalized);
  }

  const records = fields?.providerRecommendations;
  if (!Array.isArray(records) || records.length > 100) return { status: 'unavailable' };
  const deduped = new Map<string, ProviderRecommendation>();
  for (const row of records) {
    const candidate = objectFields(row);
    const id = providerId(candidate?.providerId);
    if (!id || connected.has(id)) continue;
    const reviewedAt = candidate?.reviewedAt;
    if (!isFresh(reviewedAt, now, REVIEW_MAX_AGE)) continue;
    const title = boundedText(candidate?.title, 80);
    const summary = boundedText(candidate?.summary, 400);
    const signupUrl = reviewedUrl(candidate?.signupUrl);
    const termsUrl = reviewedUrl(candidate?.termsUrl);
    if (!title || !summary || !signupUrl || !termsUrl) continue;
    if ((deduped.get(id)?.reviewedAt ?? 0) >= reviewedAt) continue;
    deduped.set(id, { providerId: id, title, summary, signupUrl, termsUrl, reviewedAt });
  }
  return { status: 'ready', offers: [...deduped.values()].sort((a, b) => b.reviewedAt - a.reviewedAt).slice(0, 6) };
}
