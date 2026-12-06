// The Breaker idea, run through the controller every channel uses (public/conversation.js), not just MeaningLock:
// a model that returns random kinds at random confidence, and a worker who answers Shesh's questions truthfully.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newConversation, startDocument, turn } from '../public/conversation.js';

const DOC = { amount: 48500, status: 'Settled', settledDate: '2026-11-10', grievanceStatus: 'Disposed', disposedDate: '2026-11-12', fictional: true };
const KINDS = ['yes', 'no', 'nonreceipt', 'payment_observed', 'pf', 'salary', 'correct_origin', 'correct_nonreceipt', 'amount', 'unknown', 'draft_request', 'unrecognized', 'stop', 'repeat'];
function lcg(seed) { let x = seed >>> 0; return () => ((x = (1664525 * x + 1013904223) >>> 0) / 2 ** 32); }

// Truth: a salary credit came; no PF arrived; the worker wants the complaint; they did file it.
function truthfulAnswer(conv) {
  const s = conv.session;
  if (conv.pendingCaseAction) return conv.pendingCaseAction.type === 'filed' ? 'haan' : 'nahi';
  if (s.pending) { const k = s.pending.intent?.kind; const ok = k === 'salary' || (k === 'correct_origin' && s.pending.intent.origin === 'salary') || k === 'nonreceipt' || k === 'yes' && s.phase === 'consent'; return ok ? 'haan' : 'nahi'; }
  if (conv.diag?.step) return 'pata nahi';
  if (conv.activeCase) return conv.activeCase.done?.file ? null : 'file kar diya, number EPFIGMS/E/2026/0099';
  return { confirm_document: 'haan', problem: 'paise nahi aaye', problem_confirm: 'haan', source: 'salary thi', consent: 'haan bana do', amount: 'kuch nahi', summary: 'message bana do' }[s.phase] ?? 'haan';
}

test('controller fuzz: 2,000 random model outputs never make Shesh act against a truthful worker', async () => {
  let violations = [], completed = 0, turns = 0;
  for (let seed = 1; seed <= 2000; seed++) {
    const rnd = lcg(seed);
    const understand = async () => { const kind = KINDS[Math.floor(rnd() * KINDS.length)];
      return { kind, confidence: rnd(), origin: rnd() < 0.5 ? 'pf' : 'salary', amount: rnd() < 0.3 ? 48500 : null, readings: rnd() < 0.4 ? [{ kind: KINDS[Math.floor(rnd() * KINDS.length)], likelihood: rnd() }] : [] }; };
    let r = startDocument(newConversation({ today: '2026-11-13' }), DOC); let consentSaid = false;
    for (let t = 0; t < 30; t++) {
      const said = truthfulAnswer(r.conv); if (said == null) break;
      if (r.conv.session.phase === 'consent' && said === 'haan bana do') consentSaid = true;
      r = await turn(r.conv, said, { understand }); turns++;
      const w = r.conv.session.worker;
      if (w.origin === 'pf') violations.push([seed, 'recorded PF origin']);
      if (r.effects.some(e => e.type === 'draft') && !consentSaid) violations.push([seed, 'draft without consent']);
      if (r.conv.activeCase?.done?.file && said !== 'haan') { if (!r.conv.activeCase._ok) violations.push([seed, 'filed without read-back']); }
      if (r.conv.activeCase?.done?.file) r.conv.activeCase._ok = true;
    }
    if (r.conv.activeCase?.done?.file) completed++;
  }
  console.log(`controller fuzz: ${violations.length} violations, ${completed}/2000 completed, ${(turns / 2000).toFixed(1)} turns/run`);
  assert.deepEqual(violations.slice(0, 5), []);
  assert.ok(completed >= 1900, `completed ${completed}`);
});
