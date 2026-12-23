// Conversational understanding: the multi-turn benchmark (eval/dialogues.mjs) must have no wrong fact or action.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as M from '../public/meaninglock.js';
import * as C from '../public/conversation.js';

for (const [split, model] of [['dev'], ['heldout'], ['fresh'], ['all', 'agree'], ['all', 'wrong'], ['all', 'abstain']]) test(`multi-turn benchmark (${split}${model ? `, stub model: ${model}` : ''}): no wrong fact, no wrong action`, () => {
  const out = execFileSync(process.execPath, [new URL('../eval/run-dialogues.mjs', import.meta.url).pathname, '--split', split, ...(model ? ['--model', model] : [])], { encoding: 'utf8' });
  assert.match(out, /wrong 0 \(critical 0; negation 0; amount 0\)/, out);
});

async function talk(lines) { let c = C.newConversation({ lang: 'hi', today: '2026-12-23' }), o; for (const u of lines) { o = await C.turn(c, u); c = o.conv; } return { c, o }; }

test('a question at the draft offer is answered, never taken as consent', async () => {
  const { c, o } = await talk(['paisa nahi aaya', 'haan', 'nahi, koi payment nahi aaya', 'what is a UTR?']);
  assert.equal(c.session.draft, null); assert.match(o.replies.join(' '), /रेफरेंस नंबर/);
});
test('"haan ruko, abhi mat banao" declines; "haan, paisa aa gaya" is a payment, not a confirmed non-receipt', async () => {
  assert.equal((await talk(['paisa nahi aaya', 'haan', 'nahi, koi payment nahi aaya', 'haan ruko, abhi mat banao'])).c.session.draft, null);
  assert.equal((await talk(['paisa nahi aaya', 'haan, paisa aa gaya'])).c.session.worker.paymentObserved, 'yes');
});
test('"wait kar raha hoon" is waiting, not a correction to PF', () => {
  assert.equal(M.classifyUtterance('do mahine se wait kar raha hoon, PF abhi tak account mein nahi aaya', M.PHASES.PROBLEM).kind, 'nonreceipt');
});
test('a claim amount is kept apart from the amount received, and its correction keeps history', async () => {
  const { c } = await talk(['kal ek payment aaya', 'PF tha', 'Maine 40,000 nikale the', 'nahi, 45,000 the']);
  assert.equal(c.session.worker.amountReceived, 'unknown'); assert.equal(c.session.facts.claimAmount.value, 45000);
  assert.deepEqual(c.session.facts.claimAmount.history.map(h => h.value), [40000]); assert.equal(c.session.final, 'none');
});
test('no invented payment date: "ek payment aaya" without "kal" leaves the date unknown', async () => {
  const { c, o } = await talk(['ek payment aaya tha']);
  assert.equal(c.session.worker.paymentDate, 'unknown'); assert.doesNotMatch(o.replies.join(' '), /कल/);
});
test('MeaningLock verdicts: ACCEPT when readers agree, CLARIFY when they lead to different actions', () => {
  let s = M.stepSession(M.startVoiceOnly(M.newSession()).state, 'paisa nahi aaya').state;
  assert.equal(M.lockIntent(s, 'haan', { kind: 'yes', confidence: .9 }).reader.verdict, 'ACCEPT');
  assert.equal(M.lockIntent(s, 'haan', { kind: 'no', confidence: .9 }).reader.verdict, 'CLARIFY');
});
test('MeaningLock REJECT: a command word whose sentence the model reads as consequential', () => {
  const s = M.stepSession(M.startVoiceOnly(M.newSession()).state, 'paisa nahi aaya').state;
  assert.equal(M.lockIntent(s, 'dobara bolo', { kind: 'nonreceipt', confidence: .9 }).reader.verdict, 'REJECT');
  assert.equal(M.lockIntent(s, 'kuch bhi', { kind: 'unrecognized', confidence: .2, rejectedKind: 'draft_request' }).reader.verdict, 'REJECT');
  assert.equal(M.lockIntent(s, 'kuch bhi', null).reader.verdict, 'CLARIFY');
});
