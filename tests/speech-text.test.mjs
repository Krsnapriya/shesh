import test from 'node:test';
import assert from 'node:assert/strict';
import { toSpoken, hindiNumber, speechChunks } from '../public/speech-text.js';

test('Hindi numbers use Indian grouping', () => {
  assert.equal(hindiNumber(48500), 'अड़तालीस हज़ार पाँच सौ');
  assert.equal(hindiNumber(38500), 'अड़तीस हज़ार पाँच सौ');
  assert.equal(hindiNumber(150000), 'एक लाख पचास हज़ार');
});
test('spoken Hindi has no symbols, digits or raw acronyms', () => {
  const s = toSpoken('₹48,500 का क्लेम 10 नवंबर 2026 को ‘Settled’ दिख रहा है। क्या बैंक मैसेज में PF या EPFO लिखा है?');
  assert.ok(!/[₹\d‘’“”]/.test(s), s);
  assert.ok(s.includes('अड़तालीस हज़ार पाँच सौ रुपये'));
  assert.ok(s.includes('दस नवंबर'));
  assert.ok(s.includes('पी एफ') && s.includes('ई पी एफ ओ'));
});
test('English drafts stay English', () => {
  const s = toSpoken('Please share the UTR for ₹48,500.');
  assert.ok(s.includes('48,500 rupees') && s.includes('U T R'), s);
});
test('long text is chunked at sentence boundaries', () => {
  const long = 'यह एक वाक्य है। '.repeat(30);
  const parts = speechChunks(long);
  assert.ok(parts.length > 1 && parts.every(p => p.length <= 220 && /।$/.test(p)));
});
