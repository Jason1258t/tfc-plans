import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDocFromServer, getFirestore, setDoc } from 'firebase/firestore';

const projectId = 'demo-tfc-screenshots';
const authHost = '127.0.0.1:19099';
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, authHost);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:18080');
assert.equal(process.env.GCLOUD_PROJECT, projectId);
const key = 'gatewayAdmin/freellmapi';
const synthetic = { url: 'https://127.0.0.1:19999/synthetic-admin' };
const testEnv = await initializeTestEnvironment({
  projectId,
  firestore: {
    host: '127.0.0.1',
    port: 18080,
    rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8'),
  },
});
const app = initializeApp({ projectId, apiKey: 'demo-tfc-screenshots-dummy-key' });
const auth = getAuth(app);
connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true });
const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', 18080);
const protectedRead = () => getDocFromServer(doc(db, key));

try {
  await testEnv.withSecurityRulesDisabled(async (admin) => setDoc(doc(admin.firestore(), key), synthetic));
  await assertFails(protectedRead());
  const { user } = await signInAnonymously(auth);
  await assertFails(protectedRead());
  for (const role of ['player', 'admin']) {
    const storedClaims = { player: true, role, keyName: 'synthetic-acceptance' };
    const response = await fetch(
      `http://${authHost}/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:update`,
      {
        method: 'POST',
        headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
        body: JSON.stringify({ localId: user.uid, customAttributes: JSON.stringify(storedClaims) }),
        signal: AbortSignal.timeout(5000),
      },
    );
    assert.equal(response.status, 200);
    const { claims } = await user.getIdTokenResult(true);
    for (const [field, value] of Object.entries(storedClaims)) assert.equal(claims[field], value);
    if (role === 'player') await assertFails(protectedRead());
    else assert.deepEqual((await protectedRead()).data(), synthetic);
  }
  console.log('Локальные Auth/Firestore: без сессии и гостю отказано, синтетическому администратору разрешено');
} finally {
  await deleteApp(app);
  await testEnv.cleanup();
}
