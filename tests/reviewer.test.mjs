import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewConversation, reviewAll, textTurns } from '../channels/reviewer.mjs';
const kinds = r => r.map(f => f.kind).sort();

test('a smooth conversation has no findings', () => {
  const t = [{ who: 'caller', text: 'paisa nahi aaya' }, { who: 'shesh', text: 'आप कह रहे हैं…', action: 'CONFIRM_CRITICAL_NEGATION', verdict: 'ACCEPT' }, { who: 'caller', text: 'haan' }, { who: 'shesh', text: 'संदेश तैयार है', action: 'DRAFT_CREATED', verdict: 'ACCEPT' }];
  assert.deepEqual(reviewConversation(t), []);
});
test('loops, asking again, frustration and giving up are flagged like a human reviewer would', () => {
  const q = { who: 'shesh', text: 'क्या आपने कहा पैसा नहीं दिखा? हाँ, नहीं, या पता नहीं।', action: 'ASK_AGAIN', verdict: 'CLARIFY' };
  const t = [{ who: 'caller', text: 'hmm' }, q, { who: 'caller', text: 'kya bol rahe ho, samajh nahi aaya' }, q, { who: 'caller', text: 'arre' }, q, { who: 'shesh', text: 'x', action: 'OFFER_DRAFT', reason: 'BOUNDED_FALLBACK' }];
  assert.deepEqual(kinds(reviewConversation(t, { channel: 'call' })), ['asked_again', 'clarify_streak', 'dropped', 'frustrated', 'gave_up', 'loop']);
});
test('website outcomes (no words) and uploaded transcripts are reviewed; a recent conversation is not yet "dropped"', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  const web = [1, 2, 3].map(i => ({ rid: 'abcdefabcdef', t: `2026-12-23T11:5${i}:00Z`, action: 'ASK_AGAIN', verdict: 'CLARIFY', phase: 'problem' }));
  const r = reviewAll({ web, imported: [{ id: 'u1', at: '2026-12-20', title: 'old call', text: 'agent: नमस्ते\nuser: मैंने ये नहीं कहा\nagent: ठीक है' }] }, { now });
  assert.ok(r.findings.some(f => f.source === 'web' && f.kind === 'asked_again'));
  assert.ok(!r.findings.some(f => f.source === 'web' && f.kind === 'dropped'));
  assert.ok(r.findings.some(f => f.source === 'uploaded' && f.kind === 'frustrated'));
  assert.equal(textTurns('SHESH: a\nCALLER: b').length, 2);
});
test('the monitor digest needs its token and never returns words', async () => {
  process.env.MONITOR_TOKEN = 'x'.repeat(24);
  const { handler } = await import('../server.mjs');
  const call = h => new Promise(res => { const req = Object.assign(require_stream(), { method: 'GET', url: '/api/monitor/digest', headers: { host: 'localhost', ...h } }); const out = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, writeHead(s, hd) { this.statusCode = s; Object.assign(this.headers, hd || {}); }, end(b) { res({ status: this.statusCode, body: String(b || '') }); } }; handler(req, out); });
  assert.equal((await call({})).status, 403);
  assert.equal((await call({ 'x-monitor-token': 'y'.repeat(24) })).status, 403);
});
import { Readable } from 'node:stream';
function require_stream() { const r = new Readable({ read() { this.push(null); } }); r.socket = { remoteAddress: '127.0.0.1' }; return r; }

test('similar stumbles are grouped into one pattern, without words', async () => {
  const { groupFindings } = await import('../channels/reviewer.mjs');
  const now = Date.parse('2026-12-24T12:00:00Z');
  const web = ['aaaaaaaaaaa1', 'aaaaaaaaaaa2', 'aaaaaaaaaaa3'].flatMap(rid => [1, 2].map(i => ({ rid, t: `2026-12-24T10:0${i}:00Z`, action: 'ASK_AGAIN', verdict: 'CLARIFY', phase: 'consent' })));
  const r = reviewAll({ web }, { now });
  const g = r.groups.find(x => x.kind === 'asked_again');
  assert.equal(g.count, 3); assert.equal(g.where, 'phase consent'); assert.equal(g.channel, 'website');
  assert.ok(!JSON.stringify(r.groups).match(/[\u0900-\u097f]/));
  assert.equal(groupFindings([]).length, 0);
});
