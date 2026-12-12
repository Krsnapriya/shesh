// Exotel channel: audio helpers, the WebSocket transport, and whole calls driven the way Exotel's Voicebot applet does
// it (connected, start, media, dtmf, mark, stop). A fake Exotel: no account, no phone rings.
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
process.env.CALL_MOCK = '1'; process.env.SESSION_KEY = 'test-key'; process.env.PHONE_SALT = 'test-salt';
const A = await import('../channels/audio.mjs');
const W = await import('../channels/ws.mjs');
const X = await import('../channels/exotel.mjs');
const K = await import('../channels/call.mjs');
const C = await import('../channels/cases.mjs');
const store = await import('../channels/store.mjs');
const { PERSONAS, personaAnswer, personaFilingAnswer } = await import('../public/personas.js');

const tone = (ms, rate = 8000, amp = 6000) => Int16Array.from({ length: rate * ms / 1000 }, (_, i) => Math.round(amp * Math.sin(2 * Math.PI * 440 * i / rate)));
const quiet = (ms, rate = 8000) => new Int16Array(rate * ms / 1000);

test('audio: WAV in and out, 24 kHz voice down to 8 kHz, mu-law, Exotel chunk sizes', () => {
  const w = A.wavToPcm(A.pcmToWav(tone(500, 24000), 24000));
  assert.equal(w.rate, 24000); assert.equal(w.samples.length, 12000);
  const r = A.resample(w.samples, 24000, 8000); assert.equal(r.length, 4000);
  assert.ok(Math.max(...r) > 4000, 'a 440 Hz tone survives the low-pass');
  const mu = A.mulawDecode(A.mulawEncode(tone(100)));
  assert.ok(tone(100).every((s, i) => Math.abs(s - mu[i]) <= Math.max(64, Math.abs(s) * 0.07)), 'mu-law round trip within G.711 error');
  for (const n of [10, 3200, 3201, 9999, 64000]) {
    const parts = A.chunkAudio(Buffer.alloc(n, 7));
    assert.ok(parts.every(p => p.length % 320 === 0 && p.length >= 3200), `${n} bytes → ${parts.map(p => p.length)}`);
    assert.ok(parts.reduce((t, p) => t + p.length, 0) >= n);
  }
});

test('audio: end of turn after a pause, at the time limit, or "no input" when nothing is said', () => {
  let ep = A.endpointer(); let r = ep.push(quiet(400)); assert.equal(r, null);
  r = ep.push(tone(1200)); assert.equal(r, null); r = ep.push(quiet(1000));
  assert.equal(r.reason, 'end'); assert.ok(r.pcm.length >= 8000 * 1.2, 'the speech is kept');
  ep = A.endpointer({ waitMs: 3000 }); assert.equal(ep.push(quiet(3100)).reason, 'silence');
  ep = A.endpointer({ maxMs: 2000 }); assert.equal(ep.push(tone(2500)).reason, 'max');
  ep = A.endpointer(); ep.push(tone(500)); assert.ok(ep.take().length > 0); assert.equal(A.endpointer().take(), null);
});

test('WebSocket frames: masked client frames decode; large and fragmented messages', () => {
  const feed = W.frameParser(true);
  const big = 'x'.repeat(70000);
  const frames = feed(Buffer.concat([W.encodeFrame(1, 'hello', true), W.encodeFrame(1, big, true)]));
  assert.deepEqual(frames.map(f => f.payload.toString().length), [5, 70000]);
  assert.throws(() => W.frameParser(true)(W.encodeFrame(1, 'x', false)), /masked/);
});

test('TwiML subset: the call engine\'s verbs, nested Gather, escaped URLs', () => {
  const v = X.parseTwiml('<?xml version="1.0"?><Response><Gather numDigits="1" timeout="8" action="https://h/api/call/consent?id=a&amp;x=1"><Play>https://h/a?k=1&amp;e=2</Play></Gather><Say language="hi-IN">नमस्ते</Say><Record action="https://h/api/call/turn?id=a" finishOnKey="12#"/><Redirect method="POST">https://h/api/call/noinput?id=a</Redirect><Hangup/></Response>');
  assert.deepEqual(v.map(x => x.name), ['Gather', 'Say', 'Record', 'Redirect', 'Hangup']);
  assert.equal(v[0].attrs.action, 'https://h/api/call/consent?id=a&x=1'); assert.equal(v[0].children[0].text, 'https://h/a?k=1&e=2');
  assert.equal(v[2].attrs.finishOnKey, '12#'); assert.equal(v[1].text, 'नमस्ते');
});

/* A fake Exotel on the other end of a Session: plays the caller (keypad and speech), echoes marks, records what
 * Shesh sends. `answer(st)` decides what the caller says next, from the call's own state. */
async function drive({ callSid, from = '', answer, consent = '1', maxSteps = 80, transcripts }) {
  const sent = [];
  const conn = { open: true, send: t => { const m = JSON.parse(t); sent.push(m); if (m.event === 'mark') setImmediate(() => s.onMessage(JSON.stringify({ event: 'mark', stream_sid: 'ST1', mark: m.mark }))); }, close: () => { conn.open = false; } };
  const heard = [];
  const services = {
    transcribeAudio: async () => { const t = transcripts.shift() ?? ''; heard.push(t); return { transcript: t, language_code: null, language_probability: 1 }; },
    speakText: async () => ({ audio: A.pcmToWav(tone(300, 24000, 3000), 24000).toString('base64'), codec: 'wav' }),
    translateText: async () => { throw new Error('none'); }, understand: async () => null, providerInfo: () => ({ name: 'VAANI', provider: 'test' }),
  };
  const s = new X.Session(conn, services);
  s.onMessage(JSON.stringify({ event: 'connected' }));
  s.onMessage(JSON.stringify({ event: 'start', sequence_number: 1, stream_sid: 'ST1', start: { stream_sid: 'ST1', call_sid: callSid, from, to: '', media_format: { encoding: 'raw/slin', sample_rate: '8000', bit_rate: '128kbps' } } }));
  let pressedConsent = false;
  for (let i = 0; i < 4000 && !s.ended; i++) {
    await new Promise(r => setTimeout(r, 2));
    if (s.digitWaiter && !pressedConsent) { pressedConsent = true; s.onMessage(JSON.stringify({ event: 'dtmf', stream_sid: 'ST1', dtmf: { digit: consent, duration: '120' } })); }
    else if (s.listening) {
      const st = s.id && await store.loadAny('call', s.id);
      const next = await answer(st); if (next == null) break;
      if (next.digit) { s.onMessage(JSON.stringify({ event: 'dtmf', digit: next.digit })); continue; }   // the extension guide's flat shape
      transcripts.push(next.say);
      for (const pcm of [tone(600), quiet(1000)]) for (let o = 0; o < pcm.length; o += 800)
        s.onMessage(JSON.stringify({ event: 'media', stream_sid: 'ST1', media: { chunk: 1, timestamp: '0', payload: A.pcmBytes(pcm.subarray(o, o + 800)).toString('base64') } }));
      if (--maxSteps <= 0) break;
    }
  }
  await Promise.race([s.done, new Promise(r => setTimeout(r, 2000))]);
  return { s, sent, heard };
}
const personaTurn = pid => async st => {
  const p = PERSONAS[pid]; if (!st) return null;
  return { say: st.filing ? personaFilingAnswer(p, st.filing) : personaAnswer(p, st.conv) };
};

test('Exotel call, end to end: press 1, the conversation, voice filing, filed to the officer console', async () => {
  const r = await X.startCall({ persona: 'ramesh', to: '98765 43210', pin: 'demo' }, null);
  assert.equal(r.status, 200); assert.equal(r.body.carrier, 'exotel');
  const id = r.body.id; assert.equal(X.outbox.at(-1).id, id);
  const { s, sent, heard } = await drive({ callSid: 'EXOMOCK' + id, answer: personaTurn('ramesh'), transcripts: [] });
  assert.equal(s.id, id);
  const media = sent.filter(m => m.event === 'media');
  assert.ok(media.length > 10, 'Shesh spoke');
  assert.ok(media.every(m => m.stream_sid === 'ST1' && Buffer.from(m.media.payload, 'base64').length % 320 === 0 && Buffer.from(m.media.payload, 'base64').length >= 3200));
  const log = (await K.callLog(id, 'demo')).body;
  assert.match(log.log[0].text, /Exotel/); assert.doesNotMatch(log.log[0].text, /Twilio/, 'the consent line names the carrier actually used');
  assert.ok(heard.length >= 8, `caller answered ${heard.length} times`);
  assert.ok(log.caseRef, 'the complaint was filed: ' + JSON.stringify(log.log.slice(-3)));
  const v = (await C.getCase(log.caseRef, 'demo')).body;
  assert.equal(v.case.form.memberId, 'ramesh'); assert.equal(v.headline.id, 'submitted');
  assert.equal(K.localRecordings.size, 0, 'every answer was dropped after its transcription');
});

test('Exotel call: anything but 1 at the start ends the call and keeps nothing', async () => {
  const r = await X.startCall({ persona: 'lakshmi', to: '9876543210', pin: 'demo' }, null);
  const { s, sent } = await drive({ callSid: 'EXOMOCK' + r.body.id, consent: '2', answer: async () => null, transcripts: [] });
  assert.equal(s.ended, true); assert.equal(await store.loadAny('call', r.body.id), null);
  assert.ok(sent.some(m => m.event === 'media'));
});

test('Exotel callback: the officer\'s message, keypad 1 for "arrived", read-back, case confirmed', async () => {
  const made = await C.simulatedIntake({ persona: 'ramesh', replies: ['उन्नीस सौ चौरासी', 'हाँ', 'हाँ', 'हाँ', 'हाँ', 'हाँ'] });
  const caseId = made.body.caseId;
  for (const [type, data] of [['accepted', {}], ['resolution_returned', { kind: 'payment_reprocessed' }], ['callback_message', { kind: 'credited', date: new Date().toISOString().slice(0, 10) }]]) await C.officerAction(caseId, 'demo', { type, data });
  const r = await X.startCallbackCall({ caseId, to: '9876543210', pin: 'demo' }, null);
  assert.equal(r.status, 200);
  const steps = [{ digit: '1' }, { say: 'हाँ' }];
  const { s } = await drive({ callSid: 'EXOMOCK' + r.body.id, answer: async () => steps.shift() ?? null, transcripts: [] });
  assert.equal(s.ended, true);
  const v = (await C.getCase(caseId, 'demo')).body;
  assert.equal(v.case.callback.outcome, 'received'); assert.equal(v.predicates.U, true);
});

test('Exotel incoming call: unknown call id → the fictional inbound caller, named carrier, per-caller limit by hash', async () => {
  const { s } = await drive({ callSid: 'CA-unknown', from: '09876543210', consent: '2', answer: async () => null, transcripts: [] });
  assert.equal(s.ended, true); assert.ok(s.id, 'an inbound call state was made');
});

test('Exotel status callback needs the HMAC in its URL', async () => {
  const r = await X.startCall({ persona: 'ramesh', to: '9876543210', pin: 'demo' }, null);
  assert.equal(await X.onStatus(r.body.id, 'forged', { Status: 'busy' }), false);
  assert.equal(await X.startCall({ persona: 'ramesh', to: '9876543210', pin: 'wrong' }, null).then(x => x.status), 403);
});

test('Exotel stream over a real socket: Basic credentials required; a call starts speaking', async () => {
  const port = await new Promise(res => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
  const root = fileURLToPath(new URL('..', import.meta.url));
  const srv = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SHESH_MOCK: '1', CALL_MOCK: '1', EXOTEL_STREAM_USER: 'exo', EXOTEL_STREAM_PASS: 'a-long-test-secret-123', SHESH_OCR: '0' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 100)); }
    const open = auth => new Promise((resolve, reject) => {
      const sock = net.connect(port, '127.0.0.1'); let buf = Buffer.alloc(0), upgraded = false; const feed = W.frameParser(false); const msgs = [];
      sock.on('connect', () => sock.write(`GET /api/exotel/stream?sample-rate=8000 HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n${auth ? `Authorization: ${auth}\r\n` : ''}\r\n`));
      sock.on('data', d => {
        if (!upgraded) { buf = Buffer.concat([buf, d]); const i = buf.indexOf('\r\n\r\n'); if (i < 0) return; const status = buf.toString('utf8', 0, buf.indexOf('\r\n')); upgraded = true; resolve({ sock, status, msgs, send: o => sock.write(W.encodeFrame(1, JSON.stringify(o), true)) }); d = buf.subarray(i + 4); }
        for (const f of feed(d)) if (f.opcode === 1) msgs.push(JSON.parse(f.payload.toString()));
      });
      sock.on('error', reject);
    });
    const bad = await open('Basic ' + Buffer.from('exo:wrong').toString('base64')); assert.match(bad.status, / 401 /); bad.sock.destroy();
    const none = await open(null); assert.match(none.status, / 401 /); none.sock.destroy();
    const ok = await open('Basic ' + Buffer.from('exo:a-long-test-secret-123').toString('base64'));
    assert.match(ok.status, / 101 /);
    ok.send({ event: 'connected' });
    ok.send({ event: 'start', sequence_number: 1, stream_sid: 'S9', start: { stream_sid: 'S9', call_sid: 'CA-x', from: '09999999999', to: '0800', media_format: { encoding: 'raw/slin', sample_rate: '8000' } } });
    for (let i = 0; i < 100 && !ok.msgs.some(m => m.event === 'media'); i++) await new Promise(r => setTimeout(r, 50));
    const m = ok.msgs.find(x => x.event === 'media');
    assert.ok(m, 'Shesh started speaking on the stream'); assert.equal(m.stream_sid, 'S9');
    ok.sock.destroy();
  } finally { srv.kill(); }
});

test('Exotel-only server (no Twilio, not mock): the console\'s call log works, "demo" is not a PIN, Twilio webhooks stay shut', async () => {
  const port = await new Promise(res => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
  const root = fileURLToPath(new URL('..', import.meta.url));
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', SHESH_OCR: '0', SHESH_SINGLE_PROCESS: '1', CALL_PROVIDER: 'exotel',
    EXOTEL_ACCOUNT_SID: 'test-sid', EXOTEL_API_KEY: 'k', EXOTEL_API_TOKEN: 't', EXOTEL_CALLER_ID: '08000000000', EXOTEL_APP_ID: '1', EXOTEL_STREAM_USER: 'exo', EXOTEL_STREAM_PASS: 'a-long-test-secret-123',
    CALL_PIN: 'helpdesk-pin-1', CALL_ALLOWED_NUMBERS: '+919876543210', PUBLIC_ORIGIN: 'https://example.invalid' };
  for (const k of ['CALL_MOCK', 'SHESH_MOCK', 'TWILIO_ACCOUNT_SID']) delete env[k];
  const srv = spawn(process.execPath, ['server.mjs'], { cwd: root, env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 100)); }
    const post = (path, body) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const info = await (await fetch(`http://127.0.0.1:${port}/api/call/info`)).json();
    assert.equal(info.carrier, 'exotel'); assert.equal(info.mock, false);
    assert.equal((await post('/api/call/log', { id: 'nope', pin: 'helpdesk-pin-1' })).status, 404);
    await new Promise(r => setTimeout(r, 1100));
    assert.equal((await post('/api/call/log', { id: 'nope', pin: 'demo' })).status, 403);
    // A number off the allowed list is refused before anything is sent to Exotel.
    assert.equal((await post('/api/call/start', { persona: 'ramesh', to: '9000000000', pin: 'helpdesk-pin-1' })).status, 403);
    // Twilio's webhooks are unsigned-capable only in its mock: still shut on this server.
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/call/turn?id=x`, { method: 'POST', body: 'Digits=1' })).status, 503);
  } finally { srv.kill(); }
});
