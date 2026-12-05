import test from 'node:test';
import assert from 'node:assert/strict';
import { extractFacts, sameFacts, protectFacts, restoreFacts, asciiDigits } from '../public/speech-text.js';

test('facts are compared across digit scripts and formatting', () => {
  assert.deepEqual(extractFacts('Pension ₹17,300 paid on 12 नवंबर 2026'), ['12', '17300', '2026']);
  assert.equal(asciiDigits('౧౭,౩౦౦ ১২'), '17,300 12');
  assert.ok(sameFacts('₹48,500 का क्लेम 10 नवंबर 2026', 'నవంబర్ 10, 2026 న ₹48500 క్లెయిమ్'));
  assert.ok(!sameFacts('पेंशन ₹17,300 नहीं आई', 'పెన్షన్ ₹17,800 రాలేదు'), 'a changed amount is caught');
  assert.ok(!sameFacts('₹31,200 आ गया, ₹17,300 नहीं', '₹31,200 వచ్చింది'), 'a dropped amount is caught');
});

test('protected facts survive translation untouched', () => {
  const { text, vals } = protectFacts('PF ₹31,200 13 नवंबर को आ गया; पेंशन ₹17,300 नहीं आई।');
  assert.ok(!/\d/.test(text.replace(/⟦\d+⟧/g, '')));
  const fakeTranslated = text.replace('आ गया', 'వచ్చింది').replace('नहीं आई', 'రాలేదు');
  assert.ok(sameFacts(restoreFacts(fakeTranslated, vals), 'PF ₹31,200 13 नवंबर को आ गया; पेंशन ₹17,300 नहीं आई।'));
});
