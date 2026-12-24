// Minimal server-side state for channels that have no browser (WhatsApp, phone).
// - Keyed by a salted hash of the phone number: the number itself is never stored.
// - Encrypted at rest with AES-256-GCM when SESSION_KEY is set.
// - Expires after RETENTION_DAYS (default 30); "mera data hatao" deletes it immediately.
// Backends: Upstash Redis REST (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN) or in-memory (single instance, dev/demo only).
import { createHash, createHmac, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import * as fsMod from 'node:fs';

const SALT = process.env.PHONE_SALT || 'shesh-dev-salt-change-me';
const RETENTION_DAYS = Number(process.env.RETENTION_DAYS || 30);
const KEY = process.env.SESSION_KEY ? createHash('sha256').update(process.env.SESSION_KEY).digest() : null;
export const retentionDays = RETENTION_DAYS;
// HMAC with a secret key: a 10-digit number space is small, so a plain salted hash could be brute-forced if the salt leaked with the data.
export const userKey = phone => 'u:' + createHmac('sha256', SALT).update(String(phone).replace(/\D/g, '')).digest('hex').slice(0, 32);

function seal(obj) {
  const txt = JSON.stringify(obj); if (!KEY) return txt;
  const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', KEY, iv); const enc = Buffer.concat([c.update(txt, 'utf8'), c.final()]);
  return 'g1:' + Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
function open(raw) {
  if (raw == null) return null; if (!String(raw).startsWith('g1:')) return JSON.parse(raw);
  if (!KEY) return null; const b = Buffer.from(String(raw).slice(3), 'base64');
  const d = createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
}

// SHESH_DATA_FILE: the in-memory store is also written to this file (values are sealed as above, so with SESSION_KEY
// they are encrypted on disk), so one long-running server (the Mac demo) keeps its cases and member history across
// restarts. Written atomically, at most once a second.
function memoryBackend(file = process.env.SHESH_DATA_FILE) {
  const m = new Map();
  let fs = null, timer = null;
  if (file) {
    fs = fsMod;
    try { for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))) if (v.exp > Date.now()) m.set(k, v); } catch { /* first start */ }
  }
  const persist = () => { if (!fs || timer) return; timer = setTimeout(() => { timer = null; const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries([...m].filter(([k]) => !k.startsWith('t:')))), { mode: 0o600 }); fs.renameSync(tmp, file); }, 1000); timer.unref?.(); };
  return { kind: file ? 'file' : 'memory',
    async get(k) { const v = m.get(k); if (!v) return null; if (v.exp < Date.now()) { m.delete(k); return null; } return v.raw; },
    async set(k, raw, ttlSec) { m.set(k, { raw, exp: Date.now() + ttlSec * 1000 }); if (!k.startsWith('t:')) persist(); },
    async del(k) { m.delete(k); persist(); },
    async push(k, raw, ttlSec) { const v = m.get(k); const arr = v && v.exp > Date.now() ? JSON.parse(v.raw) : []; arr.push(raw); m.set(k, { raw: JSON.stringify(arr), exp: Date.now() + ttlSec * 1000 }); persist(); },
    async range(k, start, stop) { const v = m.get(k); if (!v || v.exp < Date.now()) return []; const arr = JSON.parse(v.raw); return arr.slice(start, stop < 0 ? arr.length + stop + 1 : stop + 1); },
    async cas(k, expect, raw, ttlSec) { const v = m.get(k), cur = v && v.exp >= Date.now() ? v.raw : null; if ((cur ?? '') !== (expect ?? '')) return false; m.set(k, { raw, exp: Date.now() + ttlSec * 1000 }); persist(); return true; },
    async incr(k, by, ttlSec) { const v = m.get(k), n = (v && v.exp >= Date.now() ? Number(v.raw) : 0) + by; m.set(k, { raw: String(n), exp: v && v.exp >= Date.now() ? v.exp : Date.now() + ttlSec * 1000 }); return n; } };
}
function upstashBackend(url, token) {
  // Circuit breaker: after 3 failures in a row (timeouts, unreachable, 5xx), fail fast for 20 s instead of making every request wait.
  let openUntil = 0, fails = 0; const trip = () => { if (++fails >= 3) { openUntil = Date.now() + 20000; fails = 0; } };
  const call = async cmd => {
    if (Date.now() < openUntil) throw Object.assign(new Error('Storage is unavailable right now. Please try again in a minute.'), { status: 503 });
    let r; try { r = await fetch(url, { signal: AbortSignal.timeout(Number(process.env.STORE_TIMEOUT_MS) || 5000), method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) }); }
    catch (e) { trip(); throw Object.assign(new Error('Storage is unavailable right now. Please try again in a minute.'), { status: 503 }); }
    if (r.status >= 500) { trip(); throw Object.assign(new Error('Storage is unavailable right now. Please try again in a minute.'), { status: 503 }); }
    fails = 0;
    const j = await r.json(); if (j.error) throw new Error(j.error); return j.result; };
  return { kind: 'upstash', get: k => call(['GET', k]), set: (k, raw, ttl) => call(['SET', k, raw, 'EX', String(ttl)]), del: k => call(['DEL', k]),
    push: async (k, raw, ttl) => { await call(['RPUSH', k, raw]); await call(['EXPIRE', k, String(ttl)]); },
    range: (k, start, stop) => call(['LRANGE', k, String(start), String(stop)]),
    // Compare-and-set in one step on the server (Lua), so two writers can never both win.
    cas: async (k, expect, raw, ttl) => (await call(['EVAL', "local v=redis.call('GET',KEYS[1]) if (v or '')==ARGV[1] then redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]) return 1 end return 0", '1', k, expect ?? '', raw, String(ttl)])) === 1,
    incr: async (k, by, ttl) => { const n = await call(['INCRBY', k, String(by)]); if (Number(n) === by) await call(['EXPIRE', k, String(ttl)]); return Number(n); } };
}
const R_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL, R_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const backend = R_URL && R_TOKEN ? upstashBackend(R_URL, R_TOKEN) : memoryBackend();
export const storeKind = backend.kind;
// What /api/capabilities reports (booleans only, never the values): encryption at rest, and a salt of our own.
export const atRest = { encrypted: !!KEY, ownSalt: !!process.env.PHONE_SALT };
// A real deployment must have shared storage (Vercel runs many instances), encryption and a secret phone key.
export function productionReady() {
  const missing = [];
  // Serverless (Vercel) needs a shared store; one long-running process (tools/vaani-local.sh --tunnel) does not.
  if (backend.kind !== 'upstash' && process.env.SHESH_SINGLE_PROCESS !== '1') missing.push('UPSTASH_REDIS_REST_URL/TOKEN');
  if (!process.env.SESSION_KEY) missing.push('SESSION_KEY');
  if (!process.env.PHONE_SALT) missing.push('PHONE_SALT');
  return { ok: !missing.length, missing };
}
// Per-sender daily limit (inbound messages only), so one number can't drain the speech budget.
export async function overSenderLimit(phone, limit = Number(process.env.WA_SENDER_DAILY || 150)) {
  const k = 'r:' + userKey(phone) + ':' + new Date().toISOString().slice(0, 10);
  const n = Number(await backend.get(k) || 0) + 1; await backend.set(k, String(n), 86400); return n > limit;
}

export async function load(phone) { return open(await backend.get(userKey(phone))); }
export async function save(phone, obj) { await backend.set(userKey(phone), seal(obj), RETENTION_DAYS * 86400); }
export async function forget(phone) { await backend.del(userKey(phone)); }
// Idempotency: WhatsApp may deliver the same webhook twice; remember message ids for a day.
export async function seenBefore(id) { const k = 'm:' + createHash('sha256').update(String(id)).digest('hex').slice(0, 24); if (await backend.get(k)) return true; await backend.set(k, '1', 86400); return false; }

// Shared cache for synthesized speech: fixed lines ("आपका खाता किस बैंक में है?") are paid for once across all instances.
// Holds only audio of Shesh's own sentences, never anything the worker said. 30-day TTL.
export async function cacheGet(k) { try { return await backend.get('t:' + createHash('sha256').update(k).digest('hex').slice(0, 32)); } catch { return null; } }
export async function cacheSet(k, v) { try { await backend.set('t:' + createHash('sha256').update(k).digest('hex').slice(0, 32), v, 30 * 86400); } catch { /* best effort */ } }

// Short-lived records that are not tied to a phone number (a call in progress, a signed audio clip).
// The key is hashed too, so an id never appears in storage in the clear.
const anyKey = (ns, id) => ns + ':' + createHash('sha256').update(String(id)).digest('hex').slice(0, 32);
export async function loadAny(ns, id) { return open(await backend.get(anyKey(ns, id))); }
export async function saveAny(ns, id, obj, ttlSec) { await backend.set(anyKey(ns, id), seal(obj), ttlSec); }
export async function forgetAny(ns, id) { await backend.del(anyKey(ns, id)); }
/** Read-modify-write that cannot lose an update: fn(current) returns the new value (or throws); retried if someone
 *  else wrote in between. Returns the value written. */
export async function updateAny(ns, id, fn, ttlSec, tries = 6) {
  const k = anyKey(ns, id);
  for (let i = 0; i < tries; i++) {
    const raw = await backend.get(k); const next = await fn(open(raw));
    if (await backend.cas(k, raw, seal(next), ttlSec)) return next;
    await new Promise(ok => setTimeout(ok, 5 + Math.random() * 20 * (i + 1)));
  }
  const e = new Error('Too many people changed this at once. Try again.'); e.status = 409; throw e;
}
/** Shared counter across all server instances (rate limits). Returns the count in this window. */
export async function bump(ns, id, by, ttlSec) { return backend.incr(anyKey(ns, id), by, ttlSec); }
export async function countToday(ns, limit) {
  const n = await backend.incr(anyKey(ns, new Date().toISOString().slice(0, 10)), 1, 86400);   // atomic across instances
  return n <= limit;
}

// Site activity (anonymous actions; typed text only from beta testers who opted in). One list per day, sealed like
// everything else, kept ACTIVITY_DAYS days.
const ACTIVITY_DAYS = Number(process.env.ACTIVITY_DAYS || 30);
export const activityDays = ACTIVITY_DAYS;
export async function logActivity(ev) { await backend.push('act:' + new Date().toISOString().slice(0, 10), seal(ev), ACTIVITY_DAYS * 86400); }
export async function readActivity(day, max = 5000) {
  const raw = await backend.range('act:' + day, -max, -1) || [];
  return raw.map(r => { try { return open(r); } catch { return null; } }).filter(Boolean);
}

// Beta feedback reports (structured, sanitized before they get here). One list, kept 90 days.
const FEEDBACK_DAYS = 90;
export async function logFeedback(r) { await backend.push('fb:all', seal(r), FEEDBACK_DAYS * 86400); }
export async function readFeedback(max = 2000) {
  const raw = await backend.range('fb:all', -max, -1) || [];
  return raw.map(x => { try { return open(x); } catch { return null; } }).filter(Boolean);
}
// Website conversation outcomes for the reviewer: action, verdict, phase. Never the person's words.
const TURN_DAYS = Number(process.env.TURN_LOG_DAYS || 30);
export async function logTurn(ev) { await backend.push('turn:' + new Date().toISOString().slice(0, 10), seal(ev), TURN_DAYS * 86400); }
export async function readTurns(day, max = 5000) { const raw = await backend.range('turn:' + day, -max, -1) || []; return raw.map(open).filter(Boolean); }
// Regression tests approved by the team (synthetic words only) and reviewer verdicts. Kept until removed.
export async function logRegression(t) { await backend.push('regress:tests', seal(t), 3650 * 86400); }
export async function readRegressions(max = 2000) { const raw = await backend.range('regress:tests', -max, -1) || []; return raw.map(open).filter(Boolean); }
// Health exercises the same compare-and-set path cases use, so a store without it shows as unhealthy.
export async function ping() { const t = Date.now(); const v = await updateAny('health', 'ping', () => ({ t }), 60); return v.t === t && (await loadAny('health', 'ping'))?.t === t; }
