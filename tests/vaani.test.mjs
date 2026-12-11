import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { createVaani } from '../providers/vaani.mjs';

const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(60, 1)]);
const res = (body, { status = 200, headers = {} } = {}) => new Response(body, { status, headers });

test('VAANI adapter: key header, language passthrough, WAV out, cache flag', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, key: init.headers?.['X-Vaani-Key'], type: init.headers?.['Content-Type'] });
    if (url.includes('/transcribe')) return res(JSON.stringify({ transcript: 'पैसे नहीं आए', language_code: 'hi-IN' }), { headers: { 'content-type': 'application/json' } });
    return res(WAV, { headers: { 'x-vaani-cache': 'hit' } });
  };
  const v = createVaani({ asrUrl: 'http://asr', ttsUrl: 'http://tts/', key: 'k1', fetchImpl });
  const t = await v.transcribe(Buffer.from('x'), 'audio/wav', 'hi-IN');
  assert.equal(t.transcript, 'पैसे नहीं आए'); assert.equal(t.language_code, 'hi-IN');
  assert.match(seen[0].url, /^http:\/\/asr\/transcribe\?lang=hi-IN$/); assert.equal(seen[0].key, 'k1');
  await v.transcribe(Buffer.from('x'), 'audio/wav', 'xx-IN'); assert.match(seen[1].url, /lang=auto$/);
  const s = await v.speak('नमस्ते', 'hi-IN');
  assert.equal(s.codec, 'wav'); assert.equal(s.cached, true); assert.deepEqual(Buffer.from(s.audio, 'base64'), WAV);
  assert.equal(seen[2].url, 'http://tts/speak');
});

test('VAANI adapter: slow voice fails within the budget; unsupported language and unreachable service fail clearly', async () => {
  const slow = createVaani({ ttsUrl: 'http://tts', fetchImpl: (url, init) => new Promise((_, bad) => init.signal.addEventListener('abort', () => bad(Object.assign(new Error('aborted'), { name: 'AbortError' })))) });
  const t0 = Date.now();
  await assert.rejects(slow.speak('एक लंबी लाइन', 'hi-IN', { budgetMs: 150 }), e => e.timedOut === true && e.status === 504);
  assert.ok(Date.now() - t0 < 1500, 'the phone-call budget is respected');
  await assert.rejects(slow.speak('hello', 'bn-IN'), /no DhVaani voice for bn-IN/);
  const down = createVaani({ asrUrl: 'http://asr', fetchImpl: async () => { throw new TypeError('fetch failed'); } });
  await assert.rejects(down.transcribe(Buffer.from('x'), 'audio/wav', 'hi-IN'), e => /not reachable/.test(e.message) && e.status === 502);
  const bad = createVaani({ ttsUrl: 'http://tts', fetchImpl: async () => res(JSON.stringify({ detail: 'Missing or wrong X-Vaani-Key' }), { status: 401 }) });
  await assert.rejects(bad.speak('x', 'hi-IN'), /wrong X-Vaani-Key/);
  assert.throws(() => createVaani({}), /VAANI_URL/);
});

test('server with SPEECH_PROVIDER=vaani: speech goes to VAANI; understanding, translation and documents are off, and say so', async () => {
  const calls = [];
  const fake = createServer((req, r) => {
    let body = []; req.on('data', d => body.push(d)); req.on('end', () => {
      calls.push({ path: req.url, key: req.headers['x-vaani-key'] });
      if (req.url.startsWith('/transcribe')) { r.writeHead(200, { 'Content-Type': 'application/json' }); return r.end(JSON.stringify({ transcript: 'हाँ', language_code: null })); }
      if (req.url === '/speak') { r.writeHead(200, { 'Content-Type': 'audio/wav' }); return r.end(WAV); }
      r.writeHead(404); r.end();
    });
  });
  await new Promise(ok => fake.listen(0, '127.0.0.1', ok));
  const port = await new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const env = { ...process.env, PORT: String(port), SPEECH_PROVIDER: 'vaani', VAANI_URL: `http://127.0.0.1:${fake.address().port}`, VAANI_KEY: 'secret-1', SHESH_OCR: '0' };   // documents: the on-device reader is tested in ocr.test.mjs
  delete env.SHESH_MOCK; delete env.GEMINI_API_KEY;
  const app = spawn(process.execPath, ['server.mjs'], { env, stdio: 'ignore' });
  const B = `http://127.0.0.1:${port}`;
  const post = (p, b, h = { 'Content-Type': 'application/json' }) => fetch(B + p, { method: 'POST', headers: h, body: typeof b === 'string' || Buffer.isBuffer(b) ? b : JSON.stringify(b) });
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(B + '/healthz'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    const caps = await (await fetch(B + '/api/capabilities')).json();
    assert.equal(caps.provider, 'vaani'); assert.equal(caps.configured, true); assert.equal(caps.llmModel, null);
    assert.match(caps.license, /CC-BY-NC/); assert.match(caps.voice, /synthetic/); assert.ok(caps.off.some(x => /translation/.test(x)));
    const sp = await (await post('/api/speak', { text: 'नमस्ते', lang: 'hi-IN' })).json();
    assert.equal(sp.codec, 'wav'); assert.equal(sp.provider, 'VAANI DhVaani');
    const tr = await (await post('/api/transcribe?lang=hi-IN', WAV, { 'Content-Type': 'audio/wav' })).json();
    assert.equal(tr.transcript, 'हाँ'); assert.match(tr.provider, /SraVaani/);
    for (const [p, b] of [['/api/understand', { utterance: 'haan', phase: 'consent' }], ['/api/translate', { text: 'नमस्ते', target: 'te-IN' }], ['/api/read-document', { image: 'data:image/png;base64,AAAA' }]]) {
      const r = await post(p, b); const j = await r.json();
      assert.equal(r.status, 501, p); assert.doesNotMatch(j.error, /credit|quota|limit/i, 'must not look like "credits ran out" to the UI'); assert.equal(j.providerDown, false, 'not a provider outage: the UI must not switch to "credits ran out" mode');
    }
    assert.ok(calls.length >= 2 && calls.every(c => c.key === 'secret-1'), 'every VAANI request carries the shared key');
    assert.ok(!calls.some(c => /understand|translate|chat/.test(c.path)), 'nothing else is sent to VAANI');
  } finally { app.kill(); fake.close(); }
});

test('VAANI adapter: wrong-script output is moved to the caller language (short Hindi replies, any Telugu reply)', async () => {
  const say = t => async () => res(JSON.stringify({ transcript: t, language_code: null }), { headers: { 'content-type': 'application/json' } });
  const hi = createVaani({ asrUrl: 'http://asr', fetchImpl: say('ಸಿಂಡಿಕೇಟ್ ಬ್ಯಾಂಕ್') });
  assert.match((await hi.transcribe(Buffer.from('x'), 'audio/wav', 'auto')).transcript, /^सिंडिकेट/);
  const te = createVaani({ asrUrl: 'http://asr', fetchImpl: say('लक्ष्मीपि') });
  assert.equal((await te.transcribe(Buffer.from('x'), 'audio/wav', 'te-IN')).transcript, 'లక్ష్మీపి');
  // A long Hindi-caller reply is left alone: the caller may really have switched language.
  const long = createVaani({ asrUrl: 'http://asr', fetchImpl: say('ನನ್ನ ಪಿಎಫ್ ಹಣ ಇನ್ನೂ ಬಂದಿಲ್ಲ ಬ್ಯಾಂಕ್') });
  assert.match((await long.transcribe(Buffer.from('x'), 'audio/wav', 'auto')).transcript, /^ನನ್ನ/);
  const ok = createVaani({ asrUrl: 'http://asr', fetchImpl: say('हाँ सही है') });
  assert.equal((await ok.transcribe(Buffer.from('x'), 'audio/wav', 'auto')).transcript, 'हाँ सही है');
});

test('VAANI voice text: every English word Shesh can say in a Hindi/Telugu line (merged banks, claim statuses, Twilio) has a spoken spelling', async () => {
  const { forVaaniVoice, SPOKEN_WORDS } = await import('../providers/vaani-voice-text.mjs');
  const { MERGED_BANKS } = await import('../public/diagnose.js');
  const src = (await import('node:fs')).readFileSync(new URL('../public/meaninglock.js', import.meta.url), 'utf8');
  const statuses = JSON.parse(src.match(/const CLAIM_STATUSES=(\[[^\]]*\])/)[1].replace(/'/g, '"'));
  const words = new Set([...MERGED_BANKS.map(b => b.into), ...statuses, 'Twilio'].flatMap(s => s.match(/[A-Za-z]+/g)));
  for (const w of words) if (!/^[A-Z]{2,6}$/.test(w)) assert.ok(SPOKEN_WORDS[w.toLowerCase()], 'no spoken spelling for ' + w);
  for (const lang of ['hi-IN', 'te-IN', 'kn-IN']) for (const s of [...MERGED_BANKS.map(b => b.into), ...statuses, 'Twilio'])
    assert.doesNotMatch(forVaaniVoice(s, lang), /[A-Za-z]/, `${lang}: ${s}`);
});
