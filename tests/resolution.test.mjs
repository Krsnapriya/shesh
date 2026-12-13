import test from 'node:test';
import assert from 'node:assert/strict';
process.env.SESSION_KEY = 'test-key'; process.env.PHONE_SALT = 'test-salt';
const R = await import('../public/resolution.js');
const L = await import('../channels/ledger.mjs');
const store = await import('../channels/store.mjs');

let n = 0;
const ev = (actor, type, data = {}) => ({ actor, type, data, at: new Date(Date.UTC(2026, 11, 11) + (n++) * 60000).toISOString() });
const intake = (issue = 'settled_not_received') => [
  ev('shesh', 'intake', { caseId: 'SH-T', issue, lang: 'hi-IN', record: { amount: 28500, source: 'fictional fixture' } }),
  ev('shesh', 'meaning_confirmed', { confirmed: true }), ev('shesh', 'consent', { given: true }), ev('shesh', 'submitted')];
const resolved = (kind = 'payment_reprocessed') => [...intake(), ev('officer', 'accepted'), ev('officer', 'action_recorded', { kind: 'payment_trace' }), ev('officer', 'resolution_returned', { kind })];
const fullyVerified = () => [...resolved(), ev('officer', 'identity_verified', { verified: true, method: 'demo officer' }),
  ev('officer', 'evidence', { kind: 'credit_seen', value: true, source: 'officer' }), ev('callback', 'callback_result', { outcome: 'received', confirmedByReadback: true })];

test('Kleene AND: false wins, unknown blocks, only all-true is true', () => {
  assert.equal(R.and3(true, true, true), true);
  assert.equal(R.and3(true, null, true), null);
  assert.equal(R.and3(null, false, true), false);
});

test('closure needs all six; the authority closing the grievance is not enough', () => {
  const c = R.foldCase(fullyVerified());
  assert.equal(R.predicates(c).R, true); assert.equal(R.headline(c).id, 'verified_closed');
  const onlyAuthority = R.foldCase(resolved());
  assert.equal(R.predicates(onlyAuthority).R, null); assert.equal(R.headline(onlyAuthority).id, 'authority_resolved');
  assert.ok(R.missing(onlyAuthority).some(m => m.k === 'U') && R.missing(onlyAuthority).some(m => m.k === 'V') && R.missing(onlyAuthority).some(m => m.k === 'I'));
});

test('"money not received" on the callback reopens the case even though the authority closed it', () => {
  const c = R.foldCase([...resolved(), ev('callback', 'callback_result', { outcome: 'not_received', confirmedByReadback: true })]);
  assert.equal(R.predicates(c).R, false); assert.equal(R.headline(c).id, 'disputed'); assert.equal(c.disputes, 1);
  assert.throws(() => R.foldCase([...resolved(), ev('callback', 'callback_result', { outcome: 'not_received', confirmedByReadback: true }), ev('callback', 'callback_result', { outcome: 'received', confirmedByReadback: true })]), /No resolution/);
  // The authority must return a new resolution; then a new callback can confirm it.
  const again = R.foldCase([...resolved(), ev('callback', 'callback_result', { outcome: 'not_received', confirmedByReadback: true }), ev('officer', 'resolution_returned', { kind: 'payment_reprocessed' })]);
  assert.equal(R.headline(again).id, 'authority_resolved');
});

test('a resolution that does not address the problem is flagged, not closed', () => {
  const c = R.foldCase(resolved('closed_without_action'));
  assert.equal(R.predicates(c).G, false); assert.equal(R.headline(c).id, 'resolution_mismatch');
  assert.equal(R.predicates(R.foldCase(resolved('documents_requested'))).G, false);
});

test('citizen says yes but there is no independent evidence: confirmed, not verified', () => {
  const c = R.foldCase([...resolved(), ev('officer', 'identity_verified', { verified: true }), ev('callback', 'callback_result', { outcome: 'received', confirmedByReadback: true })]);
  assert.equal(R.predicates(c).V, null); assert.equal(R.predicates(c).R, null); assert.equal(R.headline(c).id, 'citizen_confirmed');
  // The citizen's own word is not independent evidence.
  const own = R.foldCase([...resolved(), ev('officer', 'identity_verified', { verified: true }), ev('shesh', 'evidence', { kind: 'credit_seen', value: true, source: 'citizen' }), ev('callback', 'callback_result', { outcome: 'received', confirmedByReadback: true })]);
  assert.equal(R.predicates(own).V, null);
});

test('who may record what: Shesh never verifies identity; the officer cannot speak for the citizen', () => {
  assert.throws(() => R.foldCase([...resolved(), ev('shesh', 'identity_verified', { verified: true })]), /shesh may not record identity_verified/);
  assert.throws(() => R.foldCase([...resolved(), ev('officer', 'callback_result', { outcome: 'received', confirmedByReadback: true })]), /officer may not record callback_result/);
  assert.throws(() => R.foldCase([...resolved(), ev('shesh', 'evidence', { kind: 'credit_seen', value: true, source: 'officer' })]), /Shesh cannot record officer evidence/);
});

test('order is enforced: no submission without confirmation and consent; no resolution before acceptance', () => {
  assert.throws(() => R.foldCase([ev('shesh', 'intake', { caseId: 'X', issue: 'settled_not_received' }), ev('shesh', 'consent', { given: true }), ev('shesh', 'submitted')]), /confirmed the problem/);
  assert.throws(() => R.foldCase([...intake(), ev('officer', 'resolution_returned', { kind: 'payment_reprocessed' })]), /Accept the case/);
  assert.throws(() => R.foldCase([ev('shesh', 'consent', { given: true })]), /first event must be the intake/);
});

test('an unconfirmed callback answer never closes the case', () => {
  const c = R.foldCase([...resolved(), ev('officer', 'identity_verified', { verified: true }), ev('officer', 'evidence', { kind: 'credit_seen', value: true, source: 'officer' }), ev('callback', 'callback_result', { outcome: 'received', confirmedByReadback: false })]);
  assert.equal(R.predicates(c).U, null); assert.notEqual(R.headline(c).id, 'verified_closed');
});

test('random event sequences: R is true only when all six predicates are true, and never from an invalid sequence', () => {
  let x = 7; const rnd = k => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) % k; };  // mulberry32
  const pool = [() => ev('shesh', 'meaning_confirmed', { confirmed: rnd(3) > 0 }), () => ev('shesh', 'consent', { given: rnd(3) > 0 }), () => ev('shesh', 'submitted'),
    () => ev('officer', 'accepted'), () => ev('officer', 'identity_verified', { verified: rnd(3) > 0 }), () => ev('officer', 'action_recorded', { kind: 'trace' }),
    () => ev('officer', 'resolution_returned', { kind: R.RESOLUTION_KINDS[rnd(R.RESOLUTION_KINDS.length)] }),
    () => ev(['officer', 'shesh'][rnd(2)], 'evidence', { kind: 'credit_seen', value: rnd(3) > 0, source: ['document', 'officer', 'citizen'][rnd(3)] }),
    () => ev('callback', 'callback_result', { outcome: ['received', 'not_received', 'unclear'][rnd(3)], confirmedByReadback: rnd(3) > 0 }),
    () => ev(['shesh', 'citizen', 'officer'][rnd(3)], ['identity_verified', 'callback_result', 'submitted'][rnd(3)], {})];
  let trueCount = 0;
  for (let i = 0; i < 4000; i++) {
    let evs = [ev('shesh', 'intake', { caseId: 'R' + i, issue: Object.keys(R.FITS)[rnd(5)] })];
    for (let k = 0; k < 40; k++) { const e = pool[rnd(pool.length)](); try { R.foldCase([...evs, e]); evs.push(e); } catch { /* refused, as the ledger would */ } }
    const p = R.predicates(R.foldCase(evs));
    const all = [p.I, p.M, p.A, p.G, p.V, p.U].every(v => v === true);
    assert.equal(p.R === true, all);
    if (p.R === true) { trueCount++; assert.equal(R.headline(R.foldCase(evs)).id, 'verified_closed'); }
  }
  assert.ok(trueCount > 0, 'the generator reaches verified closure sometimes');
});

test('callback: a yes is only accepted after a read-back; two unclear answers hand over to a person', () => {
  let s = R.startCallback('SH-261211-ABC123', 'hi-IN');
  assert.doesNotMatch(s.say, /₹|\d{3,}/, 'the callback names the case, never an amount');
  let r = R.callbackStep(s.cb, 'हाँ, आ गए'); assert.equal(r.event, undefined); assert.match(r.say, /सही है/);
  r = R.callbackStep(r.cb, 'हाँ'); assert.deepEqual(r.event.data, { outcome: 'received', confirmedByReadback: true });
  // misheard read-back ("no") → asks again, does not record
  r = R.callbackStep(R.startCallback('X', 'hi-IN').cb, 'आ गए'); r = R.callbackStep(r.cb, 'नहीं'); assert.equal(r.event, undefined);
  r = R.callbackStep(r.cb, 'हम्म'); assert.deepEqual(r.event.data, { outcome: 'unclear', confirmedByReadback: false });
  // Telugu: not received, confirmed
  r = R.callbackStep(R.startCallback('X', 'te-IN').cb, 'ఇంకా రాలేదు'); r = R.callbackStep(r.cb, 'అవును');
  assert.deepEqual(r.event.data, { outcome: 'not_received', confirmedByReadback: true }); assert.match(r.say, /దీన్ని మూసివేయరు/);
  // mixed and don't-know answers are never a yes
  assert.equal(R.hearYesNo('हाँ नहीं'), 'unclear'); assert.equal(R.hearOutcome('पता नहीं'), 'unclear'); assert.equal(R.hearOutcome('अभी तक नहीं आए'), 'not_received');
});

test('ledger: hash chain detects any edit, the order is kept, stale writers are refused', async () => {
  const id = L.newCaseId(new Date('2026-12-11'));
  let seq = 0;
  for (const e of fullyVerified()) { const d = e.type === 'intake' ? { ...e.data, caseId: id } : e.data; await L.append(id, { ...e, data: d }, seq++); }
  const events = await L.read(id);
  assert.equal(L.verify(events).ok, true);
  assert.equal(R.predicates(R.foldCase(events)).R, true);
  assert.ok((await L.list()).includes(id));
  const tampered = structuredClone(events); tampered[4].data = { kind: 'something else' };
  assert.deepEqual(L.verify(tampered), { ok: false, brokenAt: 4 });
  const dropped = events.filter((_, i) => i !== 2);
  assert.equal(L.verify(dropped).ok, false);
  await assert.rejects(L.append(id, { actor: 'officer', type: 'note', data: {} }, 3), e => e.status === 409);
  await assert.rejects(L.append(id, { actor: 'shesh', type: 'identity_verified', data: { verified: true } }, events.length), e => e.status === 422);
  assert.equal((await L.read(id)).length, events.length, 'refused events are not stored');
  // stored tampering is caught on the next append
  await store.saveAny('case', id, tampered, 600);
  await assert.rejects(L.append(id, { actor: 'officer', type: 'note', data: {} }, tampered.length), e => e.status === 500);
});

test('canonical serialisation does not depend on key order', () => {
  assert.equal(L.canonical({ b: 1, a: { d: 2, c: [3, { f: 4, e: 5 }] } }), L.canonical({ a: { c: [3, { e: 5, f: 4 }], d: 2 }, b: 1 }));
});

test('IdentityResolve guides from yes/no only; never verifies identity; never asks for digits', async () => {
  const R = await import('../public/resolution.js');
  for (const q of R.IDENTITY_QUESTIONS) assert.match(q.hi, /हाँ या नहीं|हाँ\s*या\s*नहीं/);
  assert.match(R.IDENTITY_QUESTIONS[0].hi, /नंबर मत बोलिए/);
  assert.equal(R.identityGuide({ knowsUan: false, mobileLinked: true }).steps[0].to, 'epfo_member_portal');
  assert.equal(R.identityGuide({ knowsUan: false, mobileLinked: false, employerReachable: true }).steps[0].to, 'employer');
  assert.equal(R.identityGuide({ mobileLinked: false, employerReachable: false }).steps[0].to, 'epfo_office');
  assert.equal(R.identityGuide({}).steps[0].to, 'help_desk');
  for (const a of [{}, { knowsUan: true }, { knowsUan: false, mobileLinked: false }]) {
    const g = R.identityGuide(a); assert.equal(g.verifiesIdentity, false); assert.deepEqual(g.collects, []);
  }
  // Guidance never sets I: identity stays unknown until an officer records it.
  const c = R.foldCase([{ seq: 0, at: '2026-12-11T00:00:00Z', actor: 'shesh', type: 'intake', data: { caseId: 'SH-1', issue: 'settled_not_received' } }]);
  assert.equal(R.predicates(c).I, null);
});

test('guest ID: matched to a member only after identity is verified, last 4 UAN digits only, once', () => {
  const m = ev('officer', 'member_matched', { uanLast4: '4321', method: 'In person: Aadhaar card and UAN card seen' });
  assert.equal(R.foldCase(intake()).member, null);
  assert.throws(() => R.foldCase([...intake(), m]), /Verify the caller/);
  const ok = [...intake(), ev('officer', 'identity_verified', { verified: true })];
  assert.throws(() => R.foldCase([...ok, ev('officer', 'member_matched', { uanLast4: '100123454321' })]), /last 4/);
  assert.equal(R.foldCase([...ok, m]).member.uanLast4, '4321');
  assert.throws(() => R.foldCase([...ok, m, m]), /already matched/);
});

test('deny: only with a known reason, after submission, and nothing but notes afterwards', () => {
  assert.throws(() => R.foldCase([...intake(), ev('officer', 'rejected', { reason: 'because' })]), /reason/);
  const c = R.foldCase([...intake(), ev('officer', 'rejected', { reason: 'duplicate' })]);
  assert.equal(R.headline(c).id, 'rejected');
  assert.throws(() => R.foldCase([...intake(), ev('officer', 'rejected', { reason: 'duplicate' }), ev('officer', 'accepted')]), /denied/);
  R.foldCase([...intake(), ev('officer', 'rejected', { reason: 'duplicate' }), ev('officer', 'note', { text: 'told the member' })]);
});
