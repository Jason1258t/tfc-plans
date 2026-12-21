// Test entry only. Neither Pack nor the deployable site imports this module.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertLoopbackOnly } from './loopback-only.mjs';

await assertLoopbackOnly();
assert.equal(process.env.HOST, '127.0.0.1');
assert.equal(process.env.PORT, '19999');
assert.equal(process.env.FIREBASE_PROJECT_ID, 'demo-tfc-screenshots');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:19099');
assert.equal(process.env.APP_CHECK_PROJECT_NUMBER, undefined);
const root = await realpath(process.env.TFC_TEST_PACK_SOURCE);
const exactEntry = resolve(root, 'pack-server/server.mjs');
assert.equal(await realpath(process.argv[1]), exactEntry);
const entryURL = pathToFileURL(exactEntry).href;
const originalURL = pathToFileURL(resolve(root, 'pack-server/lib/firebase-auth.mjs')).href;
const adapter = new URL('./pack-emulator-auth.mjs', import.meta.url);
adapter.searchParams.set('original', originalURL);
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL === entryURL && specifier === './lib/firebase-auth.mjs') {
      return next(adapter.href, context);
    }
    return next(specifier, context);
  },
});
