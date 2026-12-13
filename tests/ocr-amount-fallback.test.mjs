// When the document reader misses the amount, Shesh asks for it; the spoken amount completes the document.
import test from 'node:test';
import assert from 'node:assert/strict';
const C = await import('../public/conversation.js');

test('unreadable amount on the screenshot: the next spoken amount completes the document', async () => {
  let c = C.newConversation({ today: '2026-12-13', lang: 'auto' });
  let o = C.startDocument(c, { amount: null, settledDate: '2026-11-10', source: 'ocr' }); c = o.conv;
  assert.match(o.replies.join(' '), /रकम बोलकर बताइए/);
  o = await C.turn(c, '48500 रुपये', {}); c = o.conv;
  assert.equal(c.session.document.amount, 48500);
  assert.match(o.replies.join(' '), /₹48,500/);
  // Something other than an amount: the conversation carries on normally.
  let d = C.startDocument(C.newConversation({ today: '2026-12-13', lang: 'auto' }), { amount: null, source: 'ocr' }).conv;
  o = await C.turn(d, 'पैसा नहीं आया', {});
  assert.equal(o.conv.pendingDoc, null);
});
