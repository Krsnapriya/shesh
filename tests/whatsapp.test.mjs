import test from 'node:test';
import assert from 'node:assert/strict';
process.env.WA_MOCK = '1'; process.env.SESSION_KEY = 'test-key'; process.env.PHONE_SALT = 'test-salt';
const W = await import('../channels/whatsapp.mjs');
const store = await import('../channels/store.mjs');

const DOC = { amount: 48500, status: 'Settled', settledDate: '2026-11-10', grievanceStatus: 'Disposed', disposedDate: '2026-11-12', fictional: true };
const calls = { asr: 0, vision: 0 };
const services = {
  transcribeAudio: async bytes => { calls.asr++; return { transcript: bytes.toString('utf8').replace(/^MOCK:/, ''), language_code: 'hi-IN', language_probability: 0.95 }; },
  speakText: async () => ({ audio: Buffer.from('mp3').toString('base64') }),
  translateText: async t => ({ text: t }),
  understand: async () => null,
  readDocument: async () => { calls.vision++; return DOC; },
  readStatement: async () => ({ transactions: [{ date: '2026-11-12', description: 'NEFT-SAL-ACME NOV', credit: 18200, debit: null }, { date: '2026-10-12', description: 'NEFT-SAL-ACME OCT', credit: 18200, debit: null }] }),
  readEpfo: async () => ({ payouts: [] }),
};
let n = 0; const FROM = '919800000042';
const msg = m => ({ from: FROM, id: `wamid.t.${n++}`, ...m });
const voice = s => msg({ type: 'audio', audio: { id: 'sim-voice:' + Buffer.from(s).toString('base64url') } });
const text = s => msg({ type: 'text', text: { body: s } });
const out = () => W.outbox.splice(0);

test('whatsapp: nothing is sent to the speech provider before consent; consent is explicit', async () => {
  await W.handleMessage(voice('mera PF nahi aaya'), services);
  assert.equal(calls.asr, 0, 'voice note before consent must not be transcribed');
  assert.equal(out()[0].type, 'interactive');
  await W.handleMessage(msg({ type: 'interactive', interactive: { button_reply: { id: 'consent_yes' } } }), services);
  assert.match(out().at(-1).text.body, /स्क्रीनशॉट/);
});

test('whatsapp: journey, duplicate delivery ignored, phone never stored in clear, delete works', async () => {
  await W.handleMessage(msg({ type: 'image', image: { id: 'sim-image:claim' } }), services);
  assert.match(out().at(-1).text.body, /48,500/);
  const m = voice('haan sahi hai'); await W.handleMessage(m, services); out();
  await W.handleMessage(m, services);                       // Meta retried the same webhook
  assert.equal(out().length, 0, 'duplicate message must be ignored');
  assert.ok(!store.userKey(FROM).includes('9800000042'));
  const rec = await store.load(FROM); assert.equal(rec.conv.session.phase, 'problem');
  await W.handleMessage(text('mera data hatao'), services);
  assert.equal(await store.load(FROM), null);
  assert.match(out().at(-1).text.body, /मिटा दिया/);
});

test('whatsapp: webhook signature is required for a real number', async () => {
  process.env.WA_APP_SECRET = 's3cret';
  const raw = Buffer.from('{"entry":[]}');
  const { createHmac } = await import('node:crypto');
  assert.equal(W.signatureOk(raw, 'sha256=' + createHmac('sha256', 's3cret').update(raw).digest('hex')), true);
  assert.equal(W.signatureOk(raw, 'sha256=deadbeef'), false);
  delete process.env.WA_APP_SECRET;
});

test('whatsapp: the helper sheet and the death-claim sheet arrive as text, with no identifiers', async () => {
  const F2 = '919800000077'; let k = 0;
  const m2 = m => ({ from: F2, id: `wamid.s.${k++}`, ...m }); const t2 = s => m2({ type: 'text', text: { body: s } });
  await W.handleMessage(t2('hi'), services); out();
  await W.handleMessage(m2({ type: 'interactive', interactive: { button_reply: { id: 'consent_yes' } } }), services); out();
  for (const s of ['mere pati ki death ho gayi PF kaise milega', 'haan']) await W.handleMessage(t2(s), services);
  const sent = out().map(x => x.text?.body || '').join('\n');
  assert.match(sent, /मदद करने वाले के लिए पर्चा/); assert.match(sent, /Form 10D/); assert.match(sent, /never on a call or WhatsApp/);
  assert.doesNotMatch(sent, /9800000077/);
});

test('whatsapp: long texts split between lines, under the 4,096-character limit, losing nothing', () => {
  const body = Array.from({ length: 400 }, (_, i) => `पंक्ति ${i}: मदद करने वाले के लिए पर्चा, line ${i}`).join('\n');
  const parts = W.splitText(body);
  assert.ok(parts.length > 1); assert.ok(parts.every(p => p.length <= 3800));
  assert.equal(parts.join('\n'), body);
});

test('whatsapp: "OTP nahi aata" gets the login answer and the login sheet; a spoken mobile number is never echoed', async () => {
  const F3 = '919800000088'; let k = 0;
  const m3 = m => ({ from: F3, id: `wamid.l.${k++}`, ...m }); const t3 = s => m3({ type: 'text', text: { body: s } });
  await W.handleMessage(t3('hi'), services); out();
  await W.handleMessage(m3({ type: 'interactive', interactive: { button_reply: { id: 'consent_yes' } } }), services); out();
  await W.handleMessage(t3('OTP nahi aata'), services);
  let sent = out().map(x => x.text?.body || '').join('\n');
  assert.match(sent, /आधार सेवा केंद्र/); assert.match(sent, /getting into the UAN portal/); assert.match(sent, /uanepf@epfindia\.gov\.in/);
  await W.handleMessage(t3('mera naya mobile number 98765 43210 hai'), services);
  sent = out().map(x => x.text?.body || '').join('\n');
  assert.doesNotMatch(sent, /98765/); assert.doesNotMatch(sent, /9800000088/);
});
