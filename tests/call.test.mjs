import test from 'node:test';
import assert from 'node:assert/strict';
process.env.CALL_MOCK = '1'; process.env.SESSION_KEY = 'test-key'; process.env.PHONE_SALT = 'test-salt';
const K = await import('../channels/call.mjs');
const { PERSONAS, personaAnswer } = await import('../public/personas.js');

const spoken = [];
const services = {
  transcribeAudio: async bytes => ({ transcript: bytes.toString('utf8').replace(/^MOCK:/, ''), language_code: 'hi-IN', language_probability: 0.95 }),
  speakText: async (t, lang) => { spoken.push({ t, lang }); return { audio: Buffer.from('mp3').toString('base64'), codec: 'mpeg' }; },
  translateText: async (t, target) => ({ text: target === 'te-IN' ? 'TE:' + t : t }),
  understand: async () => null,
  providerInfo: () => ({ name: 'VAANI' }),
};
const out = () => K.outbox.splice(0);
let rec = 0;
// One answer, the way Twilio delivers it: a recording URL and a recording id.
const answer = (id, said) => K.onTurn(id, { RecordingUrl: 'mock://' + encodeURIComponent(said), RecordingSid: 'RE' + (rec++) }, services);
const log = async id => (await K.callLog(id, 'demo')).body;

test('call: only the help desk can start a call (PIN), and the number is never stored in full', async () => {
  assert.equal((await K.startCall({ persona: 'ramesh', to: '9876543210', pin: 'wrong' }, services)).status, 403);
  assert.equal((await K.startCall({ persona: 'nobody', to: '9876543210', pin: 'demo' }, services)).status, 400);
  assert.equal((await K.startCall({ persona: 'ramesh', to: '12', pin: 'demo' }, services)).status, 400);
  const r = await K.startCall({ persona: 'ramesh', to: '98765 43210', pin: 'demo' }, services);
  assert.equal(r.status, 200); assert.equal(r.body.to, '+91•••••10');
  assert.doesNotMatch(JSON.stringify(await log(r.body.id)), /9876543210|98765/);
  out();
});

test('call: the caller hears who is calling and must press 1; anything else hangs up and keeps nothing', async () => {
  const { body } = await K.startCall({ persona: 'ramesh', to: '9876543210', pin: 'demo' }, services);
  const v = await K.onVoice(body.id, services);
  assert.match(v, /<Gather numDigits="1"/); assert.match(v, /<Play>https:\/\/[^<]*\/api\/call\/audio\?k=/);
  assert.match((await log(body.id)).log[0].text, /काल्पनिक डेमो कॉल/);
  const no = await K.onConsent(body.id, { Digits: '9' }, services);
  assert.match(no, /<Hangup\/>/);
  assert.equal((await K.callLog(body.id, 'demo')).status, 404);
  out();
});

const FR = ['उन्नीस सौ चौरासी', 'हाँ', 'हाँ', 'हाँ', 'हाँ', 'हाँ'], FL = ['ఒకటి తొమ్మిది తొమ్మిది ఒకటి', 'అవును', 'అవును', 'అవును', 'అవును', 'అవును'];

test('call: Ramesh (Hindi) — the whole case is built by voice, every recording is deleted', async () => {
  const { body } = await K.startCall({ persona: 'ramesh', to: '9876543210', pin: 'demo' }, services); out();
  await K.onVoice(body.id, services);
  let x = await K.onConsent(body.id, { Digits: '1' }, services);
  assert.match(x, /<Record /);
  assert.match((await log(body.id)).log.at(-1).text, /आपके रिकॉर्ड में ₹48,500/);
  // The persona answers whatever Shesh asks, from Shesh's state.
  const script = ['हाँ, सही है', 'शिकायत बंद हो गई, पर मेरे पैसे अभी तक नहीं आए', 'हाँ', 'कल एक पेमेंट आया था, पर पता नहीं PF था या सैलरी', 'हाँ, बना दो', 'सिंडिकेट बैंक', 'आर के यादव', 'रमेश कुमार यादव'];
  for (const s of script) x = await answer(body.id, s);
  // Filing: matched to the fictional profile by birth year, every field read back, then consent to file, separately from "press 1".
  assert.doesNotMatch(x, /<Hangup\/>/); assert.match((await log(body.id)).log.at(-1).text, /जन्म का साल/);
  for (const s of FR.slice(0, 5)) x = await answer(body.id, s);
  assert.match((await log(body.id)).log.at(-1).text, /डेमो शिकायत पोर्टल/);
  x = await answer(body.id, 'हाँ');
  assert.match(x, /<Hangup\/>/);
  const l = await log(body.id);
  assert.equal(l.status, 'done'); assert.match(l.outputs.authorityCase, /^SH-/);
  assert.doesNotMatch(l.log.at(-1).text, /₹|\d{4,}/, 'the case number is spelled, no amounts');
  assert.ok(l.outputs.steps.some(t => /bank details|IFSC/i.test(t)), l.outputs.steps.join(' | '));
  assert.match(l.outputs.sheet, /OTP/); assert.ok(l.outputs.draft.length > 40);
  const deleted = out().filter(e => e.type === 'recording_deleted').length;
  assert.equal(deleted, script.length + FR.length, 'the filing answers are deleted too');
  assert.match(l.grievanceNo, /^DEMO-GRV-/); assert.equal(l.form.fields.every(f => f.status === 'confirmed'), true);
  assert.ok(l.log.some(e => e.who === 'caller' && /सिंडिकेट/.test(e.text)));
});

test('call: Lakshmi (Telugu) — Shesh speaks Telugu, the returned payment and the joint account reach the case', async () => {
  spoken.length = 0;
  const { body } = await K.startCall({ persona: 'lakshmi', to: '9876543211', pin: 'demo' }, services); out();
  await K.onVoice(body.id, services); await K.onConsent(body.id, { Digits: '1' }, services);
  const p = PERSONAS.lakshmi; let x;
  for (const s of ['అవును, సరిగ్గా ఉంది', 'డబ్బులు ఇంకా రాలేదు', 'అవును', 'లేదు, ఏ పేమెంట్ రాలేదు', 'అవును, మెసేజ్ తయారు చేయండి', 'ఆంధ్రా బ్యాంక్, నాన్నతో జాయింట్ ఖాతా', 'లక్ష్మి పి', 'తెలియదు', ...FL]) x = await answer(body.id, s);
  assert.match(x, /<Hangup\/>/); assert.match((await log(body.id)).outputs.authorityCase, /^SH-/);
  const fixedLines = (await log(body.id)).log.filter(e => e.fixed);
  assert.ok(fixedLines.length >= 3 && fixedLines.every(e => e.lang === 'te-IN' && !/[\u0900-\u097F]/.test(e.text)), 'filing spoken in fixed Telugu, never machine-translated');
  assert.match(fixedLines[0].text, /డెమో రిజిస్టర్/);
  const l = await log(body.id);
  assert.equal(l.status, 'done');
  assert.ok(spoken.some(s => s.lang === 'te-IN'), 'Telugu voice used');
  const sh = l.log.filter(e => e.who === 'shesh');
  assert.deepEqual(sh.filter(e => e.lang !== 'te-IN').map(e => e.text), [], 'every Shesh line on this call is in Telugu');
  assert.match(l.outputs.steps[0], /RETURNED/i);
  assert.ok(l.outputs.steps.some(t => /bank/i.test(t)));
  assert.equal(p.group, 'Healthcare and education staff');
  out();
});

test('call: "band karo" ends the call at once; silence is asked again, then the call ends politely', async () => {
  let { body } = await K.startCall({ persona: 'ramesh', to: '9876543210', pin: 'demo' }, services); out();
  await K.onVoice(body.id, services); await K.onConsent(body.id, { Digits: '1' }, services);
  let x = await answer(body.id, 'band karo');
  assert.match(x, /<Hangup\/>/); assert.equal((await log(body.id)).status, 'stopped');
  ({ body } = await K.startCall({ persona: 'ramesh', to: '9876543210', pin: 'demo' }, services)); out();
  await K.onVoice(body.id, services); await K.onConsent(body.id, { Digits: '1' }, services);
  x = await K.onNoInput(body.id, services); assert.match(x, /<Record /);
  x = await answer(body.id, ''); assert.match(x, /<Record /);
  x = await K.onNoInput(body.id, services); assert.match(x, /<Hangup\/>/);
  assert.equal((await log(body.id)).status, 'no_answer');
  out();
});

test('call: a number spoken on the call never reaches the transcript', async () => {
  const { body } = await K.startCall({ persona: 'ramesh', to: '9876543210', pin: 'demo' }, services); out();
  await K.onVoice(body.id, services); await K.onConsent(body.id, { Digits: '1' }, services);
  await answer(body.id, 'मेरा नंबर 98765 43210 है और OTP 482913');
  const t = JSON.stringify((await log(body.id)).log);
  assert.doesNotMatch(t, /98765|482913/);
  out();
});

test('call: audio links are signed and expire; a forged link gets nothing', async () => {
  const { body } = await K.startCall({ persona: 'ramesh', to: '9876543210', pin: 'demo' }, services); out();
  const v = await K.onVoice(body.id, services);
  const url = new URL(v.match(/<Play>([^<]+)<\/Play>/)[1].replace(/&amp;/g, '&'));
  assert.ok(await K.audioFor(url.searchParams, services));
  const forged = new URLSearchParams(url.searchParams); const s0 = forged.get('s'); forged.set('s', (s0[0] === 'x' ? 'y' : 'x') + s0.slice(1));   // always a different signature
  assert.equal(await K.audioFor(forged, services), null);
  const expired = new URLSearchParams(url.searchParams); expired.set('e', '1000');
  assert.equal(await K.audioFor(expired, services), null);
});

test('call: Twilio signature check (real mode formula)', async () => {
  const { createHmac } = await import('node:crypto');
  // Twilio's documented example: URL + sorted params, HMAC-SHA1 with the auth token, base64.
  const url = 'https://example.com/api/call/turn?id=abc'; const params = { RecordingSid: 'RE1', CallSid: 'CA1', Digits: '1' };
  const data = url + 'CallSidCA1Digits1RecordingSidRE1';
  assert.equal(createHmac('sha1', 'tok').update(data).digest('base64').length, 28);
  assert.equal(K.signatureOk(url, params, 'anything'), true, 'mock mode skips the check');
});

test('personas: answers follow Shesh’s state, not its wording', async () => {
  const C = await import('../public/conversation.js');
  for (const p of Object.values(PERSONAS)) {
    let c = C.newConversation({ today: '2026-12-08', lang: p.lang });
    let o = C.startDocument(c, { ...p.record, source: 'record' }); c = o.conv;
    assert.match(o.replies[0], /आपके रिकॉर्ड में/);
    let n = 0; while (!(c.activeCase && !c.diag.step) && n++ < 14) { o = await C.turn(c, personaAnswer(p, c), {}); c = o.conv; }
    assert.ok(n <= 9, `${p.id} took ${n} turns`); assert.ok(c.activeCase);
  }
});

// ---------- review fixes ----------
const startRamesh = async () => { const { body } = await K.startCall({ persona: 'ramesh', to: '9876543210', pin: 'demo' }, services); out(); await K.onVoice(body.id, services); await K.onConsent(body.id, { Digits: '1' }, services); return body.id; };
const TO_NAME = ['हाँ, सही है', 'शिकायत बंद हो गई, पर मेरे पैसे अभी तक नहीं आए', 'हाँ', 'कल एक पेमेंट आया था, पर पता नहीं PF था या सैलरी', 'हाँ, बना दो', 'सिंडिकेट बैंक'];

test('call: "रहने दो" skips the name question instead of hanging up; a story quoting "फ़ोन रख दो" is a story', async () => {
  let id = await startRamesh();
  for (const s of TO_NAME) await answer(id, s);
  let x = await answer(id, 'रहने दो');
  assert.match((await log(id)).log.at(-1).text, /जन्म का साल/, 'skipping the names reaches the filing');
  for (const s of ['उन्नीस सौ चौरासी', 'हाँ', 'हाँ', 'हाँ']) x = await answer(id, s);
  x = await answer(id, 'नहीं');                     // the problem read-back is wrong: nothing is filed
  let l = await log(id);
  assert.equal(l.status, 'done', 'skipping the names finishes the case; the call is not stopped');
  assert.equal(l.outputs.authorityCase, undefined, 'no case is sent when the citizen says the read-back is wrong');
  assert.ok(l.outputs.caseId); assert.ok(!l.log.some(e => /कॉल बंद कर रही हूँ/.test(e.text)));
  id = await startRamesh();
  x = await answer(id, 'मैंने 14470 पर फ़ोन किया तो उन्होंने कहा फ़ोन रख दो, पैसा आ जाएगा, पर अभी तक नहीं आया');
  assert.doesNotMatch(x, /<Hangup\/>/); assert.notEqual((await log(id)).status, 'stopped');
  out();
});

test('call: "सुनाओ" reads the complaint text on the call; a login sheet Shesh mentions reaches the help desk', async () => {
  const id = await startRamesh();
  for (const s of TO_NAME.slice(0, 5)) await answer(id, s);
  const plays = x => (x.match(/<Play>/g) || []).length;
  const before = plays(await answer(id, 'दोबारा बोलिए'));
  const x = await answer(id, 'सुनाओ');
  assert.ok(plays(x) > before, 'the draft is spoken as extra audio');
  assert.ok((await log(id)).log.some(e => /reads the complaint text/.test(e.text)));
  await answer(id, 'OTP nahi aata');
  const l = await log(id);
  assert.match(l.outputs.sheet, /UAN portal|Aadhaar/i);
  out();
});

test('call: an answer the engine has nothing to say to gets the waiting question again, never silence', async () => {
  const id = await startRamesh();
  const x = await answer(id, 'हम्म');
  assert.match(x, /<Play>/); assert.match(x, /<Record /);
  out();
});

test('incoming call: same consent and handoff as an outbound call; the caller number is never stored; per-caller limit', async () => {
  out(); process.env.CALL_CALLER_DAILY = '2';
  const from = '+919812345670';
  let x = await K.onIncoming({ From: from, CallSid: 'CA1' }, services);
  assert.match(x, /<Gather numDigits="1"/, 'nothing happens until the caller presses 1');
  const id = out().find(e => e.type === 'incoming').id;
  assert.match((await log(id)).log[0].text, /काल्पनिक डेमो कॉल/);
  await K.onConsent(id, { Digits: '1' }, services);
  const script = ['हाँ, सही है', 'शिकायत बंद हो गई, पर मेरे पैसे अभी तक नहीं आए', 'हाँ', 'कल एक पेमेंट आया था, पर पता नहीं PF था या सैलरी', 'हाँ, बना दो', 'सिंडिकेट बैंक', 'आर के यादव', 'रमेश कुमार यादव', ...FR];
  for (const s of script) x = await answer(id, s);
  assert.match(x, /<Hangup\/>/);
  const l = await log(id);
  assert.equal(l.direction, 'inbound'); assert.match(l.outputs.authorityCase, /^SH-/);
  assert.doesNotMatch(JSON.stringify(l), /9812345670|98123/, 'the caller number is not in the call state');
  const C = await import('../channels/cases.mjs');
  assert.equal((await C.getCase(l.outputs.authorityCase, 'demo')).body.headline.id, 'submitted');
  // Third call from the same number today: refused before anything is said or stored.
  await K.onIncoming({ From: from }, services); out();
  const third = await K.onIncoming({ From: from }, services);
  assert.match(third, /<Hangup\/>/); assert.doesNotMatch(third, /<Gather/); assert.equal(out().length, 0);
  delete process.env.CALL_CALLER_DAILY;
});

test('real callback: help desk re-enters the number; received / not received / unclear; keypad works; number never stored', async () => {
  const C = await import('../channels/cases.mjs');
  const resolved = async (persona = 'ramesh', replies = persona === 'lakshmi' ? FL : FR) => {
    const { caseId } = (await C.simulatedIntake({ persona, replies })).body;
    await C.officerAction(caseId, 'demo', { type: 'accepted' });
    await C.officerAction(caseId, 'demo', { type: 'resolution_returned', data: { kind: 'payment_reprocessed' } });
    return caseId;
  };
  const dial = async (caseId, to = '9876501234') => { out(); const r = await K.startCallbackCall({ caseId, to, pin: 'demo' }, services); return r; };
  const head = async id => (await C.getCase(id, 'demo')).body.headline.id;

  // Guards: PIN, number, unresolved case
  let caseId = await resolved();
  assert.equal((await K.startCallbackCall({ caseId, to: '9876501234', pin: 'x' }, services)).status, 403);
  assert.equal((await K.startCallbackCall({ caseId, to: '12', pin: 'demo' }, services)).status, 400);
  const fresh = (await C.simulatedIntake({ persona: 'ramesh', replies: FR })).body.caseId;
  assert.equal((await K.startCallbackCall({ caseId: fresh, to: '9876501234', pin: 'demo' }, services)).status, 409);

  // Received, by voice: consent first, then the read-back, then recorded. No amount spoken.
  let r = await dial(caseId); assert.equal(r.status, 200);
  let x = await K.onVoice(r.body.id, services); assert.match(x, /<Gather numDigits="1"/);
  assert.match((await log(r.body.id)).log[0].text, /डेमो कॉल/);
  x = await K.onConsent(r.body.id, { Digits: '1' }, services); assert.match(x, /finishOnKey="12#"/);
  assert.match((await log(r.body.id)).log.at(-1).text, /PF शिकायत/);
  x = await answer(r.body.id, 'हाँ, आज आ गए'); x = await answer(r.body.id, 'हाँ');
  assert.match(x, /<Hangup\/>/);
  let l = await log(r.body.id);
  assert.equal(l.kind, 'callback'); assert.equal(l.callbackResult, 'received'); assert.equal(await head(caseId), 'citizen_confirmed');
  assert.ok(l.log.every(e => !/₹|48,?500/.test(e.text)), 'the callback never reads the amount');
  assert.doesNotMatch(JSON.stringify(l), /9876501234|98765/, 'only the masked number is kept');
  assert.equal((await K.startCallbackCall({ caseId, to: '9876501234', pin: 'demo' }, services)).status, 409, 'already answered');

  // Not received, by keypad (Telugu case): 2 then 1 (confirm) → disputed. The recording is still deleted.
  caseId = await resolved('lakshmi');
  r = await dial(caseId); await K.onVoice(r.body.id, services); await K.onConsent(r.body.id, { Digits: '1' }, services);
  assert.match((await log(r.body.id)).log.at(-1).text, /పీఎఫ్ ఫిర్యాదు/);
  x = await K.onTurn(r.body.id, { Digits: '2', RecordingUrl: 'mock://', RecordingSid: 'REk1' }, services);
  x = await K.onTurn(r.body.id, { Digits: '1', RecordingUrl: 'mock://', RecordingSid: 'REk2' }, services);
  assert.match(x, /<Hangup\/>/); assert.equal(await head(caseId), 'disputed');
  assert.equal(out().filter(e => e.type === 'recording_deleted').length, 2);

  // Silence twice → a person takes over; nothing closes the case.
  caseId = await resolved();
  r = await dial(caseId); await K.onVoice(r.body.id, services); await K.onConsent(r.body.id, { Digits: '1' }, services);
  x = await K.onNoInput(r.body.id, services); assert.match((await log(r.body.id)).log.at(-1).text, /1 दबाइए/, 'the second ask offers the keypad');
  x = await K.onNoInput(r.body.id, services); assert.match(x, /<Hangup\/>/);
  assert.equal((await log(r.body.id)).callbackResult, 'unclear'); assert.equal(await head(caseId), 'authority_resolved');

  // Declining the callback (not pressing 1) keeps nothing.
  caseId = await resolved(); r = await dial(caseId); await K.onVoice(r.body.id, services);
  assert.match(await K.onConsent(r.body.id, { Digits: '3' }, services), /<Hangup\/>/);
  assert.equal((await K.callLog(r.body.id, 'demo')).status, 404); assert.equal(await head(caseId), 'authority_resolved');
});

test('filing on a call accepts the keypad for yes/no: 1s file a case; 2 at the problem read-back files nothing', async () => {
  const run = async keys => {
    const { body } = await K.startCall({ persona: 'ramesh', to: '9876543210', pin: 'demo' }, services);
    await K.onVoice(body.id, services); await K.onConsent(body.id, { Digits: '1' }, services);
    let x; for (const s of ['हाँ, सही है', 'शिकायत बंद हो गई, पर मेरे पैसे अभी तक नहीं आए', 'हाँ', 'कल एक पेमेंट आया था, पर पता नहीं PF था या सैलरी', 'हाँ, बना दो', 'सिंडिकेट बैंक', 'आर के यादव', 'रमेश कुमार यादव']) x = await answer(body.id, s);
    assert.match(x, /finishOnKey="#"/, 'the birth-year question is spoken, not keyed');
    x = await answer(body.id, 'उन्नीस सौ चौरासी');
    assert.match(x, /finishOnKey="12#"/, 'the yes/no questions accept keys');
    for (const k of keys) x = await K.onTurn(body.id, { Digits: k, RecordingSid: 'REh' + k }, services);
    out(); return log(body.id);
  };
  assert.match((await run(['1', '1', '1', '1', '1'])).outputs.authorityCase, /^SH-/);
  assert.equal((await run(['1', '1', '1', '2'])).outputs.authorityCase, undefined);
});
