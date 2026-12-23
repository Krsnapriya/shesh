// Tester/worker passkey accounts and the team transcripts archive, over HTTP with a software authenticator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { createHash, generateKeyPairSync, sign, randomBytes } from 'node:crypto';

const port = await new Promise(ok => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });
const BASE = `http://localhost:${port}`;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore',
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', OFFICER_PIN: 'acc-officer-pin-1', PHONE_CALLS_PIN: 'acc-phone-pin-1', SESSION_KEY: 'acc-key', RATE_BURST: '100000', RATE_REFILL: '100000', UPSTASH_REDIS_REST_URL: '', KV_REST_API_URL: '' } });
test.after(() => srv.kill());
for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/api/health'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
const post = async (p, b = {}, cookie) => { const r = await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(b) });
  return { status: r.status, body: await r.json().catch(() => ({})), cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
const me = async cookie => (await (await fetch(BASE + '/api/account/me', { headers: { cookie } })).json()).user;

const authData = n => { const c = Buffer.alloc(4); c.writeUInt32BE(n); return Buffer.concat([createHash('sha256').update('localhost').digest(), Buffer.from([0x05]), c]); };
const cd = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin: BASE }));
const device = () => { const k = generateKeyPairSync('ec', { namedCurve: 'P-256' }); return { ...k, id: randomBytes(32).toString('base64url'), n: 0 }; };
async function signup(dev, body) {
  const o = await post('/api/account/register-options', body); if (o.status !== 200) return o; const ch = o.body.publicKey.challenge;
  return post('/api/account/register', { challenge: ch, id: dev.id, clientDataJSON: cd('webauthn.create', ch).toString('base64url'), authenticatorData: authData(0).toString('base64url'),
    publicKey: dev.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'), publicKeyAlgorithm: -7 });
}
async function login(dev) {
  const ch = (await post('/api/account/login-options')).body.publicKey.challenge; const c = cd('webauthn.get', ch), ad = authData(++dev.n);
  const sig = sign('sha256', Buffer.concat([ad, createHash('sha256').update(c).digest()]), dev.privateKey);
  return post('/api/account/login', { challenge: ch, id: dev.id, clientDataJSON: c.toString('base64url'), authenticatorData: ad.toString('base64url'), signature: sig.toString('base64url') });
}

test('a tester signs up, sends a report, sees it; signs in again; can only ASK for deletion; the admin passkey deletes', async () => {
  const dev = device();
  assert.equal((await signup(dev, { name: 'Asha', role: 'admin' })).status, 400, 'no self-made team roles');
  const s = await signup(dev, { name: 'Asha 9876543210', role: 'tester' }); assert.equal(s.status, 200); assert.equal(s.body.name.trim(), 'Asha', 'digits stripped from names');
  const f = await post('/api/feedback', { lang: 'hi', workflow: 'talk', category: 'other', comments: 'test' }, s.cookie); assert.equal(f.status, 200);
  assert.deepEqual((await me(s.cookie)).reports.map(x => x.id), [f.body.id]);
  const l = await login(dev); assert.equal(l.status, 200); assert.equal((await me(l.cookie)).name.trim(), 'Asha');
  assert.equal((await post('/api/transcripts/list', {}, l.cookie)).status, 403, 'a public account never opens transcripts');
  assert.equal((await post('/api/account/delete', {}, l.cookie)).status, 404, 'no self-delete');
  assert.equal((await post('/api/account/request-delete', { reason: 'leaving 9876543210' }, l.cookie)).status, 200);
  assert.equal((await me(l.cookie)).deleteRequested, true);
  assert.equal((await post('/api/account/admin-list', { pin: 'acc-officer-pin-1' })).status, 403, 'the officer PIN cannot manage accounts');
  assert.equal((await post('/api/account/admin-list', {}, l.cookie)).status, 403, 'a tester cannot manage accounts');
  // the owner: first admin passkey, made with the officer PIN
  const adm = device(); const ao = await post('/api/auth/register-options', { name: 'Owner', pin: 'acc-officer-pin-1' }); const ch = ao.body.publicKey.challenge;
  const a = await post('/api/auth/register', { challenge: ch, id: adm.id, clientDataJSON: cd('webauthn.create', ch).toString('base64url'), authenticatorData: authData(0).toString('base64url'),
    publicKey: adm.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'), publicKeyAlgorithm: -7 }); assert.equal(a.body.role, 'admin');
  const list = await post('/api/account/admin-list', {}, a.cookie); const row = list.body.accounts.find(x => x.name.trim() === 'Asha');
  assert.ok(row.deleteRequested); assert.doesNotMatch(row.deleteRequested.reason, /9876543210/);
  assert.equal((await post('/api/account/admin-delete', { uid: row.uid }, a.cookie)).status, 200);
  assert.equal(await me(l.cookie), null); assert.equal((await login(dev)).status, 403, 'deleted account cannot sign in');
});

test('a worker sees the help-desk case they sent', async () => {
  const s = await signup(device(), { name: 'Ramu', role: 'worker' });
  const c = await post('/api/cases/from-web', { consent: true, draft: 'This is a test draft message long enough', summary: {} }, s.cookie); assert.equal(c.status, 200);
  assert.equal((await me(s.cookie)).cases[0].id, c.body.caseId);
});

test('transcripts: team uploads and reads; numbers scrubbed; demo PIN refused', async () => {
  assert.equal((await post('/api/transcripts/list', { pin: '12345' })).status, 403);
  const u = await post('/api/transcripts/import', { pin: 'acc-officer-pin-1', title: 'sarvam-export.txt', text: 'CALLER: paise nahi aaye, UAN 100234567890\nAGENT: samjha' }); assert.equal(u.status, 200);
  const l = await post('/api/transcripts/list', { pin: 'acc-phone-pin-1' }); assert.equal(l.status, 200);
  assert.equal(l.body.imported.length, 1); assert.doesNotMatch(l.body.imported[0].text, /100234567890/); assert.match(l.body.imported[0].text, /paise nahi aaye/);
});
