import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyScope } from '../public/scope.js';
import { newConversation, turn } from '../public/conversation.js';

// SYNTHETIC sentences written for these tests (the real-post evaluation is in docs/EVIDENCE.md §5).
const cases = [
  ['claim settled dikha raha hai par paisa nahi aaya', 'not_received'],
  ['क्लेम सेटल दिखा रहा है पर पैसा खाते में नहीं आया', 'not_received'],
  ['mera claim abhi bhi under process dikha raha hai', 'under_process'],
  ['क्लेम अभी प्रोसेस में है, कब आएगा', 'under_process'],
  ['claim rejected due to bank account not seeded', 'rejected'],
  ['mera claim reject ho gaya', 'rejected'],
  ['PF transfer request from old company to new company is settled but not in passbook', 'transfer'],
  ['settled but returned dikha raha hai', 'returned'],
  ['पैसा भेजा गया था पर लौट गया', 'returned'],
  ['form 10c ka paisa credit hua, form 19 ka not received', 'partial'],
  ['claim 25000 ka tha but I received only Rs 16900', 'partial'],
  ['Are there chances it will be rejected? still under process', 'under_process'],
  ['I transferred my pf amount to my bank account but not credited, claim settled', 'not_received'],
];
for (const [s, want] of cases) test(`scope: ${want} ← ${s}`, () => assert.equal(classifyScope(s).scope, want));

test('bank-details cue covers leading zero, IFSC, closed account', () => {
  for (const s of ['account number me starting 0 missing hai', 'IFSC galat tha', 'my account was closed', 'bank details were wrong']) assert.ok(classifyScope(s).bankIssue, s);
  assert.ok(!classifyScope('claim settled but money not received').bankIssue);
});

async function run(lines) { let c = newConversation({ today: '2026-12-06' }); const outs = []; for (const l of lines) { const o = await turn(c, l); c = o.conv; outs.push(o); } return { c, outs }; }

test('out of scope is a question first; the referral comes only after yes, and no case or draft is made', async () => {
  const { c, outs } = await run(['mera claim abhi bhi under process dikha raha hai', 'haan']);
  assert.ok(outs[0].effects.some(e => e.type === 'scope_question'));
  assert.ok(!outs[0].effects.some(e => e.type === 'scope'));
  assert.ok(outs[1].effects.some(e => e.type === 'scope' && e.scope === 'under_process'));
  assert.equal(c.activeCase, null); assert.ok(!c.session.draft);
});

test('"nahi" to the scope question goes back to the normal flow with the original story', async () => {
  const { outs } = await run(['PF transfer request old company se new company, settled par paisa nahi aaya', 'nahi']);
  assert.ok(outs[1].replies[0].includes('गलत समझी'));
  assert.ok(!outs[1].effects.some(e => e.type === 'scope'));
});

test('a worker who says the money was returned gets the returned step at the top of the case', async () => {
  const { c } = await run(['mera claim settled but returned dikha raha hai, paisa nahi aaya', 'haan', 'haan', 'nahi', 'haan bana do', 'chhodo', 'chhodo']);
  assert.ok(c.activeCase, 'case opened after "haan bana do"');
  assert.equal(c.activeCase.ladder[0].id, 'returned');
});

test('bank details mentioned in the story put the bank fix first in the case', async () => {
  const { c } = await run(['claim settled dikha raha hai par paisa nahi aaya, IFSC galat tha', 'haan', 'nahi', 'haan bana do', 'Canara Bank', 'chhodo']);
  assert.equal(c.activeCase.ladder[0].id, 'kyc-bank');
});

test('a correction given as the answer to the scope question is read, not the old story', async () => {
  const { outs } = await run(['mera claim abhi bhi under process dikha raha hai', 'nahi, settled hai par paisa nahi aaya']);
  assert.equal(outs[1].effects.findLast(e => e.type === 'state')?.receipt?.action, 'CONFIRM_CRITICAL_NEGATION');
});

test('a flipped "haan" to the returned question still needs its own consent before any draft', async () => {
  const { c } = await run(['mera claim settled but returned dikha raha hai', 'haan', 'nahi']);
  assert.ok(!c.session.draft); assert.equal(c.activeCase, null);
  assert.equal(c.diag.returned.said, true);
});
