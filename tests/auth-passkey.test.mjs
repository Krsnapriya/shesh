// Passkey sign-in: a software authenticator (P-256) enrols, signs in; replay, wrong site and cloned keys are refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
const A = await import('../channels/auth.mjs');
const req = { headers: { host: 'localhost:3000' } };
const b64u = b => Buffer.from(b).toString('base64url');
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const authData = (count, rpId = 'localhost') => { const c = Buffer.alloc(4); c.writeUInt32BE(count); return Buffer.concat([createHash('sha256').update(rpId).digest(), Buffer.from([0x05]), c]); };
const cd = (type, challenge, origin = 'http://localhost:3000') => Buffer.from(JSON.stringify({ type, challenge, origin }));
const credId = b64u(Buffer.alloc(32, 7));

async function enrol() {
  const o = (await A.registerOptions(req, { name: 'Officer Rao', pinOk: true })).body.publicKey;
  return A.registerFinish(req, { challenge: o.challenge, id: credId, clientDataJSON: b64u(cd('webauthn.create', o.challenge)), authenticatorData: b64u(authData(0)),
    publicKey: b64u(publicKey.export({ format: 'der', type: 'spki' })), publicKeyAlgorithm: -7 });
}
async function login(count, { origin, rpId, reuse } = {}) {
  const ch = reuse || (await A.loginOptions(req)).body.publicKey.challenge;
  const c = cd('webauthn.get', ch, origin), ad = authData(count, rpId);
  const sig = sign('sha256', Buffer.concat([ad, createHash('sha256').update(c).digest()]), privateKey);
  return { ch, r: await A.loginFinish(req, { challenge: ch, id: credId, clientDataJSON: b64u(c), authenticatorData: b64u(ad), signature: b64u(sig) }) };
}

test('wrong enrolment code is refused', async () => {
  assert.equal((await A.registerOptions(req, { name: 'X Y', pinOk: false })).status, 403);
});
test('enrol, sign in, session cookie names the officer', async () => {
  const e = await enrol(); assert.equal(e.status, 200);
  const { r } = await login(1); assert.equal(r.status, 200);
  const cookie = r.cookie.split(';')[0];
  assert.match(r.cookie, /HttpOnly/); assert.match(r.cookie, /SameSite=Strict/);
  assert.equal(A.officerOf({ headers: { cookie } }).name, 'Officer Rao'); assert.equal(A.officerOf({ headers: { cookie } }).role, 'admin');   // first passkey = admin
  assert.equal(A.officerOf({ headers: { cookie: cookie.slice(0, -2) + 'xx' } }), null);   // tampered
});
test('replayed challenge, other site, other rpId and a counter going backwards are refused', async () => {
  const { ch } = await login(5);
  await assert.rejects(() => login(6, { reuse: ch }));                                     // challenge is single-use
  await assert.rejects(() => login(7, { origin: 'https://shesh-alpha.vercel.app.evil.in' }));
  await assert.rejects(() => login(8, { rpId: 'evil.in' }));
  assert.equal((await login(2)).r.status, 403);                                            // cloned key
});
