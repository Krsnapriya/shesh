// Public accounts for beta testers and workers: passkeys only (fingerprint, face or phone PIN), no passwords, no
// phone number, no UAN. An account holds a display name, a role, and the ids of the reports and help-desk cases its
// owner sent while signed in. Separate from team accounts (auth.mjs): a public account never opens team pages.
import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto';
import * as store from './store.mjs';
import { webauthn as W } from './auth.mjs';

const ROLES = ['tester', 'worker'];
const SESSION_SEC = 30 * 86400, KEEP_SEC = 365 * 86400;
const KEY = () => createHash('sha256').update('shesh-user-session|' + (process.env.SESSION_KEY || 'dev-only')).digest();
const err = (status, error) => ({ status, body: { error } });
const credKey = id => createHash('sha256').update(String(id)).digest('hex').slice(0, 32);

export async function registerOptions(req, { name, role }) {
  const n = String(name || '').trim().replace(/\d{4,}/g, '').slice(0, 40);
  if (n.length < 2) return err(400, 'Give a name or nickname (no phone numbers).');
  if (!ROLES.includes(role)) return err(400, 'Pick tester or worker.');
  const r = W.rp(req), userId = W.b64u(randomBytes(16));
  const challenge = await W.newChallenge('user-register', { name: n, role, userId });
  return { status: 200, body: { publicKey: { challenge, rp: { id: r.id, name: 'Shesh' }, user: { id: userId, name: n, displayName: n },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 120000, attestation: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' } } } };
}
export async function registerFinish(req, b) {
  const r = W.rp(req); const st = await W.takeChallenge(b.challenge, 'user-register');
  W.checkClientData(b.clientDataJSON, 'webauthn.create', b.challenge, r.origin);
  const { signCount } = W.checkAuthData(W.unb64u(b.authenticatorData), r.id);
  const alg = Number(b.publicKeyAlgorithm); if (![-7, -257].includes(alg)) return err(400, 'Unsupported key type');
  createPublicKey({ key: W.unb64u(b.publicKey), format: 'der', type: 'spki' });
  const credId = String(b.id || ''); if (!/^[A-Za-z0-9_-]{16,1400}$/.test(credId)) return err(400, 'Bad credential id');
  if (await store.loadAny('user-cred', credKey(credId))) return err(409, 'This passkey already has an account. Sign in instead.');
  const uid = 'u' + W.b64u(randomBytes(9));
  await store.saveAny('user-cred', credKey(credId), { uid, publicKey: b.publicKey, alg, signCount }, KEEP_SEC);
  await store.saveAny('user', uid, { uid, name: st.name, role: st.role, cred: credKey(credId), createdAt: new Date().toISOString(), reports: [], cases: [] }, KEEP_SEC);
  const ix = (await store.loadAny('user-index', 'all')) || []; ix.unshift(uid); await store.saveAny('user-index', 'all', ix.slice(0, 20000), KEEP_SEC);
  return { status: 200, body: { ok: true, name: st.name, role: st.role }, cookie: cookie(uid, r) };
}
export async function loginOptions(req) {
  const r = W.rp(req);
  return { status: 200, body: { publicKey: { challenge: await W.newChallenge('user-login'), rpId: r.id, timeout: 120000, userVerification: 'required', allowCredentials: [] } } };
}
export async function loginFinish(req, b) {
  const r = W.rp(req); await W.takeChallenge(b.challenge, 'user-login');
  const c = await store.loadAny('user-cred', credKey(b.id)); if (!c) return err(403, 'No Shesh account uses this passkey. Create one first.');
  W.checkClientData(b.clientDataJSON, 'webauthn.get', b.challenge, r.origin);
  const ad = W.unb64u(b.authenticatorData); const { signCount } = W.checkAuthData(ad, r.id);
  const signed = Buffer.concat([ad, createHash('sha256').update(W.unb64u(b.clientDataJSON)).digest()]);
  const key = createPublicKey({ key: W.unb64u(c.publicKey), format: 'der', type: 'spki' });
  if (!verify('sha256', signed, c.alg === -257 ? { key, padding: 1 } : key, W.unb64u(b.signature))) return err(403, 'Signature did not verify.');
  if ((signCount || c.signCount) && signCount <= c.signCount) return err(403, 'Passkey counter went backwards.');
  c.signCount = signCount; await store.saveAny('user-cred', credKey(b.id), c, KEEP_SEC);
  const u = await store.loadAny('user', c.uid); if (!u) return err(403, 'This account was deleted.');
  return { status: 200, body: { ok: true, name: u.name, role: u.role }, cookie: cookie(u.uid, r) };
}
function cookie(uid, r) {
  const p = W.b64u(JSON.stringify({ u: uid, e: Math.floor(Date.now() / 1000) + SESSION_SEC }));
  return `shesh_user=${p}.${W.b64u(createHmac('sha256', KEY()).update(p).digest())}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SEC}${r.origin.startsWith('https') ? '; Secure' : ''}`;
}
export const logoutCookie = () => 'shesh_user=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0';
export async function userOf(req) {
  const m = /(?:^|;\s*)shesh_user=([^;]+)/.exec(String(req.headers.cookie || '')); if (!m) return null;
  const [p, sig] = m[1].split('.'); if (!p || !sig) return null;
  const want = createHmac('sha256', KEY()).update(p).digest(), got = W.unb64u(sig);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try { const s = JSON.parse(W.unb64u(p).toString('utf8')); if (!(s.e > Date.now() / 1000)) return null; return (await store.loadAny('user', s.u)) || null; } catch { return null; }
}
export async function remember(user, kind, id) {
  if (!user) return; const u = await store.loadAny('user', user.uid); if (!u) return;
  (u[kind] ||= []).unshift({ id, at: new Date().toISOString() }); u[kind] = u[kind].slice(0, 200);
  await store.saveAny('user', u.uid, u, KEEP_SEC);
}
/* Only the owner (a team admin) deletes accounts. A person asks; the request shows in the owner's list. */
export async function requestDeletion(user, reason) {
  if (!user) return err(401, 'Not signed in.');
  const u = await store.loadAny('user', user.uid); u.deleteRequested = { at: new Date().toISOString(), reason: String(reason || '').replace(/\d{6,}/g, '').slice(0, 300) };
  await store.saveAny('user', u.uid, u, KEEP_SEC); return { status: 200, body: { ok: true } };
}
export async function adminList(admin) {
  if (admin !== 'admin') return err(403, 'Only the owner (admin) can manage accounts.');
  const ix = (await store.loadAny('user-index', 'all')) || [];
  const us = (await Promise.all(ix.map(id => store.loadAny('user', id)))).filter(Boolean);
  return { status: 200, body: { accounts: us.map(u => ({ uid: u.uid, name: u.name, role: u.role, createdAt: u.createdAt, reports: (u.reports || []).length, cases: (u.cases || []).length, deleteRequested: u.deleteRequested || null })) } };
}
export async function adminDelete(admin, uid) {
  if (admin !== 'admin') return err(403, 'Only the owner (admin) can delete accounts.');
  const u = await store.loadAny('user', String(uid || '')); if (!u) return err(404, 'No such account.');
  await store.forgetAny('user-cred', u.cred); await store.forgetAny('user', u.uid);
  const ix = (await store.loadAny('user-index', 'all')) || []; await store.saveAny('user-index', 'all', ix.filter(x => x !== u.uid), KEEP_SEC);
  return { status: 200, body: { ok: true } };
}
export const publicView = u => u && { name: u.name, role: u.role, createdAt: u.createdAt, deleteRequested: !!u.deleteRequested, reports: u.reports || [], cases: u.cases || [] };
