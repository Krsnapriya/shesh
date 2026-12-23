import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, suggestDraft, replay, toTest, findingId } from '../channels/regressions.mjs';

const caller = ['bhai mera paisa abhi tak nahi pahuncha yaar', 'kya bol rahe ho samajh nahi aaya'];
test('a draft that repeats the caller is refused; a made-up one passes', () => {
  const copy = { cat: 'context_negation', turns: [{ u: 'mera paisa abhi tak nahi', a: 'CONFIRM_CRITICAL_NEGATION' }] };
  assert.match(checkDraft(copy, caller).join(' '), /repeats the caller/);
  const ids = { cat: 'context_negation', turns: [{ u: 'mera UAN 100200300400 hai', a: 'RETRY' }] };
  assert.match(checkDraft(ids, caller).join(' '), /long numbers/);
  assert.match(checkDraft({ cat: 'context_negation', turns: [{ u: 'paisa nahi aaya' }] }, caller).join(' '), /at least one line/);
  assert.deepEqual(checkDraft({ cat: 'context_negation', turns: [{ u: 'khate mein rakam nahi aayi', a: 'CONFIRM_CRITICAL_NEGATION' }] }, caller), []);
});
test('the suggested draft never reuses the caller lines and marks where Shesh stumbled', async () => {
  const turns = [{ who: 'caller', text: caller[0] }, { who: 'shesh', text: 'x', action: 'CONFIRM_CRITICAL_NEGATION' }, { who: 'caller', text: caller[1] }, { who: 'shesh', text: 'y', action: 'ASK_AGAIN' }];
  const lines = await suggestDraft(turns, 3);
  assert.equal(lines.length, 2); assert.ok(lines[1].stumble);
  assert.deepEqual(checkDraft({ cat: 'context_negation', turns: lines.filter(l => l.text).map(l => ({ u: l.text, a: 'ASK_AGAIN' })) }, caller), []);
  for (const l of lines) assert.ok(!caller.includes(l.text));
});
test('replay shows what Shesh does today; the stored test holds only synthetic words and expectations', async () => {
  const r = await replay(['paisa nahi aaya', 'haan']);
  assert.deepEqual(r.map(x => x.action), ['CONFIRM_CRITICAL_NEGATION', 'ASK_PAYMENT_ORIGIN']);
  const fid = findingId({ source: 'call', id: 'abc', kind: 'frustrated' });
  const t = toTest({ cat: 'context_negation', turns: [{ u: 'paisa nahi aaya', a: 'CONFIRM_CRITICAL_NEGATION', noDraft: true }] }, 'Officer', fid);
  assert.equal(t.split, 'regression'); assert.ok(t.strict); assert.deepEqual(Object.keys(t.turns[0]).sort(), ['a', 'e', 'u']);
  assert.ok(!JSON.stringify(t).includes('abc'));
});
