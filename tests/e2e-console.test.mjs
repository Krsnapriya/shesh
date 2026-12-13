// End to end over real HTTP: the officer console's buttons for all five fictional profiles, and role-based access
// (PINs and passkeys: admin, help desk, officer; revoked and tampered sessions). Starts server.mjs on a free port.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, generateKeyPairSync, sign, randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { PERSONAS } from '../public/personas.js';

const PINS = { officer: 'e2e-officer-pin-1', helpdesk: 'e2e-helpdesk-pin-1', phone: 'e2e-phone-pin-1' };
const port = await new Promise(ok => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });
const BASE = `http://localhost:${port}`;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore',
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', OFFICER_PIN: PINS.officer, HELPDESK_PIN: PINS.helpdesk, PHONE_CALLS_PIN: PINS.phone,
    SESSION_KEY: 'e2e-session-key', PHONE_SALT: 'e2e-salt', SARVAM_TOOL_TOKEN: 'e2e-tool-token-123456', RATE_BURST: '100000', RATE_REFILL: '100000', UPSTASH_REDIS_REST_URL: '', KV_REST_API_URL: '' } });
test.after(() => srv.kill());
for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/api/cases/info'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }

const post = async (path, body, cookie) => { const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body || {}) });
  return { status: r.status, body: await r.json().catch(() => ({})), cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
const get = async (path, cookie) => { const r = await fetch(BASE + path, { headers: cookie ? { cookie } : {} }); return { status: r.status, body: await r.json().catch(() => ({})) }; };

// ---------- the console's scripts, built the same way authority.js builds them ----------
const yesScript = p => [p.filing.birthYear, ...Array(9).fill(p.answers.yes)];
const CB = { received: { 'hi-IN': ['हाँ, आज आ गए', 'हाँ'], 'te-IN': ['అవును, ఈరోజు వచ్చాయి', 'అవును'] }, not_received: { 'hi-IN': ['नहीं, अभी तक नहीं आए', 'हाँ'], 'te-IN': ['ఇంకా రాలేదు', 'అవును'] } };
async function file(pid) { const r = await post('/api/cases/intake-simulated', { persona: pid, replies: yesScript(PERSONAS[pid]) }); assert.equal(r.body.submitted, true, `${pid} files`); return r.body.caseId; }
async function act(id, cred, type, data = {}) {
  const v = await post('/api/cases/get', { id, pin: cred.pin }, cred.cookie); assert.equal(v.status, 200, `${cred.label} reads ${id}`);
  return post('/api/cases/act', { id, pin: cred.pin, type, data, expectedSeq: v.body.events.length }, cred.cookie);
}
const ok = (r, what) => { assert.equal(r.status, 200, `${what}: ${JSON.stringify(r.body).slice(0, 200)}`); return r.body; };
const OFF = { label: 'officer PIN', pin: PINS.officer }, HD = { label: 'help-desk PIN', pin: PINS.helpdesk };

test('five fictional profiles, every console button, each to its own ending', async () => {
  const end = {};
  for (const pid of Object.keys(PERSONAS)) {
    const p = PERSONAS[pid], id = await file(pid), lang = p.lang === 'te-IN' ? 'te-IN' : 'hi-IN';
    // help desk: reads, verifies, asks, checks the passbook; cannot decide
    assert.equal((await act(id, HD, 'accepted')).status, 403, 'help desk cannot take a case forward');
    assert.equal((await act(id, HD, 'rejected', { reason: 'duplicate' })).status, 403, 'help desk cannot deny');
    ok(await act(id, HD, 'identity_verified', { verified: true, method: 'e2e' }), `${pid} identity`);
    assert.equal((await act(id, HD, 'member_matched', { uanLast4: '100123454321', method: 'e2e' })).status >= 400, true, 'a full UAN is refused');
    ok(await act(id, HD, 'member_matched', { uanLast4: p.member.uanMasked.slice(-4), method: 'In person: Aadhaar card and UAN card seen' }), `${pid} match`);
    ok(await act(id, HD, 'info_requested', { text: 'Passbook page for the settlement date' }), `${pid} info`);
    const v0 = await post('/api/cases/get', { id, pin: HD.pin });
    const pb = ok(await post('/api/cases/attach-passbook', { id, pin: HD.pin, sample: pid, expectedSeq: v0.body.events.length }), `${pid} passbook`);
    const verdict = pb.check.verdict;
    // stale write is refused
    assert.equal((await post('/api/cases/act', { id, pin: OFF.pin, type: 'accepted', data: {}, expectedSeq: 1 })).status, 409, 'stale expectedSeq conflicts');
    if (pid === 'venkat') {   // the PF was already credited in full: the officer denies with proof, and nothing else can happen
      assert.equal(verdict, 'MATCH_FULL');
      const d = ok(await act(id, OFF, 'rejected', { reason: 'already_paid_proof', text: 'Credited 26 Nov, NEFT CR EPFO' }), 'deny');
      assert.equal(d.headline.id, 'rejected');
      assert.equal((await act(id, OFF, 'accepted')).status >= 400, true, 'nothing after a denial');
      ok(await act(id, OFF, 'note', { text: 'Explained at the desk' }), 'a note after a denial');
      end[pid] = d.headline.id; continue;
    }
    ok(await act(id, OFF, 'accepted'), `${pid} accept`);
    ok(await act(id, OFF, 'action_recorded', { kind: 'corrective_action' }), `${pid} action`);
    const kind = { ramesh: 'payment_traced_credited', lakshmi: 'bank_details_corrected_and_paid', suresh: 'deduction_explained_with_proof', savitri: 'payment_reprocessed' }[pid];
    ok(await act(id, OFF, 'resolution_returned', { kind, text: 'e2e' }), `${pid} resolution`);
    if (pid === 'ramesh') ok(await act(id, OFF, 'callback_message', { kind: 'credited', date: '2026-12-11' }), 'credited');
    if (pid === 'lakshmi' || pid === 'savitri') ok(await act(id, OFF, 'callback_message', { kind: 'resent', days: 7 }), 'resent');
    if (pid === 'suresh') ok(await act(id, OFF, 'callback_message', { kind: 'need_detail', detail: Object.keys((await import('../public/resolution.js')).DETAILS)[0] }), 'need detail');
    assert.equal((await post('/api/cases/callback-simulated', { id, pin: HD.pin, replies: CB.received[lang] })).status, 403, 'help desk cannot run the callback');
    const v1 = await post('/api/cases/get', { id, pin: OFF.pin });
    const script = pid === 'lakshmi' ? CB.not_received[lang] : CB.received[lang];
    const cb = ok(await post('/api/cases/callback-simulated', { id, pin: OFF.pin, replies: script, expectedSeq: v1.body.events.length }), `${pid} callback`);
    end[pid] = cb.headline.id;
    if (pid === 'ramesh') assert.equal(verdict, 'MATCH_FULL');
    if (pid === 'suresh') assert.equal(verdict, 'MATCH_TDS');
    if (pid === 'lakshmi' || pid === 'savitri') assert.equal(verdict, 'NOT_FOUND');
  }
  assert.equal(end.ramesh, 'verified_closed', 'Ramesh: credit traced, citizen confirms → resolved and verified');
  assert.equal(end.lakshmi, 'awaiting_payment', 'Lakshmi: re-sent, not arrived yet → waiting, no dispute');
  assert.equal(end.venkat, 'rejected', 'Venkat: already paid → denied with proof');
  assert.ok(['verified_closed', 'citizen_confirmed', 'authority_resolved'].includes(end.suresh), `Suresh ended at ${end.suresh}`);
  assert.ok(['verified_closed', 'citizen_confirmed', 'awaiting_payment', 'authority_resolved'].includes(end.savitri), `Savitri ended at ${end.savitri}`);
  // member records list every profile with its case
  const m = ok(await post('/api/cases/members', { pin: HD.pin }), 'members');
  assert.equal(m.members.length, 5);
  for (const x of m.members) assert.ok(x.cases.length >= 1, `${x.id} has a case`);
});

// ---------- passkeys over HTTP with a software authenticator ----------
const RP = 'localhost', ORIGIN = BASE;
const authData = n => { const c = Buffer.alloc(4); c.writeUInt32BE(n); return Buffer.concat([createHash('sha256').update(RP).digest(), Buffer.from([0x05]), c]); };
const cd = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin: ORIGIN }));
function device() { const k = generateKeyPairSync('ec', { namedCurve: 'P-256' }); return { ...k, id: randomBytes(32).toString('base64url'), n: 0 }; }
async function enrol(dev, body) {
  const o = await post('/api/auth/register-options', body); if (o.status !== 200) return o;
  const ch = o.body.publicKey.challenge;
  return post('/api/auth/register', { challenge: ch, id: dev.id, clientDataJSON: cd('webauthn.create', ch).toString('base64url'), authenticatorData: authData(0).toString('base64url'),
    publicKey: dev.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'), publicKeyAlgorithm: -7 });
}
async function login(dev) {
  const ch = (await post('/api/auth/login-options')).body.publicKey.challenge; const c = cd('webauthn.get', ch), ad = authData(++dev.n);
  const sig = sign('sha256', Buffer.concat([ad, createHash('sha256').update(c).digest()]), dev.privateKey);
  return post('/api/auth/login', { challenge: ch, id: dev.id, clientDataJSON: c.toString('base64url'), authenticatorData: ad.toString('base64url'), signature: sig.toString('base64url') });
}

test('RBAC: first admin, invites, roles enforced on every route, revocation and tampering', async () => {
  const adminDev = device(), hdDev = device(), offDev = device();
  assert.equal((await enrol(device(), { name: 'Nobody', pin: 'wrong' })).status, 403, 'wrong PIN cannot enrol');
  const a = await enrol(adminDev, { name: 'Asha (admin)', pin: PINS.officer }); assert.equal(a.status, 200); assert.equal(a.body.role, 'admin');
  assert.equal((await enrol(device(), { name: 'Second', pin: PINS.officer })).status, 403, 'only one first admin; the rest need an invite');
  const admin = (await login(adminDev)).cookie;
  const inv = r => post('/api/auth/invite', r, admin);
  assert.equal((await post('/api/auth/invite', { name: 'X', role: 'officer' })).status, 403, 'no session, no invite');
  const ih = (await inv({ name: 'Hari (help desk)', role: 'helpdesk' })).body.code, io = (await inv({ name: 'Omana (officer)', role: 'officer' })).body.code;
  assert.equal((await enrol(hdDev, { invite: ih })).body.role, 'helpdesk');
  assert.equal((await enrol(device(), { invite: ih })).status, 403, 'an invite is single use');
  assert.equal((await enrol(offDev, { invite: io })).body.role, 'officer');
  const hd = (await login(hdDev)).cookie, off = (await login(offDev)).cookie;
  assert.equal((await post('/api/auth/invite', { name: 'Y', role: 'admin' }, off)).status, 403, 'an officer cannot invite');

  const id = await file('ramesh');
  const CREDS = {
    none: {}, phonePin: { pin: PINS.phone }, helpdeskPin: { pin: PINS.helpdesk }, officerPin: { pin: PINS.officer },
    helpdeskKey: { cookie: hd }, officerKey: { cookie: off }, adminKey: { cookie: admin },
    tampered: { cookie: off.slice(0, -3) + 'abc' }, forgedRole: { pin: { role: 'officer', name: 'x' } },
  };
  // what each credential may do: read cases, act as help desk (identity), act as officer (accept), read phone calls
  const EXPECT = {
    none: [403, 403, 403, 403], phonePin: [403, 403, 403, 200], helpdeskPin: [200, 200, 403, 200], officerPin: [200, 200, 200, 200],
    helpdeskKey: [200, 200, 403, 200], officerKey: [200, 200, 200, 200], adminKey: [200, 403, 403, 200], tampered: [403, 403, 403, 403], forgedRole: [403, 403, 403, 403],
  };
  for (const [name, c] of Object.entries(CREDS)) {
    const read = (await post('/api/cases/get', { id, pin: c.pin }, c.cookie)).status;
    const v = await post('/api/cases/get', { id, pin: PINS.officer });
    const hdAct = (await post('/api/cases/act', { id, pin: c.pin, type: 'info_requested', data: { text: name }, expectedSeq: v.body.events.length }, c.cookie)).status;
    const v3 = await post('/api/cases/get', { id, pin: PINS.officer });
    const offAct = (await post('/api/cases/act', { id, pin: c.pin, type: 'evidence', data: { kind: 'note', value: name }, expectedSeq: v3.body.events.length }, c.cookie)).status;
    const calls = (await post('/api/cases/phone-calls', { pin: c.pin }, c.cookie)).status;
    const got = [read, hdAct, offAct === 200 ? 200 : 403, calls];
    assert.deepEqual(got, EXPECT[name], `${name}: read / help-desk act / officer act / phone calls`);
  }
  // the ledger names who did what, with the role
  const ev = (await post('/api/cases/get', { id, pin: PINS.officer })).body.events;
  assert.ok(ev.some(e => /Hari \(help desk\) \(help desk, passkey/.test(e.data?.officer || '')), 'help-desk passkey named in the ledger');
  // admin sees people and revokes; the revoked officer is out at once
  const list = await get('/api/auth/officers', admin); assert.equal(list.body.officers.length, 3);
  assert.equal((await get('/api/auth/officers', off)).status, 403, 'only the admin sees people');
  const offId = list.body.officers.find(o => o.role === 'officer').id;
  assert.equal((await post('/api/auth/revoke', { id: offId }, admin)).status, 200);
  assert.equal((await post('/api/cases/get', { id }, off)).status, 403, 'a revoked session stops working');
  assert.equal((await login(offDev)).status, 403, 'a revoked passkey cannot sign in');
  const adminId = list.body.officers.find(o => o.role === 'admin').id;
  assert.equal((await post('/api/auth/revoke', { id: adminId }, admin)).status, 400, 'the admin cannot lock themself out');
});

test('uploading a fictional sample file is recognised without a document reader; any other image is not', async () => {
  const { knownSample } = await import('../channels/known-samples.mjs');
  const { readFileSync } = await import('node:fs');
  const du = f => 'data:image/png;base64,' + readFileSync(new URL(`../public/${f}`, import.meta.url)).toString('base64');
  for (const p of Object.values(PERSONAS)) {
    assert.equal(knownSample(du(`sample-claim-${p.id}.png`), 'claim').amount, p.record.amount);
    assert.ok(knownSample(du(`sample-passbook-${p.id}.png`), 'passbook').transactions.length >= 5);
    assert.equal(knownSample(du(`sample-passbook-${p.id}.png`), 'claim'), null, 'a passbook is not a claim screenshot');
  }
  assert.equal(knownSample(du('sample-epfo.png'), 'claim'), null);
});

test('guided demo B: authority says paid, citizen says no, no independent credit → ResolutionLock refuses closure', async () => {
  const D = { label: 'demo PIN', pin: '12345' };
  const id = await file('savitri');
  ok(await act(id, D, 'identity_verified', { verified: true, method: 'demo' }), 'identity');
  const v0 = await post('/api/cases/get', { id, pin: D.pin });
  assert.equal(ok(await post('/api/cases/attach-passbook', { id, pin: D.pin, sample: 'savitri', expectedSeq: v0.body.events.length }), 'passbook').check.verdict, 'NOT_FOUND');
  ok(await act(id, D, 'accepted'), 'accept');
  ok(await act(id, D, 'resolution_returned', { kind: 'payment_traced_credited', text: 'Authority: paid' }), 'resolution');
  ok(await act(id, D, 'callback_message', { kind: 'credited', date: '2026-12-11' }), 'message');
  const v1 = await post('/api/cases/get', { id, pin: D.pin });
  const cb = ok(await post('/api/cases/callback-simulated', { id, pin: D.pin, replies: CB.not_received['hi-IN'], expectedSeq: v1.body.events.length }), 'callback');
  assert.equal(cb.headline.id, 'disputed');
  const v = (await post('/api/cases/get', { id, pin: D.pin })).body;
  assert.notEqual(v.predicates.R, true); assert.equal(v.predicates.U, false); assert.equal(v.predicates.G, false);
});

test('demo PIN 12345: fictional cases only; no real filings, no phone calls, no enrolment', async () => {
  const fict = await file('ramesh');
  const web = (await post('/api/cases/from-web', { summary: 'PF settled, money not in bank', lang: 'hi-IN', draft: 'Request: my PF was settled but the money is not in my bank.', consent: true })).body.caseId;
  assert.ok(web, 'a website filing exists');
  assert.equal((await post('/api/cases/get', { id: fict, pin: '12345' })).status, 200);
  assert.equal((await post('/api/cases/get', { id: web, pin: '12345' })).status, 404, 'a real filing is invisible');
  assert.equal((await post('/api/cases/act', { id: web, pin: '12345', type: 'note', data: { text: 'x' }, expectedSeq: 1 })).status, 404);
  assert.ok(!(await post('/api/cases/list', { pin: '12345' })).body.cases.some(c => c.id === web), 'not listed');
  assert.equal((await post('/api/cases/get', { id: web, pin: PINS.officer })).status, 200, 'the real officer still sees it');
  assert.equal((await post('/api/cases/phone-calls', { pin: '12345' })).status, 403);
  assert.equal((await post('/api/auth/register-options', { name: 'x', pin: '12345' })).status, 403);
});

test('guided demo A: no credit, payment re-made, new passbook shows it, citizen confirms → all six predicates true, closed', async () => {
  const D = { label: 'demo PIN', pin: '12345' };
  const id = await file('savitri');
  ok(await act(id, D, 'identity_verified', { verified: true, method: 'demo' }), 'identity');
  ok(await act(id, D, 'member_matched', { uanLast4: PERSONAS.savitri.member.uanMasked.slice(-4), method: 'demo' }), 'match');
  let v = await post('/api/cases/get', { id, pin: D.pin });
  assert.equal(ok(await post('/api/cases/attach-passbook', { id, pin: D.pin, sample: 'savitri', expectedSeq: v.body.events.length }), 'pb').check.verdict, 'NOT_FOUND');
  ok(await act(id, D, 'accepted'), 'accept');
  ok(await act(id, D, 'action_recorded', { kind: 'corrective_action' }), 'action');
  ok(await act(id, D, 'resolution_returned', { kind: 'payment_reprocessed', text: 'Re-paid' }), 'resolution');
  v = await post('/api/cases/get', { id, pin: D.pin });
  assert.equal(ok(await post('/api/cases/attach-passbook', { id, pin: D.pin, sample: 'savitri', repaid: true, expectedSeq: v.body.events.length }), 'pb2').check.verdict, 'MATCH_FULL');
  ok(await act(id, D, 'callback_message', { kind: 'credited', date: '2026-12-12' }), 'message');
  v = await post('/api/cases/get', { id, pin: D.pin });
  const cb = ok(await post('/api/cases/callback-simulated', { id, pin: D.pin, replies: CB.received['hi-IN'], expectedSeq: v.body.events.length }), 'callback');
  const f = (await post('/api/cases/get', { id, pin: D.pin })).body;
  assert.deepEqual(f.predicates, { I: true, M: true, A: true, G: true, V: true, U: true, R: true });
  assert.equal(cb.headline.id, 'verified_closed');
});
