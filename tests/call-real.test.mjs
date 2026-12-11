// The call channel in REAL mode (a Twilio account configured), with Twilio and Upstash faked at the network layer.
// Covers what the fake-Twilio tests cannot: the allowed list, readiness, the signature check, the request that places
// the call, and the recording deletion when transcription fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
Object.assign(process.env, { TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: 'tok-test', TWILIO_FROM: '+15005550006', CALL_PIN: 'desk-pin-2026',
  CALL_ALLOWED_NUMBERS: '+919876543210', PUBLIC_ORIGIN: 'https://shesh.test', SESSION_KEY: 'k', PHONE_SALT: 's',
  UPSTASH_REDIS_REST_URL: 'https://redis.test', UPSTASH_REDIS_REST_TOKEN: 'r' });
delete process.env.CALL_MOCK;

const kv = new Map(); const requests = [];
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url === 'https://redis.test') {
    const [cmd, k, v] = JSON.parse(init.body);
    const result = cmd === 'GET' ? (kv.get(k) ?? null) : cmd === 'SET' ? (kv.set(k, v), 'OK') : (kv.delete(k), 1);
    return new Response(JSON.stringify({ result }));
  }
  requests.push({ url, method: init.method || 'GET', body: init.body ? String(init.body) : '' });
  if (url.endsWith('/Calls.json')) return new Response(JSON.stringify({ sid: 'CAtest' }), { status: 201 });
  if (url.endsWith('.wav')) return new Response(Buffer.from('MOCK:हाँ, सही है'));
  if (init.method === 'DELETE') return new Response(null, { status: 204 });
  return new Response('not found', { status: 404 });
};
const K = await import('../channels/call.mjs');
const services = {
  transcribeAudio: async b => ({ transcript: Buffer.from(b).toString('utf8').replace(/^MOCK:/, ''), language_code: 'hi-IN', language_probability: 0.9 }),
  speakText: async () => ({ audio: 'bXAz', codec: 'mpeg' }), translateText: async t => ({ text: t }), understand: async () => null, providerInfo: () => ({ name: 'Sarvam' }),
};

test('real mode: a number not on the allowed list is refused, and a wrong PIN too', async () => {
  assert.equal(K.callInfo().mock, false);
  assert.equal((await K.startCall({ persona: 'ramesh', to: '9123456789', pin: 'desk-pin-2026' }, services)).status, 403);
  assert.equal((await K.startCall({ persona: 'ramesh', to: '9876543210', pin: 'nope' }, services)).status, 403);
  assert.equal(requests.filter(r => r.url.endsWith('/Calls.json')).length, 0);
});

test('real mode: the call request carries From, To and the call id; Shesh stores only the masked number', async () => {
  const r = await K.startCall({ persona: 'ramesh', to: '98765 43210', pin: 'desk-pin-2026' }, services);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const req = requests.find(x => x.url === 'https://api.twilio.com/2010-04-01/Accounts/ACtest/Calls.json');
  const f = new URLSearchParams(req.body);
  assert.equal(f.get('To'), '+919876543210'); assert.equal(f.get('From'), '+15005550006');
  assert.equal(f.get('Url'), `https://shesh.test/api/call/voice?id=${r.body.id}`);
  assert.doesNotMatch([...kv.values()].join(' '), /9876543210|98765/, 'stored state never holds the number');
  globalThis.__callId = r.body.id;
});

test('real mode: the recording is deleted at /Recordings/{sid}.json, even when transcription fails', async () => {
  const id = globalThis.__callId;
  await K.onVoice(id, services); await K.onConsent(id, { Digits: '1' }, services);
  await K.onTurn(id, { RecordingUrl: 'https://api.twilio.com/2010-04-01/Accounts/ACtest/Recordings/RE1', RecordingSid: 'RE1' }, services);
  assert.ok(requests.some(r => r.method === 'DELETE' && r.url === 'https://api.twilio.com/2010-04-01/Accounts/ACtest/Recordings/RE1.json'));
  const broken = { ...services, transcribeAudio: async () => { throw new Error('provider down'); } };
  await assert.rejects(K.onTurn(id, { RecordingUrl: 'https://api.twilio.com/2010-04-01/Accounts/ACtest/Recordings/RE2', RecordingSid: 'RE2' }, broken));
  assert.ok(requests.some(r => r.method === 'DELETE' && r.url.endsWith('/Recordings/RE2.json')), 'deleted although transcription threw');
  await assert.rejects(K.onTurn(id, { RecordingUrl: 'https://evil.example/rec', RecordingSid: 'RE3' }, services), /Unexpected recording host/);
});

test('real mode: webhook signatures follow Twilio\'s rule (URL + sorted params, HMAC-SHA1 with the auth token); tampering fails', () => {
  const url = 'https://shesh.test/api/call/turn?id=abc'; const params = { RecordingSid: 'RE1', CallSid: 'CA1', RecordingUrl: 'https://api.twilio.com/x' };
  const sig = createHmac('sha1', 'tok-test').update(url + 'CallSidCA1RecordingSidRE1RecordingUrlhttps://api.twilio.com/x').digest('base64');
  assert.equal(K.signatureOk(url, params, sig), true);
  assert.equal(K.signatureOk(url, { ...params, RecordingUrl: 'https://evil.example' }, sig), false);
  assert.equal(K.signatureOk(url.replace('abc', 'xyz'), params, sig), false);
  assert.equal(K.signatureOk(url, params, ''), false);
});

test('real mode: readiness lists what is missing, and a short PIN does not count', () => {
  assert.equal(K.readiness().ok, true);
  const pin = process.env.CALL_PIN; process.env.CALL_PIN = '1234';
  assert.ok(K.readiness().missing.some(m => /CALL_PIN/.test(m))); process.env.CALL_PIN = pin;
  const from = process.env.TWILIO_FROM; delete process.env.TWILIO_FROM;
  assert.ok(K.readiness().missing.includes('TWILIO_FROM')); process.env.TWILIO_FROM = from;
});

test('VAANI on a call: a sentence not ready in time is waited for (filler + redirect), never dropped, then the call goes on', async () => {
  const done = new Set(['एक पल।']); let slow = true;
  const vaani = { ...services, providerInfo: () => ({ provider: 'vaani' }),
    speakText: async t => { if (done.has(t) || !slow) return { audio: 'UklG', codec: 'wav' }; throw Object.assign(new Error('late'), { timedOut: true }); } };
  const r = await K.startCall({ persona: 'ramesh', to: '9876543210', pin: 'desk-pin-2026' }, vaani);
  const first = await K.onVoice(r.body.id, vaani);   // consent prompt: inside <Gather>, so no waiting there
  assert.match(first, /<Gather[^>]*>.*<\/Gather>/s); assert.doesNotMatch(first, /\u0001|Redirect[^<]*more/);
  const v = await K.onConsent(r.body.id, { Digits: '1' }, vaani);
  assert.match(v, /<Play>[^<]*audio[^<]*<\/Play><Redirect method="POST">https:\/\/shesh\.test\/api\/call\/more\?w=[\w-]+<\/Redirect><\/Response>$/);
  assert.doesNotMatch(v, /<Record|\u0001/);                          // listening waits until Shesh has finished speaking
  const w = v.match(/more\?w=([\w-]+)/)[1];
  slow = false;
  const more = await K.onMore(w, vaani);
  assert.match(more, /<Play>.*<Record action="https:\/\/shesh\.test\/api\/call\/turn\?id=/s);
  assert.doesNotMatch(more, /Polly|\u0001/);
  assert.match(await K.onMore(w, vaani), /<Hangup\/>/);             // a used wait token is gone
});

test('VAANI on a call: after three waits Twilio\'s own voice reads the rest and the call still listens', async () => {
  const vaani = { ...services, providerInfo: () => ({ provider: 'vaani' }),
    speakText: async () => { throw Object.assign(new Error('late'), { timedOut: true }); } };
  const r = await K.startCall({ persona: 'ramesh', to: '9876543210', pin: 'desk-pin-2026' }, vaani);
  await K.onVoice(r.body.id, vaani);
  let x = await K.onConsent(r.body.id, { Digits: '1' }, vaani), rounds = 0;
  assert.match(x, /<Pause length="1"\/><Redirect/);                    // filler not ready either: a pause
  while (/more\?w=/.test(x) && rounds < 5) { x = await K.onMore(x.match(/more\?w=([\w-]+)/)[1], vaani); rounds++; }
  assert.equal(rounds, 3); assert.match(x, /<Say language="hi-IN" voice="Polly.Aditi">.*<Record/s);
});
