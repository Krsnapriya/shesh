// A case filed on the website reaches the officer console as a guest ID with its request document; numbers are scrubbed.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.SESSION_KEY ||= 'test-key'; process.env.PHONE_SALT ||= 'test-salt';
const C = await import('../channels/cases.mjs');
test('website case: consent needed, document kept, long numbers removed, guest until matched', async () => {
  assert.equal((await C.createFromWeb({ draft: 'x'.repeat(30) })).status, 400);
  const r = await C.createFromWeb({ consent: true, lang: 'hi-IN', summary: { claimAmount: 48500, nonreceipt: true }, draft: 'विषय: PF भुगतान की पुष्टि। मेरा UAN 100123456789 है।', sheet: 'sheet' });
  assert.equal(r.status, 200);
  const v = (await C.getCase(r.body.caseId, 'demo')).body;
  assert.match(v.webDoc.draft, /\[number removed\]/); assert.doesNotMatch(v.webDoc.draft, /100123456789/);
  assert.equal(v.case.member, null); assert.match(v.case.record.origin, /Website: identity NOT verified/);
});
