// Officer and help-desk sign-in with passkeys (WebAuthn). Zero dependencies: node:crypto verifies the signatures.
//
// What this resists, and how:
//   phishing         a passkey is bound to this site's domain (rpId); a look-alike site cannot use it
//   stolen PIN       the PIN only enrols a new passkey (and every enrolment is logged); with OFFICER_PASSKEY_ONLY=1
//                    the PIN alone opens nothing
//   replay           every sign-in signs a fresh random challenge that is used once and expires in 5 minutes
//   cloned key       the authenticator's signature counter must go up (when the authenticator keeps one)
//   stolen cookie    HttpOnly + Secure + SameSite=Strict, signed with SESSION_KEY, 8 hours, bound to one officer
//   silent edits     every officer action carries the signed-in officer's name into the append-only case ledger
// What it does not do: verify who a citizen is. That is the help desk's in-person check, and the government
// portals' own sign-in (UAN + password + OTP), which Shesh never sees, asks for or imitates.
import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto';
import * as store from './store.mjs';

const b64u = b => Buffer.from(b).toString('base64url');
const unb64u = s => Buffer.from(String(s || ''), 'base64url');
const KEY = () => createHash('sha256').update('shesh-officer-session|' + (process.env.SESSION_KEY || 'dev-only')).digest();
const SESSION_SEC = 8 * 3600, CHALLENGE_SEC = 300;
export const passkeyOnly = () => process.env.OFFICER_PASSKEY_ONLY === '1';

function rp(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(':')[0];
  const proto = host === 'localhost' || host === '127.0.0.1' ? 'http' : 'https';
  const port = String(req.headers.host || '').split(':')[1];
  return { id: host, origin: `${proto}://${host}${proto === 'http' && port ? ':' + port : ''}` };
}

async function newChallenge(purpose, extra = {}) {
  const c = b64u(randomBytes(32));
  await store.saveAny('auth-challenge', c, { purpose, ...extra, at: Date.now() }, CHALLENGE_SEC);
  return c;
}
async function takeChallenge(c, purpose) {   // single use
  const st = await store.loadAny('auth-challenge', c); await store.forgetAny('auth-challenge', c);
  if (!st || st.purpose !== purpose || Date.now() - st.at > CHALLENGE_SEC * 1000) throw Object.assign(new Error('Sign-in expired. Try again.'), { status: 400 });
  return st;
}

function checkClientData(cdjB64, type, challenge, origin) {
  const cd = JSON.parse(unb64u(cdjB64).toString('utf8'));
  if (cd.type !== type) throw Object.assign(new Error('Wrong ceremony'), { status: 400 });
  if (cd.challenge !== challenge) throw Object.assign(new Error('Challenge mismatch'), { status: 400 });
  if (cd.origin !== origin) throw Object.assign(new Error('This passkey was made for another site'), { status: 400 });
}
function checkAuthData(ad, rpId) {
  if (ad.length < 37) throw Object.assign(new Error('Bad authenticator data'), { status: 400 });
  if (!timingSafeEqual(ad.subarray(0, 32), createHash('sha256').update(rpId).digest())) throw Object.assign(new Error('Passkey is for another site'), { status: 400 });
  const flags = ad[32];
  if (!(flags & 0x01) || !(flags & 0x04)) throw Object.assign(new Error('The passkey needs your fingerprint, face or device PIN'), { status: 400 });
  return { signCount: ad.readUInt32BE(33) };
}

const officers = async () => (await store.loadAny('auth', 'officers')) || {};
const saveOfficers = o => store.saveAny('auth', 'officers', o, 3650 * 86400);

/* Enrolment. Two ways in, both one-time:
   - the very first passkey, made with OFFICER_PIN, becomes the admin (there is no admin yet to invite anyone);
   - everyone else enrols with an invite code an admin made for their name and role (24 hours, single use). */
const ROLES = ['helpdesk', 'officer', 'admin'];
const INVITE_SEC = 24 * 3600;
export async function createInvite(admin, { name, role }) {
  if (admin?.role !== 'admin') return { status: 403, body: { error: 'Only an admin can invite.' } };
  const n = String(name || '').trim().slice(0, 60); if (n.length < 2) return { status: 400, body: { error: 'Give the person\'s name.' } };
  if (!ROLES.includes(role)) return { status: 400, body: { error: 'Pick help desk, officer or admin.' } };
  const code = randomBytes(9).toString('base64url');
  await store.saveAny('auth-invite', code, { name: n, role, by: admin.name, at: Date.now() }, INVITE_SEC);
  return { status: 200, body: { code, name: n, role, expiresInHours: 24 } };
}
export async function registerOptions(req, { name, pinOk, invite }) {
  let n, role, how;
  if (invite) {
    const inv = await store.loadAny('auth-invite', String(invite)); if (!inv) return { status: 403, body: { error: 'Invite code not valid or expired.' } };
    n = inv.name; role = inv.role; how = { invite: String(invite), by: inv.by };
  } else {
    if (!pinOk) return { status: 403, body: { error: 'Wrong enrolment code.' } };
    if (String(process.env.OFFICER_PIN || '').length < 8 && rp(req).id !== 'localhost') return { status: 403, body: { error: 'Enrolment is closed: set OFFICER_PIN (8+ characters) on the server first. The demo PIN cannot create passkeys.' } };
    if (Object.values(await officers()).some(o => o.role === 'admin' && !o.revoked)) return { status: 403, body: { error: 'An admin already exists: ask them for an invite code.' } };
    n = String(name || '').trim().slice(0, 60); role = 'admin'; how = { firstAdmin: true };
    if (n.length < 2) return { status: 400, body: { error: 'Give your name.' } };
  }
  const r = rp(req), userId = b64u(randomBytes(16));
  const challenge = await newChallenge('register', { name: n, role, userId, ...how });
  const existing = Object.values(await officers()).filter(o => o.name === n).map(o => ({ type: 'public-key', id: o.credId }));
  return { status: 200, body: { role, name: n, publicKey: { challenge, rp: { id: r.id, name: 'Shesh help desk' }, user: { id: userId, name: n, displayName: `${n} (${role})` },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 120000, attestation: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, excludeCredentials: existing } } };
}
export async function registerFinish(req, b) {
  const r = rp(req); const st = await takeChallenge(b.challenge, 'register');
  checkClientData(b.clientDataJSON, 'webauthn.create', b.challenge, r.origin);
  const ad = unb64u(b.authenticatorData); const { signCount } = checkAuthData(ad, r.id);
  const alg = Number(b.publicKeyAlgorithm); if (![-7, -257].includes(alg)) return { status: 400, body: { error: 'Unsupported key type' } };
  createPublicKey({ key: unb64u(b.publicKey), format: 'der', type: 'spki' });   // throws if not a real public key
  const credId = String(b.id || ''); if (!/^[A-Za-z0-9_-]{16,1400}$/.test(credId)) return { status: 400, body: { error: 'Bad credential id' } };
  const all = await officers(); if (all[credId]) return { status: 409, body: { error: 'This passkey is already enrolled.' } };
  if (st.firstAdmin && Object.values(all).some(o => o.role === 'admin' && !o.revoked)) return { status: 403, body: { error: 'An admin already exists.' } };
  all[credId] = { credId, name: st.name, role: st.role, userId: st.userId, publicKey: b.publicKey, alg, signCount, enrolledAt: new Date().toISOString(), enrolledFrom: st.invite ? `invite from ${st.by}` : 'officer PIN (first admin)' };
  await saveOfficers(all);
  if (st.invite) await store.forgetAny('auth-invite', st.invite);   // single use
  return { status: 200, body: { ok: true, name: st.name, role: st.role }, cookie: sessionCookie(st.name, st.role, credId, r) };
}

export async function loginOptions(req) {
  const r = rp(req);
  return { status: 200, body: { publicKey: { challenge: await newChallenge('login'), rpId: r.id, timeout: 120000, userVerification: 'required', allowCredentials: [] } } };
}
export async function loginFinish(req, b) {
  const r = rp(req); await takeChallenge(b.challenge, 'login');
  const all = await officers(); const o = all[String(b.id || '')];
  if (!o || o.revoked) return { status: 403, body: { error: o ? 'This passkey was revoked by an admin.' : 'This passkey is not enrolled here.' } };
  checkClientData(b.clientDataJSON, 'webauthn.get', b.challenge, r.origin);
  const ad = unb64u(b.authenticatorData); const { signCount } = checkAuthData(ad, r.id);
  const signed = Buffer.concat([ad, createHash('sha256').update(unb64u(b.clientDataJSON)).digest()]);
  const key = createPublicKey({ key: unb64u(o.publicKey), format: 'der', type: 'spki' });
  const ok = verify('sha256', signed, o.alg === -257 ? { key, padding: 1 } : key, unb64u(b.signature));
  if (!ok) return { status: 403, body: { error: 'Signature did not verify.' } };
  if ((signCount || o.signCount) && signCount <= o.signCount) return { status: 403, body: { error: 'Passkey counter went backwards: possible cloned key. Ask an admin.' } };
  o.signCount = signCount; o.lastLogin = new Date().toISOString(); await saveOfficers(all);
  return { status: 200, body: { ok: true, name: o.name, role: o.role || 'officer' }, cookie: sessionCookie(o.name, o.role || 'officer', o.credId, r) };
}

function sessionCookie(name, role, credId, r) {
  const p = b64u(JSON.stringify({ n: name, r: role, c: credId.slice(0, 24), e: Math.floor(Date.now() / 1000) + SESSION_SEC }));
  const v = `${p}.${b64u(createHmac('sha256', KEY()).update(p).digest())}`;
  return `shesh_officer=${v}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${SESSION_SEC}${r.origin.startsWith('https') ? '; Secure' : ''}`;
}
export const logoutCookie = () => 'shesh_officer=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0';

/* The signed-in officer from the request cookie, or null. */
export function officerOf(req) {
  const m = /(?:^|;\s*)shesh_officer=([^;]+)/.exec(String(req.headers.cookie || '')); if (!m) return null;
  const [p, sig] = m[1].split('.'); if (!p || !sig) return null;
  const want = createHmac('sha256', KEY()).update(p).digest(), got = unb64u(sig);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try { const s = JSON.parse(unb64u(p).toString('utf8')); return s.e > Date.now() / 1000 && ROLES.includes(s.r) ? { name: s.n, role: s.r, cred: s.c } : null; } catch { return null; }
}
export async function enrolledCount() { return Object.keys(await officers()).length; }

/* Admin: who is enrolled, and revoke. A revoked passkey cannot sign in again; a live session ends within 8 hours,
   and immediately on its next request (sessions are re-checked against the list). */
export async function listOfficers(admin) {
  if (admin?.role !== 'admin') return { status: 403, body: { error: 'Only an admin can see this.' } };
  return { status: 200, body: { officers: Object.values(await officers()).map(o => ({ id: o.credId.slice(0, 24), name: o.name, role: o.role || 'officer', enrolledAt: o.enrolledAt, lastLogin: o.lastLogin || null, revoked: !!o.revoked, enrolledFrom: o.enrolledFrom })) } };
}
export async function revoke(admin, id) {
  if (admin?.role !== 'admin') return { status: 403, body: { error: 'Only an admin can revoke.' } };
  const all = await officers(); const o = Object.values(all).find(x => x.credId.slice(0, 24) === String(id || ''));
  if (!o) return { status: 404, body: { error: 'No such passkey.' } };
  if (o.credId.slice(0, 24) === admin.cred) return { status: 400, body: { error: 'You cannot revoke your own passkey.' } };
  o.revoked = new Date().toISOString(); await saveOfficers(all);
  return { status: 200, body: { ok: true } };
}
/* A session is valid only while its passkey is enrolled and not revoked. */
export async function liveOfficer(req) {
  const s = officerOf(req); if (!s) return null;
  const o = Object.values(await officers()).find(x => x.credId.slice(0, 24) === s.cred);
  return o && !o.revoked && (o.role || 'officer') === s.role ? s : null;
}

// Shared WebAuthn checks for the public (tester / worker) accounts in users.mjs.
export const webauthn = { rp, newChallenge, takeChallenge, checkClientData, checkAuthData, b64u, unb64u };
