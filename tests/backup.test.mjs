// Restore drill: back up a fake Upstash, restore into an empty one, and check every key, value and TTL survived.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { dump, load, seal, open } from '../tools/backup.mjs';
function fakeRedis() {
  const m = new Map(); const now = () => Date.now(); const live = k => { const v = m.get(k); if (v && v.exp && v.exp < now()) { m.delete(k); return null; } return v || null; };
  return { m, call: async ([c, ...a]) => {
    switch (c) {
      case 'SCAN': return ['0', [...m.keys()].filter(live)];
      case 'TYPE': return live(a[0])?.type || 'none';
      case 'PTTL': { const v = live(a[0]); return !v ? -2 : v.exp ? v.exp - now() : -1; }
      case 'GET': return live(a[0])?.v ?? null;
      case 'LRANGE': return live(a[0])?.v ?? [];
      case 'SET': m.set(a[0], { type: 'string', v: a[1], exp: a[2] === 'PX' ? now() + Number(a[3]) : 0 }); return 'OK';
      case 'DEL': m.delete(a[0]); return 1;
      case 'RPUSH': { const v = live(a[0]) || { type: 'list', v: [], exp: 0 }; v.v.push(...a.slice(1)); m.set(a[0], v); return v.v.length; }
      case 'PEXPIRE': { const v = live(a[0]); if (v) v.exp = now() + Number(a[1]); return 1; }
      default: throw new Error('unsupported ' + c);
    }
  } };
}
test('backup → encrypted file → restore into an empty store keeps every record and its expiry', async () => {
  const src = fakeRedis();
  await src.call(['SET', 'case:abc', 'g1:sealed-case', 'PX', '86400000']); await src.call(['SET', 'auth:officers', 'g1:sealed-officers']);
  await src.call(['RPUSH', 'turn:2026-12-24', 'g1:a', 'g1:b']); await src.call(['PEXPIRE', 'turn:2026-12-24', '3600000']);
  await src.call(['SET', 't:cache', 'audio', 'PX', '1000']); await src.call(['SET', 'rl:x', '3', 'PX', '1000']);
  const key = randomBytes(32); const file = seal(await dump(src.call), key);
  assert.ok(!file.includes(Buffer.from('sealed-case')), 'backup file must not show values');
  assert.throws(() => open(file, randomBytes(32)));
  const dst = fakeRedis(); const n = await load(dst.call, open(file, key));
  assert.equal(n, 3);
  assert.equal(await dst.call(['GET', 'case:abc']), 'g1:sealed-case');
  assert.equal(await dst.call(['GET', 'auth:officers']), 'g1:sealed-officers'); assert.equal(await dst.call(['PTTL', 'auth:officers']), -1);
  assert.deepEqual(await dst.call(['LRANGE', 'turn:2026-12-24']), ['g1:a', 'g1:b']);
  const ttl = await dst.call(['PTTL', 'case:abc']); assert.ok(ttl > 86000000 && ttl <= 86400000);
  assert.equal(await dst.call(['GET', 't:cache']), null, 'caches are not restored');
});
test('SESSION_KEY rotation re-seals values so only the new key opens them; plain values are untouched', async () => {
  const { reseal } = await import('../tools/rotate-key.mjs');
  const { createCipheriv, createDecipheriv, createHash, randomBytes: rb } = await import('node:crypto');
  const k = s => createHash('sha256').update(s).digest();
  const sealWith = (obj, key) => { const iv = rb(12), c = createCipheriv('aes-256-gcm', key, iv); const e = Buffer.concat([c.update(JSON.stringify(obj)), c.final()]); return 'g1:' + Buffer.concat([iv, c.getAuthTag(), e]).toString('base64'); };
  const openWith = (raw, key) => { const b = Buffer.from(raw.slice(3), 'base64'); const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString()); };
  const raw = sealWith({ case: 'x', amount: 50000 }, k('old'));
  const n = reseal(raw, k('old'), k('new'));
  assert.deepEqual(openWith(n, k('new')), { case: 'x', amount: 50000 });
  assert.throws(() => openWith(n, k('old')));
  assert.equal(reseal('17', k('old'), k('new')), null);
  assert.throws(() => reseal(raw, k('wrong'), k('new')));
});
