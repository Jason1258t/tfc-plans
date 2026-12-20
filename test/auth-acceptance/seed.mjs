import assert from 'node:assert/strict';
const project = 'demo-tfc-screenshots';
assert.equal(process.env.GCLOUD_PROJECT, project);
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:19099');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:18080');
async function authRequest(action, data) {
  const response = await fetch(`http://127.0.0.1:19099/identitytoolkit.googleapis.com/v1/${action}`, {
    method: 'POST',
    headers: { authorization: 'Bearer owner', 'content-type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
}
for (const role of ['guest', 'player', 'admin']) {
  const { localId } = await authRequest('accounts:signUp?key=demo-key', {
    email: `${role}@acceptance.invalid`,
    password: 'synthetic-acceptance-only',
    returnSecureToken: true,
  });
  await authRequest(`projects/${project}/accounts:update`, {
    localId,
    customAttributes: JSON.stringify(role === 'guest' ? {} : { player: true, role, keyName: 'synthetic-acceptance' }),
  });
}
