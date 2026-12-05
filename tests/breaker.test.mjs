import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../public/meaninglock.js';
import * as R from '../public/reconcile.js';
import * as C from '../public/casefile.js';
import { runBreaker } from '../public/breaker-core.js';

test('Breaker: no invariant violation beyond the documented known limit (245 attacks + 1,000 random model outputs)', () => {
  const r = runBreaker({ M, R, C, fuzz: 1000, seedIn: 11 });
  assert.deepEqual(r.unexpected.map(f => `${f.category}: ${f.said || f.name}`), []);
  assert.ok(r.total.cases >= 1245);
});
