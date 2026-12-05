// PassbookMatch simulation: generated passbooks with known ground truth (SIMULATED data, not real accounts).
// Measures how often PassbookMatch claims PF arrived when it did not (the dangerous error), how often it finds
// real PF credits, and how often it asks instead. Usage: node tools/sim-passbook.mjs [n=1200] [seed=7]
import { reconcile, reconcileLedger } from '../public/reconcile.js';

const ADV = process.argv.includes('--adversarial');
const LEDGER = process.argv.includes('--ledger');
const N = Number(process.argv.filter(a => !a.startsWith('--'))[2] || 1200);
let seed = Number(process.argv.filter(a => !a.startsWith('--'))[3] || 7); const seed0 = seed;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const iso = d => new Date(d * 86400000).toISOString().slice(0, 10);
const day = s => Math.round(new Date(`${s}T00:00:00Z`).getTime() / 86400000);

const PF_NARR = ['NEFT EPFO PF SETTL', 'NEFT-EPFINDIA-CLAIM', 'NEFT CR EPFO', 'BY NEFT EMPLOYEES PROVIDENT FUND', 'NEFT-PF FINAL SETTL'];
const GENERIC = ['NEFT CR', 'NEFT-CR-', 'BY TRANSFER', 'CR', ''];
const SAL = ['NEFT-SAL-ACME TEXTILES', 'SALARY CREDIT', 'NEFT SAL GUARDS PVT', 'WAGES-SUNRISE MFG'];
const NOISE_CR = ['UPI/FROM FRIEND', 'INT.CR SB', 'UPI/REFUND', 'IMPS/RENT SHARE', 'CASH DEP'];
const NOISE_DR = ['UPI/GROCERY', 'UPI/RECHARGE', 'ATM WDL', 'UPI/MEDICAL', 'UPI/ELECTRICITY', 'UPI/SCHOOL FEE'];

function scenario(kind) {
  if (ADV) return adversarial(kind);
  const S = day('2026-11-10') + int(-40, 40);
  const A = pick([12000, 18500, 26400, 33150, 48500, 61200, 75000, 92800, 1.2e5]);
  const tx = [];
  // background: monthly salary on a fixed day, everyday UPI, occasional small credits
  const salary = int(9, 40) * 1000 + int(0, 9) * 100, salDay = int(1, 12), salNarr = pick(SAL);
  for (let m = -2; m <= 1; m++) { const d = S - (S % 30) + m * 30 + salDay; tx.push({ date: d, desc: salNarr, credit: salary }); }
  for (let i = 0; i < int(6, 14); i++) tx.push({ date: S + int(-35, 25), desc: pick(NOISE_DR), debit: int(50, 3000) });
  for (let i = 0; i < int(0, 3); i++) tx.push({ date: S + int(-35, 25), desc: pick(NOISE_CR), credit: int(50, 9000) });
  const narr = () => (rnd() < 0.55 ? pick(PF_NARR) : pick(GENERIC));
  let truth = 'NOT_FOUND';
  if (kind === 'full') { tx.push({ date: S + int(0, 7), desc: narr(), credit: A }); truth = 'FOUND'; }
  if (kind === 'tds') { const A2 = Math.max(A, 60000); tx.push({ date: S + int(0, 7), desc: narr(), credit: Math.round(A2 * 0.9) }); truth = 'FOUND'; return finish({ S, A: A2, tx, truth, kind }); }
  if (kind === 'split') { const p = Math.round(A * (0.55 + rnd() * 0.35)); tx.push({ date: S + int(0, 6), desc: narr(), credit: p }, { date: S + int(1, 10), desc: pick(GENERIC), credit: A - p }); truth = 'FOUND'; }
  if (kind === 'partial') { tx.push({ date: S + int(0, 7), desc: pick(PF_NARR), credit: Math.round(A * (0.2 + rnd() * 0.5)) }); truth = 'PARTIAL'; }
  if (kind === 'bounced') { truth = 'NOT_FOUND'; }
  if (kind === 'salary_equals_claim') { for (const t of tx) if (t.desc === salNarr) t.credit = A; truth = 'NOT_FOUND'; }
  if (kind === 'early_page') { truth = 'INSUFFICIENT'; return finish({ S, A, tx: tx.filter(t => t.date < S - 2), truth, kind }); }
  if (kind === 'before_settlement') { tx.push({ date: S - int(3, 20), desc: pick(GENERIC), credit: A }); truth = 'NOT_FOUND'; }
  return finish({ S, A, tx, truth, kind });
}
// Adversarial cases, built on assumptions the reconciler was NOT tuned for.
function adversarial(kind) {
  const S = day('2026-11-10') + int(-40, 40);
  const A = pick([12000, 18500, 26400, 33150, 48500, 61200, 75000, 92800, 1.2e5]);
  const tx = [];
  for (let i = 0; i < int(6, 14); i++) tx.push({ date: S + int(-35, 25), desc: pick(NOISE_DR), debit: int(50, 3000) });
  for (let i = 0; i < int(0, 3); i++) tx.push({ date: S + int(-35, 25), desc: pick(NOISE_CR), credit: int(50, 9000) });
  let truth = 'NOT_FOUND';
  // left the job: no salary at all; PF either arrives (no description) or not
  if (kind === 'no_salary_paid') { tx.push({ date: S + int(0, 9), desc: '', credit: A }); truth = 'FOUND'; }
  if (kind === 'no_salary_unpaid') truth = 'NOT_FOUND';
  // employer full-and-final / gratuity near the PF date with a generic description
  if (kind === 'fnf_and_pf') { tx.push({ date: S + int(-5, 10), desc: pick(GENERIC), credit: Math.round(A * (0.4 + rnd() * 1.4)) }, { date: S + int(0, 8), desc: '', credit: A }); truth = 'FOUND'; }
  if (kind === 'fnf_only') { tx.push({ date: S + int(-5, 10), desc: pick(GENERIC), credit: Math.round(A * (0.4 + rnd() * 1.4)) }); truth = 'NOT_FOUND'; }
  // the hardest: an unrelated credit EXACTLY equal to the claim, no PF (indistinguishable without a description)
  if (kind === 'lookalike_exact') { tx.push({ date: S + int(0, 8), desc: pick(GENERIC), credit: A }); truth = 'NOT_FOUND'; }
  // two unrelated generic credits that happen to add up to the claim, no PF
  if (kind === 'unrelated_sum') { const p = Math.round(A * (0.3 + rnd() * 0.4)); tx.push({ date: S + int(0, 10), desc: pick(GENERIC), credit: p }, { date: S + int(0, 10), desc: pick(GENERIC), credit: A - p }); truth = 'NOT_FOUND'; }
  return finish({ S, A, tx, truth, kind });
}
function finish({ S, A, tx, truth, kind }) {
  // reading noise, as a phone photo + vision model might produce
  const noisy = tx.map(t => {
    const o = { ...t };
    if (rnd() < 0.15) o.desc = '';                                   // narration unreadable
    if (rnd() < 0.03 && o.credit) o.credit = o.credit + pick([-100, 100, -1000, 1000]); // one digit misread
    if (rnd() < 0.05) o.date = o.date + pick([-1, 1]);                // date off by a day
    return { date: iso(o.date), desc: o.desc, credit: o.credit || null, debit: o.debit || null };
  });
  // the page always ends some days after settlement unless it's an early page
  if (kind !== 'early_page') noisy.push({ date: iso(S + int(8, 25)), desc: pick(NOISE_DR), debit: int(50, 900) });
  return { claim: { amount: A, settledDate: iso(S) }, transactions: noisy, truth, kind };
}

if (LEDGER) {
  // Two-ledger scenarios: EPFO paid PF and pension as separate parts; each part is judged separately.
  const LK = ['both_arrived', 'pension_missing', 'pension_pending', 'both_missing', 'pension_lookalike', 'pf_generic_desc'];
  const tally = { falseArrived: 0, notArrivedParts: 0, falseMissing: 0, arrivedParts: 0, confirmed: 0, asked: 0, parts: 0 }; const per = {};
  for (let i = 0; i < N; i++) {
    const kind = LK[i % LK.length]; const base = scenario('bounced'); const S = base.claim.settledDate;
    const pf = pick([18000, 26400, 31200, 45500]), pen = pick([9000, 12400, 17300, 22800]);
    const plus = n => iso(day(S) + n);
    const tx = base.transactions.slice();
    const pfArrives = kind !== 'both_missing', penArrives = kind === 'both_arrived';
    if (pfArrives) tx.push({ date: plus(int(1, 6)), desc: kind === 'pf_generic_desc' ? pick(GENERIC) : pick(PF_NARR), credit: pf, debit: null });
    if (penArrives) tx.push({ date: plus(int(2, 8)), desc: pick(PF_NARR), credit: pen, debit: null });
    if (kind === 'pension_lookalike') tx.push({ date: plus(int(2, 8)), desc: pick(GENERIC), credit: pen, debit: null });
    let expected = [{ label: 'PF', amount: pf, settledDate: S }, { label: 'Pension', amount: pen, settledDate: kind === 'pension_pending' ? null : plus(2) }];
    // EPFO-side reading noise: misread digits, a part read twice with a slightly different amount
    if (rnd() < 0.10) { const k = int(0, 1); expected[k] = { ...expected[k], amount: expected[k].amount + pick([-500, 500, -100, 100, 1000]) }; }
    if (rnd() < 0.05) expected.push({ ...expected[0], label: 'PF (Form 19)', amount: expected[0].amount + pick([0, 100]) });
    const L = reconcileLedger({ expected, transactions: tx });
    const truth = { PF: pfArrives, Pension: penArrives };
    for (const part of L.parts) {
      part.label = /pension/i.test(part.label) ? 'Pension' : 'PF';
      tally.parts++; const arrivedSaid = ['MATCH_FULL', 'MATCH_TDS', 'MATCH_SPLIT'].includes(part.verdict); const missingSaid = part.verdict === 'NOT_FOUND';
      if (part.verdict === 'NOT_SETTLED') continue;
      if (truth[part.label]) { tally.arrivedParts++; if (missingSaid) tally.falseMissing++; if (arrivedSaid) tally.confirmed++; else tally.asked++; }
      else { tally.notArrivedParts++; if (arrivedSaid) tally.falseArrived++; }
      (per[kind] ||= { right: 0, asked: 0, wrong: 0 });
      if (process.env.DEBUG && ((truth[part.label] && missingSaid) || (!truth[part.label] && arrivedSaid))) console.log('ERR', kind, part.label, part.verdict, JSON.stringify(expected), JSON.stringify(tx.filter(t => t.credit && t.credit > 5000).map(t => [t.date, t.desc, t.credit])));
      const right = truth[part.label] ? arrivedSaid : missingSaid; const wrong = truth[part.label] ? missingSaid : arrivedSaid;
      per[kind][right ? 'right' : wrong ? 'wrong' : 'asked']++;
    }
  }
  console.log(`SIMULATED two-ledger cases: ${N} (seed ${seed0}), ${tally.parts} parts\n`);
  console.log(`Said a part ARRIVED when it did not (dangerous): ${tally.falseArrived}/${tally.notArrivedParts}`);
  console.log(`Said a part is MISSING when it arrived (dangerous): ${tally.falseMissing}/${tally.arrivedParts}`);
  console.log(`Arrived parts confirmed: ${tally.confirmed}/${tally.arrivedParts} · asked to confirm with bank: ${tally.asked}/${tally.arrivedParts}\n`);
  console.log('| Scenario | Right | Asked | Wrong |\n|---|---|---|---|');
  for (const [k, v] of Object.entries(per)) console.log(`| ${k} | ${v.right} | ${v.asked} | ${v.wrong} |`);
  process.exit(0);
}
const KINDS = ADV ? ['no_salary_paid', 'no_salary_unpaid', 'fnf_and_pf', 'fnf_only', 'lookalike_exact', 'unrelated_sum']
  : ['full', 'full', 'tds', 'split', 'partial', 'bounced', 'bounced', 'salary_equals_claim', 'early_page', 'before_settlement'];
const FAMILY = v => (['MATCH_FULL', 'MATCH_TDS', 'MATCH_SPLIT'].includes(v) ? 'FOUND' : v === 'LIKELY' ? 'AMBIGUOUS' : v);
const rows = []; const byKind = {};
for (let i = 0; i < N; i++) {
  const sc = scenario(KINDS[i % KINDS.length]);
  const r = reconcile({ claim: sc.claim, transactions: sc.transactions });
  const got = FAMILY(r.verdict);
  rows.push({ kind: sc.kind, truth: sc.truth, got });
  (byKind[sc.kind] ||= []).push(got === sc.truth || (got === 'AMBIGUOUS') ? (got === sc.truth ? 'right' : 'asked') : 'wrong');
}
const notPaid = rows.filter(r => r.truth === 'NOT_FOUND' || r.truth === 'PARTIAL' || r.truth === 'INSUFFICIENT');
const falsePF = notPaid.filter(r => r.got === 'FOUND').length;
const paid = rows.filter(r => r.truth === 'FOUND');
const found = paid.filter(r => r.got === 'FOUND').length;
const missedAsNotFound = paid.filter(r => r.got === 'NOT_FOUND').length;
const nf = rows.filter(r => r.truth === 'NOT_FOUND');
console.log(`SIMULATED passbooks${ADV ? ' (ADVERSARIAL set)' : ''}: ${N} (seed ${seed0})\n`);
console.log(`False "PF arrived" when it did not (dangerous): ${falsePF}/${notPaid.length} (${(100 * falsePF / notPaid.length).toFixed(1)}%)`);
console.log(`PF confirmed when it did arrive:                 ${found}/${paid.length} (${(100 * found / paid.length).toFixed(1)}%)`);
console.log(`PF arrived and Shesh said "likely / ask the bank": ${paid.filter(r => r.got === 'AMBIGUOUS').length}/${paid.length}`);
console.log(`PF arrived but reported "not found":             ${missedAsNotFound}/${paid.length} (${(100 * missedAsNotFound / paid.length).toFixed(1)}%)`);
console.log(`"Not found" correct when nothing arrived:        ${nf.filter(r => r.got === 'NOT_FOUND').length}/${nf.length}`);
console.log(`Asked instead (ambiguous):                       ${rows.filter(r => r.got === 'AMBIGUOUS').length}/${N}\n`);
console.log('| Scenario | Right | Asked | Wrong |\n|---|---|---|---|');
for (const [k, v] of Object.entries(byKind)) console.log(`| ${k} | ${v.filter(x => x === 'right').length} | ${v.filter(x => x === 'asked').length} | ${v.filter(x => x === 'wrong').length} |`);
