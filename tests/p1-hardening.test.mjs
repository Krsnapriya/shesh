// Phase C fixes from docs/PHASE0_AUDIT.md: atomic updates, shared counters, time limits on every outside call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as store from '../channels/store.mjs';
import * as ledger from '../channels/ledger.mjs';
import * as cases from '../channels/cases.mjs';

test('50 simultaneous updates to one record: none is lost', async () => {
  await Promise.all(Array.from({ length: 50 }, (_, i) => store.updateAny('t-race', 'x', cur => [...(cur || []), i], 60)));
  const v = await store.loadAny('t-race', 'x');
  assert.equal(v.length, 50); assert.equal(new Set(v).size, 50);
});
test('two officers acting on the same case version: exactly one wins, the other gets 409', async () => {
  const made = await cases.createFromHandoff({ issue: 'settled_not_received', lang: 'hi-IN', record: { amount: 50000, status: 'Settled', settledDate: '2026-12-01' }, summary: { claimAmount: 50000 }, origin: 'test' });
  const id = made.body?.case?.id || made.case?.id || made.id; assert.ok(id, JSON.stringify(made).slice(0, 200));
  const n = (await ledger.read(id)).length;
  const r = await Promise.allSettled([0, 1].map(() => ledger.append(id, { actor: 'officer', type: 'accepted', data: {} }, n)));
  const ok = r.filter(x => x.status === 'fulfilled').length, conflict = r.filter(x => x.status === 'rejected' && x.reason.status === 409).length;
  assert.equal(ok, 1, JSON.stringify(r.map(x => x.reason?.message || 'ok'))); assert.equal(conflict, 1);
  assert.equal((await ledger.read(id)).length, n + 1);
  const ev = await ledger.read(id); assert.equal(ledger.verify(ev).ok, true);
  assert.ok((await ledger.list()).includes(id));
});
test('ten cases opened at once all reach the case index', async () => {
  const ids = Array.from({ length: 10 }, (_, i) => `idx-${Date.now()}-${i}`);
  const made = await Promise.all(ids.map(() => cases.createFromHandoff({ issue: 'settled_not_received', lang: 'hi-IN', record: null, summary: {}, origin: 'test' })));
  const got = made.map(m => m.body?.case?.id || m.case?.id || m.id); const list = await ledger.list();
  assert.equal(got.filter(id => id && list.includes(id)).length, 10);
});
test('the shared counter is atomic', async () => {
  const k = 'c' + Date.now(); const out = await Promise.all(Array.from({ length: 40 }, () => store.bump('t-rl', k, 1, 60)));
  assert.deepEqual([...out].sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i + 1));
});
test('every outside call has a time limit', () => {
  for (const f of ['server.mjs', 'channels/store.mjs', 'channels/call.mjs', 'channels/whatsapp.mjs', 'channels/sarvam-agent.mjs']) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    const calls = src.split(/(?=\bfetch\()/).slice(1).map(c => c.slice(0, 400));
    for (const c of calls) assert.match(c, /signal\s*:/, `${f}: fetch without a time limit: ${c.slice(0, 80)}`);
  }
});
test('store outage: calls fail within the time limit, then fail fast (circuit breaker)', async () => {
  const { createServer } = await import('node:http');
  const srv = createServer(() => { /* never answers */ }); await new Promise(ok => srv.listen(0, ok));
  const env = { ...process.env, UPSTASH_REDIS_REST_URL: `http://127.0.0.1:${srv.address().port}`, UPSTASH_REDIS_REST_TOKEN: 'x', STORE_TIMEOUT_MS: '300' };
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', `import * as s from './channels/store.mjs';
    let t=Date.now();for(let i=0;i<3;i++){try{await s.loadAny('a','b')}catch(e){if(i===0)console.log('first',Date.now()-t,e.status,JSON.stringify(e.message))}}
    t=Date.now();try{await s.loadAny('a','b')}catch(e){console.log('second',Date.now()-t,e.status)}`], { env, encoding: 'utf8', cwd: new URL('..', import.meta.url).pathname });
  srv.closeAllConnections(); srv.close();
  const [, t1, s1] = out.match(/first (\d+) (\d+)/), [, t2] = out.match(/second (\d+)/);
  assert.equal(s1, '503'); assert.ok(Number(t1) < 1500, out); assert.match(out, /Storage is unavailable/); assert.ok(Number(t2) < 50, out);
});
test('wrong PINs: after the limit the network is locked out for the hour, even with the right PIN', async () => {
  process.env.PIN_FAIL_LIMIT = '5'; process.env.OFFICER_PIN = process.env.OFFICER_PIN || 'right-pin-123456';
  const { createServer } = await import('node:http'); const { handler } = await import('../server.mjs');
  const srv = createServer(handler); await new Promise(ok => srv.listen(0, ok)); const base = `http://127.0.0.1:${srv.address().port}`;
  const tryPin = pin => fetch(base + '/api/transcripts/list', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.77' }, body: JSON.stringify({ pin }) }).then(r => r.status);
  const codes = []; for (let i = 0; i < 6; i++) codes.push(await tryPin('wrong-' + i));
  codes.push(await tryPin(process.env.OFFICER_PIN));
  srv.close();
  assert.deepEqual(codes.slice(0, 5), [403, 403, 403, 403, 403]); assert.equal(codes[5], 429); assert.equal(codes[6], 429);
});
test('a known PIN refused for its role (demo PIN on real data, help desk on officer routes) never locks the network', async () => {
  process.env.PIN_FAIL_LIMIT = '5';
  const { createServer } = await import('node:http'); const { handler } = await import('../server.mjs');
  const srv = createServer(handler); await new Promise(ok => srv.listen(0, ok)); const base = `http://127.0.0.1:${srv.address().port}`;
  const post = (path, pin) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.9' }, body: JSON.stringify({ pin }) }).then(r => r.status);
  const codes = []; for (let i = 0; i < 30; i++) codes.push(await post('/api/transcripts/list', '12345'));
  srv.close();
  assert.ok(codes.every(c => c === 403), codes.join(','));
});
