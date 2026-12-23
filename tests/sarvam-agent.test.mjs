// Sarvam voice agent: its `shesh_turn` tool against a real server (channels/sarvam-agent.mjs, /api/sarvam/turn).
import test from 'node:test';
import assert from 'node:assert/strict';
const { lastCallerWords } = await import('../channels/sarvam-agent.mjs');

const TOKEN = 'test-token-0123456789abcdef-xyz';
async function withServer(env, fn) {
  const { spawn } = await import('node:child_process');
  const port = 4300 + Math.floor(Math.random() * 500);
  const e = { ...process.env, PORT: String(port), HOST: '127.0.0.1', SHESH_SINGLE_PROCESS: '1', ...env }; delete e.SHESH_MOCK; delete e.SPEECH_PROVIDER;
  const app = spawn(process.execPath, ['server.mjs'], { env: e, stdio: 'ignore' });
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${port}/healthz`); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    await fn(port);
  } finally { app.kill(); }
}
const call = (port, body, token = TOKEN) => fetch(`http://127.0.0.1:${port}/api/sarvam/turn`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
async function talk(port, id, lines) {
  const said = []; let transcript = '';
  for (const l of lines) {
    transcript += `User: ${l}\n`;
    const r = await call(port, { interaction_id: id, transcript });
    assert.equal(r.status, 200); const j = await r.json(); said.push(j); transcript += `Agent: ${j.say}\n`;
  }
  return said;
}

test('the caller\'s last words are read from the transcript, in any of its shapes', () => {
  assert.equal(lastCallerWords({ transcript: 'Agent: नमस्ते\nUser: हाँ\nAgent: बताइए\nUser: पैसा नहीं आया' }), 'पैसा नहीं आया');
  assert.equal(lastCallerWords({ transcript: [{ role: 'assistant', content: 'hi' }, { role: 'user', content: 'yes' }, { role: 'assistant', content: 'ok' }] }), 'yes');
  assert.equal(lastCallerWords({ utterance: 'no payment came' }), 'no payment came');
});

test('off without a token; a wrong token is refused', async () => {
  await withServer({}, async port => { assert.equal((await call(port, { interaction_id: 'a' })).status, 404); });
  await withServer({ SARVAM_TOOL_TOKEN: TOKEN }, async port => {
    assert.equal((await call(port, { interaction_id: 'a' }, 'wrong-token-0123456789abcdef-xyz')).status, 401);
    assert.equal((await call(port, {})).status, 400);
  });
});

test('consent first; a no keeps nothing and ends the call', async () => {
  await withServer({ SARVAM_TOOL_TOKEN: TOKEN }, async port => {
    const [first] = await talk(port, 'c1', ['hello']);
    assert.match(first.say, /Sarvam/); assert.equal(first.end_call, false);
    const [no] = await talk(port, 'c2', ['नहीं']);
    assert.equal(no.end_call, true); assert.match(no.say, /कुछ नहीं रखा/);
  });
});

test('whole calls in Hindi, English and Telugu: Shesh\'s rules decide, the reply stays in the caller\'s language', async () => {
  await withServer({ SARVAM_TOOL_TOKEN: TOKEN }, async port => {
    const hi = await talk(port, 'h1', ['हाँ', 'मेरा PF क्लेम settled दिखा रहा है पर पैसा नहीं आया', 'हाँ', 'कोई पेमेंट नहीं आया', 'हाँ बना दो']);
    assert.match(hi[1].say, /Settled/); assert.equal(hi[1].language, 'hi-IN');
    assert.match(hi.at(-1).say, /संदेश तैयार/);
    const en = await talk(port, 'e1', ['yes', 'My PF claim says settled but I did not get any money', 'yes', 'no payment came']);
    assert.equal(en[1].language, 'en-IN'); assert.match(en[1].say, /Settled/); assert.match(en.at(-1).say, /no payment came/i);
    const te = await talk(port, 't1', ['అవును', 'నా పీఎఫ్ క్లెయిమ్ సెటిల్ అయింది కానీ డబ్బు రాలేదు', 'అవును']);
    assert.equal(te[1].language, 'te-IN'); assert.match(te[1].say, /[ఀ-౿]/);
    const stop = await talk(port, 'h1', ['बंद करो']);
    assert.equal(stop[0].end_call, true);
  });
});

test('an OTP or account number said on the call is never repeated back', async () => {
  await withServer({ SARVAM_TOOL_TOKEN: TOKEN }, async port => {
    const r = await talk(port, 'o1', ['हाँ', 'मेरा OTP 482913 है']);
    assert.ok(!/482913/.test(r[1].say));
  });
});

test('the shape Sarvam really sends: interaction_id + the agent\'s `utterance`, no transcript (12 Dec 2026 dashboard)', async () => {
  await withServer({ SARVAM_TOOL_TOKEN: TOKEN }, async port => {
    const turn = async (u) => { const r = await call(port, { interaction_id: 'live-shape-1', utterance: u }); assert.equal(r.status, 200); return r.json(); };
    const a = await turn('हाँ'); assert.match(a.say, /अपने शब्दों में/); assert.equal(a.end_call, false);
    const b = await turn('मेरा PF क्लेम settled दिखा रहा है पर पैसा अभी तक खाते में नहीं आया'); assert.match(b.say, /सही समझी/);
    const c = await turn('हाँ सही, मेरा OTP 482913 है'); assert.doesNotMatch(c.say, /482913/);
    const d = await turn('बंद करो'); assert.equal(d.end_call, true);
    const e = await call(port, { utterance: 'हाँ' }); assert.equal(e.status, 400);   // Sarvam's dashboard "Send" has no call id
  });
});

test('a token pasted with a trailing newline still matches', async () => {
  const S = await import('../channels/sarvam-agent.mjs');
  const old = process.env.SARVAM_TOOL_TOKEN; process.env.SARVAM_TOOL_TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789\n';
  try { assert.ok(S.authOk('Bearer abcdefghijklmnopqrstuvwxyz0123456789')); assert.ok(!S.authOk('Bearer abcdefghijklmnopqrstuvwxyz012345678')); }
  finally { process.env.SARVAM_TOOL_TOKEN = old; }
});

test('a call dropped mid-conversation continues when the same caller dials again; calls show on the phone-calls tab', async () => {
  const PIN = 'calls-pin-12345';
  await withServer({ SARVAM_TOOL_TOKEN: TOKEN, PHONE_CALLS_PIN: PIN }, async port => {
    const say = async (id, utterance, caller) => (await call(port, { interaction_id: id, utterance, caller })).json();
    const calls = async (pin = PIN) => fetch(`http://127.0.0.1:${port}/api/cases/phone-calls`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) });
    // Call 1: consent, the problem, then the line drops (no बंद करो).
    assert.match((await say('c1', 'हाँ', 'hashA')).say, /90 दिन/, 'the start line says how long Shesh keeps the call');
    const q = (await say('c1', 'PF क्लेम settled दिखा रहा है पर पैसा नहीं आया', 'hashA')).say;
    assert.match(q, /सही समझी/);
    // Call 2, same caller: after consent, Shesh continues with the question that was waiting.
    const r = await say('c2', 'हाँ', 'hashA');
    assert.ok(r.say.startsWith('पिछली कॉल बीच में कट गई थी।') && r.say.endsWith(q), r.say);
    assert.doesNotMatch((await say('c2', 'हाँ', 'hashA')).say, /अपने शब्दों में/, 'the conversation goes on, it does not restart');
    // Another caller starts fresh.
    assert.match((await say('c3', 'हाँ', 'hashB')).say, /अपने शब्दों में/);
    // The console: real callers' words need the phone-calls PIN.
    assert.equal((await calls('demo')).status, 403);
    const list = (await (await calls()).json()).calls;
    const c1 = list.find(c => c.resumedBy), c2 = list.find(c => c.resumedFrom);
    assert.ok(c1 && c2, JSON.stringify(list.map(c => c.status)));
    assert.equal(c1.status.key, 'resumed');
    assert.ok(c1.log.some(l => l.who === 'caller' && /पैसा नहीं आया/.test(l.text)));
    // "Delete my data" erases the call (and the call it continued) and hangs up.
    const d = await say('c2', 'मेरा डेटा हटाओ', 'hashA');
    assert.equal(d.end_call, true); assert.match(d.say, /मिटा दी/);
    const after = (await (await calls()).json()).calls;
    assert.ok(!after.some(c => c.resumedBy || c.resumedFrom), 'both calls are gone');
    // A call the caller ended is not resumed.
    await say('c4', 'हाँ', 'hashC'); await say('c4', 'बंद करो', 'hashC');
    assert.match((await say('c5', 'हाँ', 'hashC')).say, /अपने शब्दों में/);
  });
  await withServer({ SARVAM_TOOL_TOKEN: TOKEN }, async port => {
    const r = await fetch(`http://127.0.0.1:${port}/api/cases/phone-calls`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: 'demo' }) });
    assert.equal(r.status, 403, 'without PHONE_CALLS_PIN the tab stays closed');
  });
});

test('a ready case: Shesh offers the help desk; yes opens a console case with identity NOT verified (no UAN on the phone)', async () => {
  const C = await import('../public/conversation.js');
  const { PERSONAS, personaAnswer } = await import('../public/personas.js');
  const store = await import('../channels/store.mjs');
  const A = await import('../channels/sarvam-agent.mjs');
  const K = await import('../channels/cases.mjs');
  const p = PERSONAS.ramesh;
  let c = C.newConversation({ today: '2026-12-13', lang: 'auto' }); c.replyLang = 'hi-IN';
  let o = C.startDocument(c, { ...p.record, source: 'record' }); c = o.conv;
  let n = 0; while (!(c.activeCase && !c.diag.step) && n++ < 14) { o = await C.turn(c, personaAnswer(p, c), {}); c = o.conv; }
  assert.ok(c.activeCase);
  await store.saveAny('sarvam', 'desk1', { consent: true, asked: 0, conv: c, turns: n, said: [{ say: 'x', lang: 'hi-IN' }], lang: 'hi-IN' }, 600);
  const a = await A.agentTurn({ interaction_id: 'desk1', utterance: 'अगला कदम क्या है' });
  assert.match(a.say, /हेल्प डेस्क को भेज दूँ\?/); assert.match(a.say, /UAN और OTP/);
  const f = await A.agentTurn({ interaction_id: 'desk1', utterance: 'हाँ' });
  assert.match(f.say, /किसके PF की है/);
  const b = await A.agentTurn({ interaction_id: 'desk1', utterance: 'मेरा अपना' });
  const id = /केस नंबर है (SH [0-9]+ [0-9A-F]+)/.exec(b.say)?.[1]?.replaceAll(' ', '-');
  assert.ok(id, b.say); assert.equal(b.end_call, false);
  const v = await K.getCase(id, 'demo');
  assert.equal(v.status, 200); assert.match(JSON.stringify(v.body.events[0].data.record), /identity NOT verified/);
  assert.notEqual(v.body.case.identity?.value, true, 'identity is left for the officer to verify');
  assert.equal(v.body.case.filer.role, 'member');
  const st = await A.callLog('desk1'); assert.ok(st);
  // A second case-ready turn does not ask again.
  const d = await A.agentTurn({ interaction_id: 'desk1', utterance: 'ठीक है' });
  assert.doesNotMatch(d.say, /भेज दूँ\?/);
  assert.match(b.say, /90 दिन/, 'the caller hears how long the help desk keeps the case');
  // "Delete my data" also erases the help-desk case.
  await A.agentTurn({ interaction_id: 'desk1', utterance: 'मेरा डेटा हटाओ' });
  assert.equal((await K.getCase(id, 'demo')).status, 404);
});

test('a nominee or dependant files: Shesh asks the relation (no names), the case says who files and what to bring', async () => {
  const C = await import('../public/conversation.js');
  const { PERSONAS, personaAnswer } = await import('../public/personas.js');
  const store = await import('../channels/store.mjs');
  const A = await import('../channels/sarvam-agent.mjs');
  const K = await import('../channels/cases.mjs');
  const p = PERSONAS.ramesh;
  let c = C.newConversation({ today: '2026-12-13', lang: 'auto' }); c.replyLang = 'hi-IN';
  let o = C.startDocument(c, { ...p.record, source: 'record' }); c = o.conv;
  let n = 0; while (!(c.activeCase && !c.diag.step) && n++ < 14) { o = await C.turn(c, personaAnswer(p, c), {}); c = o.conv; }
  await store.saveAny('sarvam', 'nom1', { consent: true, asked: 0, conv: c, turns: n, said: [{ say: 'x', lang: 'hi-IN' }], lang: 'hi-IN' }, 600);
  await A.agentTurn({ interaction_id: 'nom1', utterance: 'आगे क्या करना है' });
  await A.agentTurn({ interaction_id: 'nom1', utterance: 'हाँ' });
  assert.match((await A.agentTurn({ interaction_id: 'nom1', utterance: 'नॉमिनी' })).say, /रिश्ता क्या है\? .*नाम मत बताइए/);
  const sent = await A.agentTurn({ interaction_id: 'nom1', utterance: 'मैं उनकी पत्नी हूँ' });
  assert.match(sent.say, /नॉमिनी या आश्रित/); assert.match(sent.say, /मृत्यु प्रमाण पत्र/);
  const id = /केस नंबर है (SH [0-9]+ [0-9A-F]+)/.exec(sent.say)[1].replaceAll(' ', '-');
  const v = await K.getCase(id, 'demo');
  assert.deepEqual(v.body.case.filer, { role: 'nominee_or_dependant', relation: 'wife' });
  // One sentence names the relation directly.
  assert.deepEqual(A.filerOf('मेरे पति का PF है, मैं नॉमिनी हूँ'), { role: 'nominee_or_dependant', relation: 'husband' });
  assert.deepEqual(A.filerOf('my own'), { role: 'member', relation: null });
});

test('silence: Shesh answers and repeats the waiting question; three in a row end the call politely, and redial continues', async () => {
  const A = await import('../channels/sarvam-agent.mjs');
  await A.agentTurn({ interaction_id: 's1', utterance: 'हाँ', caller: 'hashS' });
  const q = (await A.agentTurn({ interaction_id: 's1', utterance: 'PF क्लेम settled दिखा रहा है पर पैसा नहीं आया', caller: 'hashS' })).say;
  const a = await A.agentTurn({ interaction_id: 's1', utterance: '', caller: 'hashS' });
  assert.equal(a.say, `मुझे आपकी आवाज़ नहीं आई। मैंने पूछा था: ${q}`); assert.equal(a.end_call, false);
  assert.equal((await A.agentTurn({ interaction_id: 's1', utterance: '...', caller: 'hashS' })).end_call, false);
  const z = await A.agentTurn({ interaction_id: 's1', utterance: ' ', caller: 'hashS' });
  assert.equal(z.end_call, true); assert.match(z.say, /दोबारा कॉल कीजिए/);
  const r = await A.agentTurn({ interaction_id: 's2', utterance: 'हाँ', caller: 'hashS' });
  assert.equal(r.say, `पिछली कॉल बीच में कट गई थी। वहीं से आगे बढ़ते हैं। ${q}`, 'the silence prompt is not what gets repeated');
});

test('a change of speaker (Hindi verb gender flips after two turns) makes Shesh ask for the member, once; a relation is noted', async () => {
  const A = await import('../channels/sarvam-agent.mjs');
  await A.agentTurn({ interaction_id: 'v1', utterance: 'हाँ' });
  await A.agentTurn({ interaction_id: 'v1', utterance: 'मैं बैंक गया था, PF का पैसा नहीं आया' });
  await A.agentTurn({ interaction_id: 'v1', utterance: 'मैं कंपनी में करता था काम' });
  const s = await A.agentTurn({ interaction_id: 'v1', utterance: 'मैं कल बैंक गई थी' });
  assert.match(s.say, /^लगता है अब कोई और बोल रहे हैं।/); assert.equal(s.end_call, false);
  const n = await A.agentTurn({ interaction_id: 'v1', utterance: 'मैं उनकी पत्नी हूँ' });
  assert.match(n.say, /wife|पत्नी|सदस्य के/);
  const again = await A.agentTurn({ interaction_id: 'v1', utterance: 'मैं फिर से बैंक गया था' });
  assert.doesNotMatch(again.say, /कोई और बोल रहे/, 'asks once per call');
  const log = await A.callLog('v1'); assert.ok(log);
  // One turn of a gender is not enough to call it a change.
  await A.agentTurn({ interaction_id: 'v2', utterance: 'हाँ' });
  await A.agentTurn({ interaction_id: 'v2', utterance: 'मैं बैंक गया था' });
  assert.doesNotMatch((await A.agentTurn({ interaction_id: 'v2', utterance: 'मैं बैंक गई थी' })).say, /कोई और बोल रहे/);
});

test('the help-desk offer waits until the bank and name checks are done, then "हाँ" sends it', async () => {
  process.env.SARVAM_TOOL_TOKEN ||= 'test-token-123456';
  const S = await import('../channels/sarvam-agent.mjs');
  const id = 'desk-order-' + Date.now(); let last;
  for (const u of ['', 'हाँ', 'PF settled दिखा रहा है पर पैसा नहीं आया', 'हाँ', 'कोई पेमेंट नहीं आया', 'हाँ']) last = await S.agentTurn({ interaction_id: id, utterance: u });
  assert.doesNotMatch(last.say, /हेल्प डेस्क को भेज/);                         // asked for the bank, not the desk
  for (const u of ['State Bank of India', 'Ramesh Kumar']) last = await S.agentTurn({ interaction_id: id, utterance: u });
  last = await S.agentTurn({ interaction_id: id, utterance: 'Ramesh Kumar' });
  assert.match(last.say, /हेल्प डेस्क को भेज/);
  last = await S.agentTurn({ interaction_id: id, utterance: 'हाँ' });
  last = await S.agentTurn({ interaction_id: id, utterance: 'मेरा अपना' });
  assert.match(last.say, /केस नंबर/);
});
