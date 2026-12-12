import test from 'node:test';
import assert from 'node:assert/strict';
process.env.CALL_MOCK = '1'; process.env.SESSION_KEY = 'test-key'; process.env.PHONE_SALT = 'test-salt';
const C = await import('../channels/cases.mjs');

// Filing replies (public/filing.js): birth year, then member, claim, bank, problem and consent all confirmed.
const FR = ['उन्नीस सौ चौरासी', 'हाँ', 'हाँ', 'हाँ', 'हाँ', 'हाँ'], FL = ['ఒకటి తొమ్మిది తొమ్మిది ఒకటి', 'అవును', 'అవును', 'అవును', 'అవును', 'అవును'];
const intake = async (persona = 'ramesh', replies = FR) => (await C.simulatedIntake({ persona, replies })).body;
const act = async (id, type, data = {}, pin = 'demo') => C.officerAction(id, pin, { type, data });
// A port the OS says is free right now (a random pick could collide with another test file's server).
const freePort = async () => { const net = await import('node:net'); return new Promise(res => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); }); };

test('simulated intake: the server replays the replies itself; a wrong read-back or a no sends nothing', async () => {
  const ok = await intake(); assert.equal(ok.submitted, true); assert.match(ok.caseId, /^SH-\d{6}-[0-9A-F]{6}$/);
  assert.equal((await intake('ramesh', ['नहीं'])).submitted, false);
  assert.equal((await intake('ramesh', ['हाँ', 'नहीं'])).submitted, false);
  assert.equal((await intake('ramesh', ['हाँ नहीं', 'हम्म'])).submitted, false, 'mixed answers never count as yes');
  assert.equal((await intake('lakshmi', FL)).submitted, true);
  assert.equal((await C.simulatedIntake({ persona: 'nobody', replies: FR })).status, 400);
  // The client cannot smuggle in a "confirmed" flag: only replies are read.
  assert.equal((await C.simulatedIntake({ persona: 'ramesh', replies: [], confirmed: true, consent: true })).body.submitted, false);
});

test('officer console: PIN required; the officer cannot write what only the citizen or Shesh may record', async () => {
  const { caseId } = await intake();
  assert.equal((await C.getCase(caseId, 'wrong')).status, 403);
  assert.equal((await C.listCases('')).status, 403);
  assert.equal((await act(caseId, 'callback_result', { outcome: 'received', confirmedByReadback: true })).status, 400);
  assert.equal((await act(caseId, 'consent', { given: true })).status, 400);
  assert.equal((await act(caseId, 'resolution_returned', { kind: 'payment_reprocessed' })).status, 422, 'not accepted yet');
  const v = (await C.getCase(caseId, 'demo')).body;
  assert.equal(v.headline.id, 'submitted'); assert.equal(v.chain.ok, true);
  assert.equal(v.case.record.origin, 'fictional member record (simulated call)', 'the record is never presented as government data');
  assert.ok(v.missing.some(m => m.k === 'I' && /Shesh never verifies identity/.test(m.text)));
  // Stale writer
  assert.equal((await C.officerAction(caseId, 'demo', { type: 'accepted', expectedSeq: 1 })).status, 409);
});

test('end to end, money arrives: closed only after identity, independent evidence and a read-back-confirmed callback', async () => {
  const { caseId } = await intake();
  for (const [t, d] of [['accepted'], ['action_recorded', { kind: 'payment_trace', text: 'NEFT returned: account closed after bank merger' }], ['resolution_returned', { kind: 'payment_reprocessed', text: 'Re-sent to the new IFSC' }]]) assert.equal((await act(caseId, t, d)).status, 200, t);
  let cb = (await C.simulatedCallback(caseId, 'demo', { replies: C.CALLBACK_SCRIPTS.received['hi-IN'] })).body;
  assert.equal(cb.recorded, true); assert.equal(cb.headline.id, 'citizen_confirmed', 'citizen yes alone is not verified closure');
  assert.doesNotMatch(cb.transcript[0].text, /₹|48,?500/, 'the callback never reads the amount');
  await act(caseId, 'identity_verified', { verified: true, method: 'demo officer check' });
  const v = (await act(caseId, 'evidence', { kind: 'credit_seen', value: true, text: 'Bank confirms credit' })).body;
  assert.equal(v.predicates.R, true); assert.equal(v.headline.id, 'verified_closed'); assert.equal(v.chain.ok, true);
  assert.equal(v.events.find(e => e.type === 'evidence').data.source, 'officer', 'officer evidence is labelled as officer, whatever the client sends');
});

test('end to end, money still not received: the authority closed it, the citizen reopens it', async () => {
  const { caseId } = await intake('lakshmi', FL);
  await act(caseId, 'accepted'); await act(caseId, 'resolution_returned', { kind: 'bank_details_corrected_and_paid' });
  const cb = (await C.simulatedCallback(caseId, 'demo', { replies: C.CALLBACK_SCRIPTS.not_received['te-IN'] })).body;
  assert.equal(cb.headline.id, 'disputed'); assert.equal(cb.predicates.R, false); assert.match(cb.transcript.at(-1).text, /దీన్ని మూసివేయరు/);
  const list = (await C.listCases('demo')).body;
  assert.ok(list.counts.disputed >= 1); assert.ok(list.cases.every(r => r.chainOk));
});

test('unclear callback hands over to a person and records nothing that closes the case', async () => {
  const { caseId } = await intake();
  await act(caseId, 'accepted'); await act(caseId, 'resolution_returned', { kind: 'payment_reprocessed' });
  const cb = (await C.simulatedCallback(caseId, 'demo', { replies: C.CALLBACK_SCRIPTS.unclear['hi-IN'] })).body;
  assert.equal(cb.headline.id, 'authority_resolved'); assert.equal(cb.predicates.U, null);
  assert.equal((await C.simulatedCallback('SH-000000-000000', 'demo', { replies: ['हाँ'] })).status, 404);
});

test('HTTP: console reads need the officer PIN, writes need POST, simulated intake works on a demo server', async () => {
  const port = await freePort();
  const { spawn } = await import('node:child_process');
  const app = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(port), CALL_MOCK: '1' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${port}/healthz`); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    const info = await (await fetch(`http://127.0.0.1:${port}/api/cases/info`)).json();
    assert.equal(info.demo, true); assert.match(info.notice, /Not connected to EPFO/);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/cases/list`)).status, 405);
    const post = (p, b) => fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    assert.equal((await post('/api/cases/list', { pin: 'x' })).status, 403);
    const made = await (await post('/api/cases/intake-simulated', { persona: 'ramesh', replies: FR })).json();
    assert.equal(made.submitted, true);
    assert.equal((await post('/api/cases/get', { id: made.caseId, pin: 'demo' })).status, 200);
  } finally { app.kill(); }
});

test('simulated intake stores only amount, date and flag fields of a client summary', async () => {
  const r = (await C.simulatedIntake({ persona: 'ramesh', replies: FR, summary: { claimAmount: 48500, name: 'Real Person', uan: '100200300400', settledDate: '2026-11-10', origin: 'pf; drop table', nonreceipt: true } })).body;
  const v = (await C.getCase(r.caseId, 'demo')).body;
  const s = v.events[0].data.summary;
  assert.deepEqual(Object.keys(s).sort(), ['amountReceived', 'claimAmount', 'disposedDate', 'nonreceipt', 'origin', 'paymentObserved', 'settledDate']);
  assert.equal(s.claimAmount, 48500); assert.equal(s.origin, null);
  assert.doesNotMatch(JSON.stringify(v.events), /Real Person|100200300400/);
});

test('on a server with Twilio, simulated intake needs the help-desk PIN; console closed without OFFICER_PIN', async () => {
  const { spawn } = await import('node:child_process');
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), TWILIO_ACCOUNT_SID: 'AC_test', TWILIO_AUTH_TOKEN: 'x', CALL_PIN: 'desk-pin-1234' }; delete env.CALL_MOCK; delete env.MOCK;
  const app = spawn(process.execPath, ['server.mjs'], { env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${port}/healthz`); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    const intake = pin => fetch(`http://127.0.0.1:${port}/api/cases/intake-simulated`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ persona: 'ramesh', replies: FR, pin }) });
    assert.equal((await intake()).status, 403, 'no PIN');
    assert.equal((await intake('wrong-pin-123')).status, 403, 'wrong PIN');
    const ok = await (await intake('desk-pin-1234')).json();
    assert.equal(ok.submitted, true, 'the help-desk PIN runs a simulated call on a Twilio server');
    const info = await (await fetch(`http://127.0.0.1:${port}/api/cases/info`)).json();
    assert.equal(info.open, false, 'no OFFICER_PIN on a Twilio server: console closed');
  } finally { app.kill(); }
});

test('voice filing: identity match, one correction, the form reaches the ledger as statuses only; no match reads no record', async () => {
  const r = await intake('ramesh', ['उन्नीस सौ चौरासी', 'नहीं, कंपनी का नाम बदल गया है', 'कंपनी का नया नाम श्री गणेश टेक्सटाइल्स है', 'हाँ', 'हाँ', 'हाँ', 'हाँ', 'हाँ']);
  assert.equal(r.submitted, true); assert.match(r.grievanceNo, /^DEMO-GRV-/);
  const v = (await C.getCase(r.caseId, 'demo')).body;
  assert.deepEqual(v.case.form, { memberId: 'ramesh', identityMatch: true, fields: { member: 'corrected', claim: 'confirmed', bank: 'confirmed', problem: 'confirmed' } });
  assert.doesNotMatch(JSON.stringify(v.events), /गणेश|Ramesh|रमेश|4410/, 'no names, corrections or account digits in the ledger');
  assert.equal(v.case.identity.value, null, 'a registry match is not identity verification');
  assert.equal(v.portal.current.key, 'registered'); assert.equal(v.member.uanMasked, 'XXXXXXXX4821');
  // Wrong birth year twice: nothing from the record is read out; the problem and consent can still be filed.
  const t = await intake('ramesh', ['1990', '1991', 'हाँ', 'हाँ']);
  assert.equal(t.submitted, true);
  const said = t.transcript.filter(x => x.who === 'shesh').map(x => x.text).join(' ');
  assert.doesNotMatch(said, /48,500|सिंडिकेट|रमेश|4 4 1 0/, 'an unmatched caller hears none of the record');
  assert.equal((await C.getCase(t.caseId, 'demo')).body.case.form.identityMatch, false);
  // "No" to the problem read-back: nothing is filed.
  assert.equal((await intake('ramesh', ['उन्नीस सौ चौरासी', 'हाँ', 'हाँ', 'हाँ', 'नहीं'])).submitted, false);
});

test('portal status follows the case events; member records list every case of a member', async () => {
  const { caseId } = await intake();
  await act(caseId, 'accepted'); await act(caseId, 'action_recorded', { kind: 'payment_traced', text: 'traced' });
  let v = (await C.getCase(caseId, 'demo')).body; assert.equal(v.portal.current.key, 'action');
  await act(caseId, 'resolution_returned', { kind: 'payment_reprocessed' });
  v = (await C.getCase(caseId, 'demo')).body; assert.equal(v.portal.current.key, 'closed');
  assert.equal((await C.listMembers('x')).status, 403);
  const m = (await C.listMembers('demo')).body.members.find(x => x.id === 'ramesh');
  assert.ok(m.cases.some(c => c.id === caseId && c.grievanceNo === v.grievanceNo));
  assert.doesNotMatch(JSON.stringify(m), /\b\d{10}\b/, 'no full phone or account numbers');
});
