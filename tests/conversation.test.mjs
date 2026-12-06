import test from 'node:test';
import assert from 'node:assert/strict';
import { newConversation, startDocument, addStatement, addLedger, turn, sanitize } from '../public/conversation.js';

const DOC = { amount: 48500, status: 'Settled', settledDate: '2026-11-10', grievanceStatus: 'Disposed', disposedDate: '2026-11-12', fictional: true };
const row = (date, description, credit, debit) => ({ date, description, credit: credit ?? null, debit: debit ?? null });
const PASSBOOK = [row('2026-10-12', 'NEFT-SAL-ACME TEXTILES OCT', 18200), row('2026-11-08', 'UPI/RECHARGE', null, 299), row('2026-11-12', 'NEFT-SAL-ACME TEXTILES NOV', 18200), row('2026-11-25', 'INT.CR SB', 62)];
async function say(o, ...lines) { let r = o; for (const l of lines) r = await turn(r.conv, l); return r; }

test('controller: full journey from screenshot to a case with diagnosis (no network)', async () => {
  let r = startDocument(newConversation({ today: '2026-11-13' }), DOC);
  assert.match(r.replies[0], /48,500/);
  r = await say(r, 'haan sahi hai', 'Complaint band ho gayi, par paise nahi aaye', 'haan', 'ruko, kal ek payment aaya tha, PF tha ya salary pata nahi');
  assert.equal(r.conv.session.phase, 'source');
  r = addStatement(r.conv, PASSBOOK);
  assert.match(r.replies[0], /सैलरी लगती है/); assert.ok(r.conv.pendingEvidence);
  r = await say(r, 'haan');
  assert.equal(r.conv.session.worker.origin, 'salary');
  r = await say(r, 'haan bana do');
  assert.ok(r.conv.activeCase, 'case opens on consent'); assert.ok(r.effects.some(e => e.type === 'draft'));
  assert.equal(r.conv.diag.step, 'bank');
  r = await say(r, 'Syndicate Bank');
  assert.match(r.replies[0], /Canara/);
  r = await say(r, 'Ramesh Kumar Yadav', 'R. K. Yadav');
  assert.match(r.replies.at(-1), /केस SH/);
  assert.equal(r.conv.activeCase.diagnosis.bankName.into, 'Canara Bank');
  r = await say(r, 'file kar diya, number EPFIGMS/E/2026/0012345');
  assert.ok(!r.conv.activeCase.done?.file, 'filing is read back before it is recorded');
  r = await say(r, 'haan');
  assert.ok(r.conv.activeCase.done.file); assert.equal(r.conv.activeCase.regNo, 'EPFIGMS/E/2026/0012345');
});

test('controller: the model is injected, and a 0.99-confident wrong model cannot commit', async () => {
  let r = startDocument(newConversation(), DOC);
  r = await say(r, 'haan', 'paise nahi aaye', 'haan');
  const liar = async () => ({ kind: 'pf', confidence: 0.99, readings: [] });
  r = await turn(r.conv, 'salary thi', { understand: liar });
  assert.notEqual(r.conv.session.worker.origin, 'pf');
  assert.ok(r.effects.some(e => e.type === 'reading' && e.reader.agreed === false));
});

test('controller: OTPs are redacted before anything else sees them; two-ledger works', async () => {
  assert.equal(sanitize('mera OTP 4 8 2 9 1 3 hai').hit, true);
  const r0 = await turn(newConversation().conv ?? newConversation(), 'otp 482913');
  assert.ok(r0.effects.some(e => e.type === 'redacted'));
  const L = addLedger(startDocument(newConversation(), DOC).conv, [{ label: 'PF (Form 19)', type: 'pf', amount: 31200, settledDate: '2026-11-10' }, { label: 'Pension (Form 10C)', type: 'pension', amount: 17300, settledDate: '2026-11-12' }],
    [...PASSBOOK, row('2026-11-13', 'NEFT EPFO PF SETTL', 31200)]);
  assert.equal(L.effects.find(e => e.type === 'ledger').result.missing, 17300);
});

test('controller: "koi payment nahi aaya" is an answer, and the draft never claims a credit was seen', async () => {
  let r = startDocument(newConversation(), DOC);
  r = await say(r, 'haan', 'paise nahi aaye', 'haan', 'koi payment nahi aaya');
  assert.equal(r.conv.session.worker.paymentObserved, 'no');
  assert.match(r.replies[0], /कोई पेमेंट नहीं आया/);
  r = await say(r, 'haan bana do');
  assert.doesNotMatch(r.conv.session.draft, /भुगतान देखा है/);
  assert.match(r.conv.session.draft, /जमा नहीं दिखी/);
});

test('controller: a long story mentioning "file" or "madad" is not a case command', async () => {
  let r = startDocument(newConversation({ today: '2026-11-13' }), DOC);
  r = await say(r, 'haan', 'paise nahi aaye', 'haan', 'koi payment nahi aaya', 'haan bana do', 'pata nahi', 'pata nahi');
  assert.ok(r.conv.activeCase);
  r = await say(r, 'maine pichle saal ek file di thi office mein aur unhone kaha tha ki madad karenge par kuch nahi hua mere bhai ne bhi try kiya');
  assert.ok(!r.conv.pendingCaseAction && !r.conv.activeCase.done?.file);
  assert.equal(r.conv.activeCase.diary?.length, 1, 'still noted in the diary');
  assert.ok(!r.effects.some(e => e.type === 'share'));
});
