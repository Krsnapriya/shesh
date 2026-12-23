// Release endpoints: health, structured beta feedback (sanitized, gated list), and the public pages exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';

const port = await new Promise(ok => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });
const BASE = `http://localhost:${port}`;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore',
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', OFFICER_PIN: 'rel-officer-pin-1', SESSION_KEY: 'rel-key', RATE_BURST: '100000', RATE_REFILL: '100000', UPSTASH_REDIS_REST_URL: '', KV_REST_API_URL: '' } });
test.after(() => srv.kill());
for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/api/health'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
const post = async (p, b) => { const r = await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };

test('health reports the store and leaks nothing', async () => {
  const r = await fetch(BASE + '/api/health'); const j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.ok, true); assert.deepEqual(Object.keys(j).sort(), ['commit', 'ok', 'store', 'time']);
});

test('feedback: saved, numbers scrubbed, enums enforced, device only with consent; list needs a real PIN', async () => {
  const s = await post('/api/feedback', { lang: 'hi', workflow: 'talk', category: 'wrong_amount', expected: '45800', actual: 'my UAN 100234567890 and OTP 482913 shown', steps: 'said x', category2: 'x' });
  assert.equal(s.status, 200); assert.match(s.body.id, /^[a-z0-9]+$/);
  assert.equal((await post('/api/feedback', { lang: 'hi' })).status, 400, 'empty report refused');
  await post('/api/feedback', { lang: 'zz', workflow: '<script>', category: 'x', comments: 'with device', diagnostics: true, sid: 'abcdefgh12' });
  assert.equal((await post('/api/feedback/list', { pin: '12345' })).status, 403, 'demo PIN cannot read reports');
  const l = await post('/api/feedback/list', { pin: 'rel-officer-pin-1' }); assert.equal(l.status, 200);
  const [b, a] = l.body.reports;
  assert.doesNotMatch(a.actual, /100234567890|482913/); assert.equal(a.device, undefined, 'no device without consent');
  assert.equal(b.lang, 'other'); assert.equal(b.workflow, 'other'); assert.equal(b.device, 'desktop'); assert.equal(b.sid, 'abcdefgh12');
});

test('public pages: privacy, beta guide with report form, samples', async () => {
  for (const [p, rx] of [['/privacy.html', /Delete my data in this browser/], ['/breaker.html', /id="fbForm"/], ['/samples.html', /fictional/i]]) {
    const r = await fetch(BASE + p); assert.equal(r.status, 200, p); assert.match(await r.text(), rx, p);
  }
});
