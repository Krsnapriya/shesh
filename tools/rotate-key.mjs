// SESSION_KEY rotation: re-seals every stored value under a new key, in place.
//   OLD_SESSION_KEY=… NEW_SESSION_KEY=… UPSTASH_REDIS_REST_URL=… UPSTASH_REDIS_REST_TOKEN=… node tools/rotate-key.mjs [--apply]
// Without --apply it only counts what it would change (dry run). Order of work (docs/RUNBOOK.md):
//   1. take a backup  2. run with --apply  3. set SESSION_KEY=new on Vercel and redeploy  4. check /api/health and a case.
// Requests between steps 2 and 3 fail to open re-sealed values, so run it in a quiet hour; keys and TTLs are kept.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { client, dump } from './backup.mjs';
const kdf = s => createHash('sha256').update(String(s)).digest();
export function reseal(raw, oldKey, newKey) {
  if (typeof raw !== 'string' || !raw.startsWith('g1:')) return null;   // not sealed (counters, plain values): untouched
  const b = Buffer.from(raw.slice(3), 'base64'); const d = createDecipheriv('aes-256-gcm', oldKey, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
  const txt = Buffer.concat([d.update(b.subarray(28)), d.final()]);
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', newKey, iv); const enc = Buffer.concat([c.update(txt), c.final()]);
  return 'g1:' + Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
export async function rotate(call, oldKey, newKey, apply) {
  const snap = await dump(call); let changed = 0, failed = 0;
  for (const it of snap.items) {
    try {
      if (it.type === 'string') { const n = reseal(it.v, oldKey, newKey); if (!n) continue; changed++; if (apply) await call(it.ttl > 0 ? ['SET', it.k, n, 'PX', String(it.ttl)] : ['SET', it.k, n]); }
      else { const vs = it.v.map(v => reseal(v, oldKey, newKey) ?? v); if (vs.every((v, i) => v === it.v[i])) continue; changed++;
        if (apply) { await call(['DEL', it.k]); for (let i = 0; i < vs.length; i += 200) await call(['RPUSH', it.k, ...vs.slice(i, i + 200)]); if (it.ttl > 0) await call(['PEXPIRE', it.k, String(it.ttl)]); } }
    } catch { failed++; }
  }
  return { keys: snap.count, changed, failed, applied: !!apply };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const { OLD_SESSION_KEY: o, NEW_SESSION_KEY: n, UPSTASH_REDIS_REST_URL: u, UPSTASH_REDIS_REST_TOKEN: t } = process.env;
  if (!o || !n || !u || !t || o === n) { console.error('Set OLD_SESSION_KEY, NEW_SESSION_KEY (different), UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN.'); process.exit(2); }
  console.log(JSON.stringify(await rotate(client(u, t), kdf(o), kdf(n), process.argv.includes('--apply'))));
}
