import { isDeepStrictEqual } from 'node:util';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { providerRecommendations } from '../../src/pages/dev/model/providerRecommendations.ts';

const INVENTORY = 'providerInventory';
const OFFERS = 'providerRecommendations';
const FIELDS = new Set([INVENTORY, OFFERS]);
const RECORD_PATH = 'gatewayAdmin/freellmapi';
const EXPECTED_PROJECT = 'tfc-plans-fd2c';

export function projectInventory(databasePath, now = Date.now()) {
  // Fixed SQL, readonly process: do not select labels, accounts, credentials or encryption fields.
  const text = execFileSync(
    'sqlite3',
    ['-readonly', '-json', '--', databasePath, 'SELECT DISTINCT platform FROM api_keys ORDER BY platform'],
    { encoding: 'utf8', maxBuffer: 64 * 1024, timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const rows = text.trim() ? JSON.parse(text) : [];
  if (!Array.isArray(rows) || rows.some((row) => typeof row?.platform !== 'string')) {
    throw new Error('Configured-provider projection is incomplete');
  }
  return sanitizeFeed(INVENTORY, { complete: true, checkedAt: now, providerIds: rows.map((row) => row.platform) }, now);
}

export function sanitizeFeed(field, input, now = Date.now()) {
  if (!FIELDS.has(field)) throw new Error('Unsupported settings field');
  if (field === INVENTORY) {
    const inventory = { complete: input?.complete, checkedAt: input?.checkedAt, providerIds: input?.providerIds };
    if (
      providerRecommendations({ providerInventory: inventory, providerRecommendations: [] }, now).status !== 'ready'
    ) {
      throw new Error('Missing, invalid or stale complete inventory');
    }
    return { ...inventory, providerIds: [...new Set(inventory.providerIds)].sort() };
  }
  if (!Array.isArray(input) || input.length > 50) throw new Error('Expected at most 50 reviewed offers');
  const ids = new Set();
  return input.map((row) => {
    const result = providerRecommendations(
      { providerInventory: { complete: true, checkedAt: now, providerIds: [] }, providerRecommendations: [row] },
      now,
    );
    const value = result.status === 'ready' ? result.offers[0] : undefined;
    if (!value || ids.has(value.providerId)) throw new Error('Invalid, stale or duplicate reviewed offer');
    ids.add(value.providerId);
    return value;
  });
}

/** One private field and only while the existing document is unchanged; no overwrite of admin URL/help. */
export async function publishField(
  field,
  value,
  { docs, getToken, encodeValue, decodeValue, request = fetch, now = Date.now() },
) {
  const clean = sanitizeFeed(field, value, now);
  const base = new URL(docs + '/' + RECORD_PATH);
  if (
    base.origin !== 'https://firestore.googleapis.com' ||
    !base.pathname.startsWith('/v1/projects/' + EXPECTED_PROJECT + '/')
  ) {
    throw new Error('Unexpected Firestore target');
  }
  const headers = { Authorization: 'Bearer ' + (await getToken()), 'Content-Type': 'application/json' };
  const existing = await request(base, { headers });
  if (!existing.ok) throw new Error('Private settings are unavailable (' + existing.status + ')');
  const before = await existing.json();
  if (typeof before?.updateTime !== 'string' || typeof before?.fields?.url?.stringValue !== 'string') {
    throw new Error('Expected an existing gateway admin document; no write');
  }
  const patch = new URL(base);
  patch.searchParams.set('updateMask.fieldPaths', field);
  patch.searchParams.set('currentDocument.updateTime', before.updateTime);
  const encoded = encodeValue(clean);
  const updated = await request(patch, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ fields: { [field]: encoded } }),
  });
  if (!updated.ok) throw new Error('Private field write was rejected (' + updated.status + ')');
  const after = await updated.json();
  const otherFields = (fields) => Object.fromEntries(Object.entries(fields ?? {}).filter(([key]) => key !== field));
  if (
    !after.fields?.[field] ||
    !isDeepStrictEqual(decodeValue(after.fields[field]), clean) ||
    !isDeepStrictEqual(otherFields(after.fields), otherFields(before.fields))
  ) {
    throw new Error('Private field write result could not be verified');
  }
}

async function main(args) {
  const [action, field, file, apply, ...rest] = args;
  if (action === 'project' && field && !file) {
    process.stdout.write(JSON.stringify(projectInventory(field)) + '\n');
    return;
  }
  if (action !== 'publish' || !FIELDS.has(field) || !file || rest.length || (apply && apply !== '--apply')) {
    throw new Error(
      'Use: project <local-sqlite-path> | publish <providerInventory|providerRecommendations> <json-path> [--apply]',
    );
  }
  const raw = readFileSync(file, 'utf8');
  if (Buffer.byteLength(raw) > 65536) throw new Error('Input is too large');
  const value = sanitizeFeed(field, JSON.parse(raw));
  // Local preview stays the default: no Firebase token or network call without --apply.
  if (!apply) {
    process.stdout.write(JSON.stringify(value) + '\n');
    return;
  }
  const firestore = await import('../../scripts/firestore-rest.mjs');
  await publishField(field, value, {
    docs: firestore.DOCS,
    getToken: firestore.token,
    encodeValue: firestore.toValue,
    decodeValue: firestore.fromValue,
  });
  console.log('Private provider feed field updated.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await main(process.argv.slice(2)).catch(() => {
    console.error('Provider feed rejected or unavailable; verify the action, local source and authorized destination.');
    process.exitCode = 1;
  });
}
