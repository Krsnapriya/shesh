// Officer-chosen callback messages (credited on a date / re-sent within N working days / one more detail) and the
// document check (a passbook photo attached to the case becomes evidence). Fictional members and synthetic passbooks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
process.env.CALL_MOCK = '1'; process.env.SESSION_KEY = 'test-key'; process.env.PHONE_SALT = 'test-salt';
const C = await import('../channels/cases.mjs');
const R = await import('../public/resolution.js');
const ocr = await import('../providers/ocr.mjs');

const FR = ['उन्नीस सौ चौरासी', 'हाँ', 'हाँ', 'हाँ', 'हाँ', 'हाँ'], FL = ['ఒకటి తొమ్మిది తొమ్మిది ఒకటి', 'అవును', 'అవును', 'అవును', 'అవును', 'అవును'];
const intake = async (persona = 'ramesh', replies = FR) => (await C.simulatedIntake({ persona, replies })).body.caseId;
const act = async (id, type, data = {}) => C.officerAction(id, 'demo', { type, data });
const cb = async (id, script, lang = 'hi-IN') => (await C.simulatedCallback(id, 'demo', { replies: C.CALLBACK_SCRIPTS[script][lang] })).body;
const resolved = async (persona = 'ramesh', kind = 'payment_reprocessed', replies = FR) => {
  const id = await intake(persona, replies); await act(id, 'accepted'); await act(id, 'resolution_returned', { kind }); return id;
};
const today = () => new Date().toISOString().slice(0, 10);

test('callback message: only fixed choices, only when they make sense', async () => {
  const id = await intake();
  assert.equal((await act(id, 'callback_message', { kind: 'need_detail', detail: 'passbook_front' })).status, 422, 'accept the case first');
  await act(id, 'accepted');
  assert.equal((await act(id, 'callback_message', { kind: 'credited', date: '2026-12-01' })).status, 422, 'no resolution yet: cannot say it was paid');
  assert.equal((await act(id, 'callback_message', { kind: 'need_detail', detail: 'aadhaar_number' })).status, 422, 'detail must be from the fixed list');
  assert.equal((await act(id, 'callback_message', { kind: 'speak_this', text: 'anything' })).status, 422);
  const nopay = await resolved('ramesh', 'closed_without_action');
  assert.equal((await act(nopay, 'callback_message', { kind: 'credited', date: '2026-12-01' })).status, 422, 'a resolution that pays nothing cannot be called "credited"');
  const ok = await resolved();
  assert.equal((await act(ok, 'callback_message', { kind: 'credited', date: '2999-01-01' })).status, 422, 'no future credit dates');
  assert.equal((await act(ok, 'callback_message', { kind: 'credited', date: '11 Dec' })).status, 422);
  assert.equal((await act(ok, 'callback_message', { kind: 'resent', days: 4 })).status, 422, 'working days from the fixed list');
  const v = (await act(ok, 'callback_message', { kind: 'resent', days: 7, text: 'free text the officer typed', extra: 'x' })).body;
  assert.deepEqual(v.events.at(-1).data, { kind: 'resent', days: 7, officer: 'officer PIN (officer, pin; demo, not EPFO)', role: 'officer' }, 'only the fixed fields reach the ledger');
});

test('credited on a date: the date is spoken in words; the case closes only on the citizen\'s confirmed yes', async () => {
  const id = await resolved();
  await act(id, 'callback_message', { kind: 'credited', date: '2026-12-11' });
  const t = await cb(id, 'received');
  assert.match(t.transcript[0].text, /ग्यारह दिसंबर को आपके खाते में जमा किए गए/);
  assert.doesNotMatch(t.transcript[0].text, /48|500|₹/, 'the amount is never said on the phone');
  assert.equal(t.case.callback.outcome, 'received'); assert.equal(t.predicates.U, true);
  assert.notEqual(t.predicates.R, true, 'identity and independent evidence are still needed');

  const te = await resolved('lakshmi', 'bank_details_corrected_and_paid', FL);
  await act(te, 'callback_message', { kind: 'credited', date: '2026-12-11' });
  const tt = await cb(te, 'not_received', 'te-IN');
  assert.match(tt.transcript[0].text, /డిసెంబర్ పదకొండో తేదీన/);
  assert.equal(tt.headline.id, 'disputed', '"credited" but the citizen says no: back with the authority');
});

test('re-sent within N working days: "not yet" is recorded without a dispute, and Shesh can call again', async () => {
  const id = await resolved();
  await act(id, 'callback_message', { kind: 'resent', days: 7 });
  const first = await cb(id, 'not_received');
  assert.match(first.transcript[0].text, /सात कामकाजी दिनों में/);
  assert.match(first.transcript.at(-1).text, /फिर फ़ोन करूँगी/);
  assert.equal(first.case.callback.outcome, 'not_yet'); assert.equal(first.case.disputes, 0); assert.equal(first.predicates.U, null);
  assert.equal(first.headline.id, 'awaiting_payment');
  assert.ok(first.portal.stages.some(s => s.key === 'awaiting'));
  const second = await cb(id, 'received');
  assert.equal(second.case.callback.outcome, 'received'); assert.equal(second.predicates.U, true);
  assert.equal((await C.simulatedCallback(id, 'demo', { replies: ['हाँ'] })).status, 409, 'answered: no further callback for this resolution');
});

test('one more detail: the request is read out, nothing about money is recorded, and the portal shows it', async () => {
  const id = await intake('lakshmi', FL); await act(id, 'accepted');
  await act(id, 'callback_message', { kind: 'need_detail', detail: 'cancelled_cheque' });
  const t = await cb(id, 'understood', 'te-IN');
  assert.match(t.transcript[0].text, /క్యాన్సిల్ చేసిన చెక్కు/); assert.match(t.transcript[0].text, /ఏ నంబర్ చెప్పవద్దు/, 'never asks for a number on the phone');
  assert.equal(t.case.detailCallback.outcome, 'info_heard'); assert.equal(t.case.callback, null); assert.equal(t.predicates.U, null);
  assert.ok(t.portal.stages.some(s => s.key === 'info'));
  assert.equal((await C.simulatedCallback(id, 'demo', { replies: ['అవును'] })).status, 409, 'already heard');
  // Then the officer resolves and picks a payment message: the next callback is about the money again.
  await act(id, 'resolution_returned', { kind: 'bank_details_corrected_and_paid' });
  await act(id, 'callback_message', { kind: 'resent', days: 5 });
  assert.match((await cb(id, 'received', 'te-IN')).transcript[0].text, /ఐదు పని దినాల్లో/);
});

test('unclear on a detail callback twice → a person follows up, nothing recorded as heard', () => {
  let { cb: s, say } = R.startCallback('SH-1', 'hi-IN', { kind: 'need_detail', detail: 'employer_letter' });
  assert.match(say, /नौकरी छोड़ने की तारीख/);
  let r = R.callbackStep(s, 'हम्म'); assert.match(r.say, /फिर से बताती हूँ/); assert.equal(r.event, undefined);
  r = R.callbackStep(r.cb, 'क्या?'); assert.equal(r.event.data.outcome, 'unclear');
  assert.equal(R.keypadReply('1', { phase: 'ack' }), 'yes');
});

test('document check: a matching passbook becomes independent evidence; anything else does not change V', async () => {
  const id = await intake(); await act(id, 'accepted');
  const pay = [{ date: '2026-11-12', description: 'NEFT-SAL-ACME TEXTILES NOV', credit: 18200 }, { date: '2026-12-11', description: 'NEFT CR EPFO PF SETTL', credit: 48500 }, { date: '2026-12-11', description: 'UPI/MEDICAL', debit: 350 }];
  const hit = (await C.attachPassbook(id, 'demo', { transactions: pay, reader: 'test' })).body;
  assert.equal(hit.check.kind, 'credit_seen'); assert.equal(hit.check.verdict, 'MATCH_FULL'); assert.deepEqual(hit.check.matched, { amount: 48500, date: '2026-12-11' });
  assert.equal(hit.predicates.V, true); assert.equal(hit.events.at(-1).actor, 'shesh'); assert.equal(hit.events.at(-1).data.source, 'document');
  assert.equal(JSON.stringify(hit.events.at(-1).data).includes('ACME'), false, 'the transactions themselves are not stored');

  const none = await intake(); await act(none, 'accepted');
  const miss = (await C.attachPassbook(none, 'demo', { transactions: [{ date: '2026-11-05', description: 'UPI/RECHARGE', debit: 199 }, { date: '2026-11-12', description: 'NEFT-SAL-ACME', credit: 18200 }, { date: '2026-12-10', description: 'UPI/GROCERY', debit: 500 }] })).body;
  assert.equal(miss.check.kind, 'passbook_check'); assert.equal(miss.check.verdict, 'NOT_FOUND'); assert.equal(miss.predicates.V, null, 'a page without the credit supports the complaint; it is not proof of non-payment');
  assert.equal((await C.attachPassbook(none, 'wrong', { transactions: pay })).status, 403);
  assert.equal((await C.attachPassbook(none, 'demo', { transactions: [] })).status, 422);
});

test('document check on the synthetic passbook photos, read on this machine', { skip: !ocr.ocrAvailable() && 'tesseract not installed' }, async () => {
  const read = async f => (await ocr.readStatementPage('data:image/png;base64,' + readFileSync(new URL(`../public/${f}`, import.meta.url)).toString('base64'))).transactions;
  const r = await intake(); await act(r, 'accepted');
  const a = (await C.attachPassbook(r, 'demo', { transactions: await read('sample-passbook-ramesh.png') })).body;
  assert.equal(a.check.verdict, 'MATCH_FULL'); assert.deepEqual(a.check.matched, { amount: 48500, date: '2026-12-11' }, '"NEFT CR" in a row must not move the Deposit column');
  const l = await intake('lakshmi', FL); await act(l, 'accepted');
  assert.equal((await C.attachPassbook(l, 'demo', { transactions: await read('sample-passbook-lakshmi.png') })).body.check.verdict, 'NOT_FOUND');
});

test('phone callback speaks the officer\'s message', async () => {
  const K = await import('../channels/call.mjs');
  const id = await resolved(); await act(id, 'callback_message', { kind: 'credited', date: today() });
  const said = [];
  const services = { speakText: async t => { said.push(t); return { audio: '', codec: 'wav' }; }, transcribeAudio: async () => ({ transcript: '' }), translateText: async () => { throw new Error('no'); }, understand: async () => null, providerInfo: () => ({ name: 'test' }) };
  const s = await K.startCallbackCall({ caseId: id, to: '9876543210', pin: 'demo' }, services);
  assert.equal(s.status, 200);
  await K.onVoice(s.body.id, services); await K.onConsent(s.body.id, { Digits: '1' }, services);
  assert.ok(said.some(t => /आपके खाते में जमा किए गए/.test(t)), said.join(' | '));
});
