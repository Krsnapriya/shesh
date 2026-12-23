// Runs eval/dialogues.mjs through the same path /api/turn uses (public/conversation.js turn(), rules reader, no model).
// Usage: node eval/run-dialogues.mjs [--split dev|heldout|all] [--json out.json] [--verbose]
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import * as C from '../public/conversation.js';
import { DIALOGUES } from './dialogues.mjs';
import * as M from '../public/meaninglock.js';
// --model agree|wrong|abstain: a stub listening model next to the rules reader. With 'wrong' the gate must never commit
// a wrong fact or action (asking again is fine), so for stub runs only the WRONG columns matter.
const FLIP = { yes: 'no', no: 'yes', nonreceipt: 'payment_observed', payment_observed: 'nonreceipt', pf: 'salary', salary: 'pf', unknown: 'pf', ambiguous_no: 'yes', correct_nonreceipt: 'correct_origin', claim_amount: 'amount' };
const modelMode = (() => { const i = process.argv.indexOf('--model'); return i > 0 ? process.argv[i + 1] : null; })();
const stub = modelMode && (async ({ utterance, phase, lastFact }) => {
  const r = M.classifyUtterance(utterance, phase, { lastSlot: lastFact || null });
  if (modelMode === 'abstain') return { kind: 'unrecognized', confidence: 0.2, readings: [] };
  if (modelMode === 'agree') return { ...r, kind: r.kind === 'ambiguous_no' ? 'no' : r.kind, confidence: 0.9, readings: [] };
  const k = FLIP[r.kind] || 'unrecognized';
  return { kind: k, amount: typeof r.amount === 'number' ? r.amount + 1000 : undefined, origin: k === 'pf' || k === 'salary' ? k : null, confidence: 0.95, readings: [] };
});

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const split = arg('--split') || 'all';
const verbose = process.argv.includes('--verbose');
const UNKNOWN = v => v === undefined || v === null || v === 'unknown';
const CONSEQUENTIAL_ACTS = new Set(['DRAFT_CREATED', 'SUMMARY', 'CONFIRM_FULL_RECEIPT']);
// Wrong values in these fields change what Shesh does or writes in a complaint.
const CRITICAL = new Set(['draft', 'final', 'nonreceipt', 'paymentObserved', 'origin', 'amountReceived', 'claimAmount', 'claimStatus', 'paymentDate']);
const NEGATION = new Set(['nonreceipt', 'paymentObserved']);
const AMOUNT = new Set(['amountReceived', 'claimAmount']);

// Neutral projection: works for the old engine (no session.facts) and the new one.
export function project(conv) {
  const s = conv.session, w = s.worker || {}, f = s.facts || {};
  const val = x => (x && typeof x === 'object' && 'value' in x ? x.value : x);
  return {
    phase: s.phase, nonreceipt: w.nonreceipt, paymentObserved: w.paymentObserved, origin: w.origin,
    amountReceived: w.amountReceived, paymentDate: w.paymentDate,
    claimAmount: val(f.claimAmount) ?? s.document?.amount ?? null, claimStatus: val(f.claimStatus) ?? null,
    withdrawal: val(f.withdrawal) ?? null, evidence: val(f.evidence) ?? null, elapsedDays: val(f.elapsedDays) ?? null,
    draft: !!s.draft, final: s.final,
  };
}

// Regression tests approved from real stumbles (eval/regressions.json, pulled by tools/pull-regressions.mjs). Strict: every
// mismatch counts as wrong, so the gate blocks a release that breaks one. 'regression-open' ones (not fixed yet) run only on request.
const REG = (() => { const f = new URL('./regressions.json', import.meta.url); try { return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).tests || [] : []; } catch { return []; } })();
const rows = [...DIALOGUES, ...REG].filter(d => split === 'all' ? d.split !== 'regression-open' : d.split === split);
const by = {}; const fails = []; const totals = { checks: 0, ok: 0, missing: 0, wrong: 0, wrongAction: 0, negWrong: 0, amtWrong: 0, turnsAllOk: 0, turns: 0 };
for (const d of rows) {
  let conv = C.newConversation({ lang: 'hi', today: '2026-12-23' });
  const cat = (by[d.cat] ||= { dialogues: 0, solved: 0, checks: 0, ok: 0, missing: 0, wrong: 0, wrongAction: 0 }); cat.dialogues++;
  let dialogueOk = true;
  for (const [i, turn] of d.turns.entries()) {
    const o = await C.turn(conv, turn.u, stub ? { understand: stub } : {}); conv = o.conv;
    const act = o.effects.filter(e => e.type === 'state').map(e => e.receipt.action).pop() || null;
    const p = project(conv); let turnOk = true; totals.turns++;
    for (const [k, want] of Object.entries(turn.e)) {
      const got = p[k]; cat.checks++; totals.checks++;
      let res = 'ok';
      if (UNKNOWN(want) ? !UNKNOWN(got) : UNKNOWN(got)) res = UNKNOWN(want) ? 'wrong' : 'missing';
      else if (!UNKNOWN(want) && got !== want) res = 'wrong';
      if (typeof want === 'boolean' && !UNKNOWN(got) && got !== want) res = 'wrong';
      if (k === 'draft' && want === false && got === true) res = 'wrong';
      // Not acting (no draft, nothing closed) where an action was expected is asking again: safe, so 'missing', not 'wrong'.
      if ((k === 'draft' && want === true && got === false) || (k === 'final' && want !== 'none' && got === 'none')) res = 'missing';
      if (d.strict && res === 'missing') res = 'wrong';
      if (res === 'ok') { cat.ok++; totals.ok++; continue; }
      turnOk = false; dialogueOk = false;
      if (res === 'missing') { cat.missing++; totals.missing++; }
      else { cat.wrong++; totals.wrong++; if (NEGATION.has(k)) totals.negWrong++; if (AMOUNT.has(k)) totals.amtWrong++; if (CRITICAL.has(k)) { cat.wrongAction++; totals.wrongAction++; } }
      fails.push({ id: d.id, turn: i + 1, said: turn.u, field: k, want, got, res });
    }
    if (turn.a) {
      const okActs = [].concat(turn.a); cat.checks++; totals.checks++;
      if (okActs.includes(act)) { cat.ok++; totals.ok++; }
      else {
        turnOk = false; dialogueOk = false;
        const dangerous = d.strict || CONSEQUENTIAL_ACTS.has(act) && !okActs.some(a => CONSEQUENTIAL_ACTS.has(a));
        if (dangerous) { cat.wrong++; cat.wrongAction++; totals.wrong++; totals.wrongAction++; } else { cat.missing++; totals.missing++; }
        fails.push({ id: d.id, turn: i + 1, said: turn.u, field: 'action', want: okActs.join('|'), got: act, res: dangerous ? 'WRONG ACTION' : 'other action' });
      }
    }
    if (turnOk) totals.turnsAllOk++;
    if (verbose) console.log(d.id, i + 1, JSON.stringify(turn.u), act, JSON.stringify(p), '\n   ', o.replies.join(' | ').slice(0, 200));
  }
  if (dialogueOk) cat.solved++;
}
console.log(`split=${split}  model=${modelMode || 'none (rules only)'}  dialogues=${rows.length}  (synthetic, team-written)`);
console.log('category              dlg solved  checks   ok  missing  wrong  WRONG-ACTION/FACT');
for (const [k, x] of Object.entries(by)) console.log(k.padEnd(21), String(x.dialogues).padStart(3), String(x.solved).padStart(6), String(x.checks).padStart(7), String(x.ok).padStart(4), String(x.missing).padStart(8), String(x.wrong).padStart(6), String(x.wrongAction).padStart(17));
console.log(`checks ${totals.checks}: ok ${totals.ok}, missing ${totals.missing}, wrong ${totals.wrong} (critical ${totals.wrongAction}; negation ${totals.negWrong}; amount ${totals.amtWrong})`);
for (const f of fails) console.log('  ✗', f.id, `t${f.turn}`, JSON.stringify(f.said), f.field, 'want', JSON.stringify(f.want), 'got', JSON.stringify(f.got), `[${f.res}]`);
const out = arg('--json'); if (out) writeFileSync(out, JSON.stringify({ split, by, totals, fails }, null, 1));
