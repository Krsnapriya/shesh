// Regressions from the 23 Dec 2026 pre-beta audit (docs/PRE_BETA_AUDIT.md, G01–G05, G07). Each one was a wrong amount
// or a fact recorded as its opposite before the fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../public/meaninglock.js';
import * as C from '../public/conversation.js';

const amt = t => M.classifyUtterance(t, M.PHASES.AMOUNT).amount ?? null;

test('G01/G02: decimal lakh and Indian or Western digit grouping', () => {
  for (const [t, want] of [['1.2 lakh', 120000], ['1.5 lakh', 150000], ['2.5 lakh', 250000], ['0.5 lakh', 50000], ['1,20,000', 120000],
    ['12,34,567', 1234567], ['120,000', 120000], ['₹48,500', 48500], ['4850.0', 4850], ['2 lakh', 200000], ['dedh lakh', 150000], ['४८५००', 48500]])
    assert.equal(amt(t), want, t);
});

test('G03: a spoken correction keeps the corrected figure; two figures left means ask again', () => {
  for (const [t, want] of [['48500 nahi 45800', 45800], ['48500 no 45800', 45800], ['45800, not 48500', 45800], ['48 nahi 45 hazaar', 45000],
    ['mujhe 48500 milne the par 45000 hi aaye', null], ['forty eight thousand, no, forty five', null]])
    assert.equal(amt(t), want, t);
});

async function talk(lines) {
  let c = C.newConversation({ lang: 'auto', today: '2026-12-23' }); let o;
  for (const t of lines) { o = await C.turn(c, t, { understand: null }); c = o.conv; }
  return o.replies.join(' ');
}

test('G04: with no document, Shesh never states a claim amount the worker did not give', async () => {
  const ask = await talk(['PF ka paisa nahi aaya', 'haan', 'haan aaya', 'PF ka tha']);
  assert.doesNotMatch(ask, /48,500/);
  const after = await talk(['PF ka paisa nahi aaya', 'haan', 'haan aaya', 'PF ka tha', '45000']);
  assert.doesNotMatch(after, /48,500/); assert.match(after, /45,000/);
});

test('G05: "nahi nahi, kal aa gaya" is a payment seen, never "no payment came"', async () => {
  const r = await talk(['PF ka paisa nahi aaya', 'haan', 'nahi nahi, kal aa gaya actually']);
  assert.doesNotMatch(r, /कोई पेमेंट नहीं आया|no payment came/i);
  assert.equal(M.classifyUtterance('no wait, it came yesterday', M.PHASES.SOURCE).kind, 'payment_observed');
  assert.notEqual(M.classifyUtterance('nahi koi payment nahi aaya', M.PHASES.SOURCE).kind, 'payment_observed');
  assert.notEqual(M.classifyUtterance('pata nahi, kal ek payment aaya tha', M.PHASES.SOURCE).kind, 'payment_observed');
});

test('G07: a double negative is never read as "money not received"', () => {
  for (const t of ['it is not that I did not get the money', 'aisa nahi hai ki paisa nahi aaya'])
    assert.notEqual(M.classifyUtterance(t, M.PHASES.PROBLEM).kind, 'nonreceipt', t);
  assert.equal(M.classifyUtterance('I did not get the money', M.PHASES.PROBLEM).kind, 'nonreceipt');
});
