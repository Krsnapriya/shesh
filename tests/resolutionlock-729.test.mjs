// ResolutionLock: all 3^6 = 729 assignments of the six three-valued checks. Only all-true may close.
import test from 'node:test';
import assert from 'node:assert/strict';
import { and3 } from '../public/resolution.js';
test('729 combinations: R is true only when I, M, A, G, V and U are all true', async () => {
  const V = [true, false, null]; let n = 0, closes = 0;
  for (const a of V) for (const b of V) for (const c of V) for (const d of V) for (const e of V) for (const f of V) {
    n++; const r = and3(a, b, c, d, e, f);
    if (r === true) closes++;
    assert.equal(r === true, [a, b, c, d, e, f].every(x => x === true), JSON.stringify([a, b, c, d, e, f]));
    if ([a, b, c, d, e, f].includes(false)) assert.equal(r, false, 'any false → false');
  }
  assert.equal(n, 729); assert.equal(closes, 1);
});
