import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(new URL('./firebase-admin-toolchain/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const projectId = 'demo-tfc-screenshots';
const original = new URL(import.meta.url).searchParams.get('original');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:19099');
assert.equal(process.env.FIREBASE_PROJECT_ID, projectId);
const production = await import(original);
const auth = getAuth(initializeApp({ projectId }));

export const verifyAppCheck = production.verifyAppCheck;
export const verifyIdTokenClaims = (token, project) => {
  assert.equal(project, projectId);
  // Revocation-aware verification consults the real emulator account, not just decoded fixture claims.
  return auth.verifyIdToken(token, true);
};
