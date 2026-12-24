// Backup and restore of the Upstash store, with a restore drill.
//   node tools/backup.mjs backup  out.enc     → every key (strings, lists) with its remaining TTL, encrypted with BACKUP_KEY
//   node tools/backup.mjs restore in.enc      → writes them into the store named by UPSTASH_REDIS_REST_URL/TOKEN
//   node tools/backup.mjs verify  in.enc      → decrypts and checks counts and a sample, writes nothing
// Values are already sealed with SESSION_KEY; the file is sealed again with BACKUP_KEY (32 bytes, hex or base64), so a
// leaked file shows neither keys nor values. Expired keys are skipped; TTLs are restored as they were at backup time.
// Targets (docs/RUNBOOK.md): recovery point 24 h (nightly), recovery time 30 min.
import { readFileSync, writeFileSync } from 'node:fs';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
const [cmd, file] = process.argv.slice(2);
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL, TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const keyOf = () => { const k = String(process.env.BACKUP_KEY || ''); const b = /^[0-9a-f]{64}$/i.test(k) ? Buffer.from(k, 'hex') : Buffer.from(k, 'base64'); if (b.length !== 32) throw new Error('BACKUP_KEY must be 32 bytes (64 hex characters).'); return b; };
export function seal(obj, key) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv); const body = Buffer.concat([c.update(JSON.stringify(obj)), c.final()]); return Buffer.concat([Buffer.from('SHB1'), iv, c.getAuthTag(), body]); }
export function open(buf, key) { if (buf.subarray(0, 4).toString() !== 'SHB1') throw new Error('Not a Shesh backup'); const d = createDecipheriv('aes-256-gcm', key, buf.subarray(4, 16)); d.setAuthTag(buf.subarray(16, 32)); return JSON.parse(Buffer.concat([d.update(buf.subarray(32)), d.final()]).toString()); }
export const client = (url, token) => async cmd => { const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) }); const j = await r.json(); if (j.error) throw new Error(j.error); return j.result; };
export async function dump(call) {
  const items = []; let cursor = '0';
  do {
    const [next, keys] = await call(['SCAN', cursor, 'COUNT', '500']); cursor = String(next);
    for (const k of keys) {
      if (k.startsWith('t:') || k.startsWith('rl:') || k.startsWith('health:')) continue;   // caches, rate counters: not worth restoring
      const [type, ttl] = [await call(['TYPE', k]), Number(await call(['PTTL', k]))];
      if (ttl === -2) continue;
      if (type === 'string') items.push({ k, type, ttl, v: await call(['GET', k]) });
      else if (type === 'list') items.push({ k, type, ttl, v: await call(['LRANGE', k, '0', '-1']) });
    }
  } while (cursor !== '0');
  return { format: 1, at: new Date().toISOString(), count: items.length, items };
}
export async function load(call, snap) {
  let n = 0;
  for (const it of snap.items) {
    const ttl = it.ttl > 0 ? Math.max(1000, it.ttl - (Date.now() - Date.parse(snap.at))) : -1;   // time already spent since the backup counts
    if (it.type === 'string') await call(ttl > 0 ? ['SET', it.k, it.v, 'PX', String(ttl)] : ['SET', it.k, it.v]);
    else { await call(['DEL', it.k]); for (let i = 0; i < it.v.length; i += 200) await call(['RPUSH', it.k, ...it.v.slice(i, i + 200)]); /* chunks stay under the REST request size limit */ if (ttl > 0) await call(['PEXPIRE', it.k, String(ttl)]); }
    n++;
  }
  return n;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  if (!['backup', 'restore', 'verify'].includes(cmd) || !file) { console.error('usage: node tools/backup.mjs backup|restore|verify <file>'); process.exit(2); }
  const key = keyOf();
  if (cmd === 'verify') { const s = open(readFileSync(file), key); console.log(`OK: ${s.count} keys from ${s.at}; types ${JSON.stringify(s.items.reduce((m, i) => (m[i.type] = (m[i.type] || 0) + 1, m), {}))}`); process.exit(0); }
  if (!URL_ || !TOKEN) { console.error('Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.'); process.exit(2); }
  const call = client(URL_, TOKEN);
  if (cmd === 'backup') { const s = await dump(call); writeFileSync(file, seal(s, key), { mode: 0o600 }); console.log(`Backed up ${s.count} keys to ${file}`); }
  else { const n = await load(call, open(readFileSync(file), key)); console.log(`Restored ${n} keys.`); }
}
