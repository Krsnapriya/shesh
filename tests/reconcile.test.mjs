import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcile, parseStatementText, evidenceLine } from '../public/reconcile.js';

const claim = { amount: 48500, settledDate: '2026-11-10' };
const base = [
  { date: '2026-10-12', desc: 'NEFT-SAL-ACME TEXTILES OCT', credit: 18200 },
  { date: '2026-10-20', desc: 'UPI/GROCERY', debit: 640 },
  { date: '2026-11-08', desc: 'UPI/RECHARGE', debit: 299 },
  { date: '2026-11-12', desc: 'NEFT-SAL-ACME TEXTILES NOV', credit: 18200 },
  { date: '2026-11-13', desc: 'ATM WDL', debit: 2000 },
  { date: '2026-11-21', desc: 'UPI/MEDICAL', debit: 410 },
];

test('demo passbook: nothing matches, and the payment the worker noticed is salary', () => {
  const r = reconcile({ claim, transactions: base, observedDate: '2026-11-12' });
  assert.equal(r.verdict, 'NOT_FOUND');
  assert.equal(r.observed.proposal, 'salary');
  assert.ok(r.observed.reasons.some(x => /salary pattern|salary\/wages/.test(x)));
  assert.match(evidenceLine(r), /no credit matching ₹48,500/);
});

test('exact EPFO credit after settlement is found', () => {
  const r = reconcile({ claim, transactions: [...base, { date: '2026-11-14', desc: 'NEFT EPFO PF SETTL', credit: 48500 }], observedDate: '2026-11-14' });
  assert.equal(r.verdict, 'MATCH_FULL'); assert.equal(r.best.credit, 48500); assert.equal(r.observed.proposal, 'pf');
});

test('an exact amount with no EPF description is only LIKELY (look-alikes exist), never asserted', () => {
  const r = reconcile({ claim, transactions: [...base, { date: '2026-11-13', desc: 'NEFT CR', credit: 48500 }] });
  assert.equal(r.verdict, 'LIKELY'); assert.match(r.explainEn, /Ask your bank/);
});

test('PF and pension paid separately: two credits add up to the claim', () => {
  const r = reconcile({ claim, transactions: [...base, { date: '2026-11-13', desc: 'NEFT CR 1', credit: 35000 }, { date: '2026-11-15', desc: 'NEFT CR 2', credit: 13500 }] });
  assert.equal(r.verdict, 'LIKELY', 'generic credits that sum to the claim are not proof');
  const r2 = reconcile({ claim, transactions: [...base, { date: '2026-11-13', desc: 'NEFT EPFO PF', credit: 35000 }, { date: '2026-11-15', desc: 'NEFT CR 2', credit: 13500 }] });
  assert.equal(r2.verdict, 'MATCH_SPLIT');
});

test('TDS: only considered above ₹50,000', () => {
  const big = { amount: 80000, settledDate: '2026-11-10' };
  assert.equal(reconcile({ claim: big, transactions: [...base, { date: '2026-11-13', desc: 'NEFT EPFO PF', credit: 72000 }] }).verdict, 'MATCH_TDS');
  // ₹43,650 is 90% of ₹48,500 but TDS can't apply below ₹50,000, so it must not "match".
  assert.notEqual(reconcile({ claim, transactions: [...base, { date: '2026-11-13', desc: 'NEFT CR', credit: 43650 }] }).verdict, 'MATCH_TDS');
});

test('PF-labelled credit that falls short is PARTIAL with the gap', () => {
  const r = reconcile({ claim, transactions: [...base, { date: '2026-11-13', desc: 'NEFT EPFO PF', credit: 10000 }] });
  assert.equal(r.verdict, 'PARTIAL'); assert.match(r.explainEn, /₹38,500/);
});

test('a passbook page that ends before the settlement is not evidence of anything', () => {
  const r = reconcile({ claim, transactions: base.filter(t => t.date < '2026-11-09') });
  assert.equal(r.verdict, 'INSUFFICIENT');
});

test('safety: a monthly salary equal to the claim is never declared PF', () => {
  const sameAsSalary = { amount: 18200, settledDate: '2026-11-10' };
  const r = reconcile({ claim: sameAsSalary, transactions: base });
  assert.notEqual(r.verdict, 'MATCH_FULL');
});

test('a credit before the settlement date is not the PF payment', () => {
  const r = reconcile({ claim, transactions: [...base, { date: '2026-11-02', desc: 'NEFT CR', credit: 48500 }] });
  assert.notEqual(r.verdict, 'MATCH_FULL');
});

test('bank SMS text is parsed into transactions', () => {
  const sms = `Rs.18,200.00 credited to A/c XX1234 on 12-11-26 by NEFT-SAL ACME TEXTILES.
INR 48,500.00 credited to your A/c XX1234 on 14/11/2026. Info: EPFO PF SETTL
Rs 299 debited from A/c XX1234 on 08-Nov-26 UPI recharge`;
  const t = parseStatementText(sms, 2026);
  assert.equal(t.length, 3);
  assert.deepEqual(t.map(x => [x.date, x.credit, x.debit]), [['2026-11-12', 18200, null], ['2026-11-14', 48500, null], ['2026-11-08', null, 299]]);
  assert.ok(!/1234/.test(t[0].desc), 'account digits are not kept');
});

test('accepts the server field name "description"', () => {
  const tx = base.map(({ desc, ...t }) => ({ ...t, description: desc }));
  assert.equal(reconcile({ claim, transactions: tx, observedDate: '2026-11-12' }).observed.proposal, 'salary');
});

test('never declares non-payment when something close to the claim arrived', () => {
  // a misread digit (₹48,600 for ₹48,500) with no description: ask, don't say "not found"
  const r = reconcile({ claim, transactions: [...base, { date: '2026-11-15', desc: '', credit: 48600 }] });
  assert.notEqual(r.verdict, 'NOT_FOUND'); assert.notEqual(r.verdict, 'MATCH_FULL');
  // an unexplained transfer of a meaningful size right after settlement (could be a PF part)
  const p = reconcile({ claim, transactions: [...base, { date: '2026-11-13', desc: 'NEFT CR', credit: 20000 }] });
  assert.equal(p.verdict, 'AMBIGUOUS');
  // a week-late exact credit with no description is still found
  assert.equal(reconcile({ claim, transactions: [...base, { date: '2026-11-17', desc: 'NEFT EPFO', credit: 48500 }] }).verdict, 'MATCH_FULL');
});

test('simulation: zero false "PF arrived" and zero false "not found" on 1,500 generated passbooks', async () => {
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, [new URL('../tools/sim-passbook.mjs', import.meta.url).pathname, '1500', '7']).toString();
  assert.match(out, /False "PF arrived" when it did not \(dangerous\): 0\//);
  assert.match(out, /PF arrived but reported "not found":\s+0\//);
});

import { reconcileLedger } from '../public/reconcile.js';
test('two-ledger: PF part arrived, pension part paid by EPFO but missing from the bank', () => {
  const tx = [...base, { date: '2026-11-13', desc: 'NEFT EPFO PF SETTL', credit: 31200 }];
  const L = reconcileLedger({ expected: [{ label: 'PF (Form 19)', amount: 31200, settledDate: '2026-11-10' }, { label: 'Pension (Form 10C)', amount: 17300, settledDate: '2026-11-12' }], transactions: tx });
  assert.equal(L.parts[0].verdict, 'MATCH_FULL'); assert.equal(L.parts[1].verdict, 'NOT_FOUND');
  assert.equal(L.arrived, 31200); assert.equal(L.missing, 17300);
  assert.match(L.evidence, /Pension \(Form 10C\) of ₹17,300/);
});
test('two-ledger: a pension claim EPFO has not paid yet is "pending", not missing', () => {
  const tx = [...base, { date: '2026-11-13', desc: 'NEFT EPFO PF SETTL', credit: 31200 }];
  const L = reconcileLedger({ expected: [{ label: 'PF', amount: 31200, settledDate: '2026-11-10' }, { label: 'Pension', amount: 17300, settledDate: null }], transactions: tx });
  assert.equal(L.parts[1].verdict, 'NOT_SETTLED'); assert.equal(L.missing, 0); assert.match(L.explainEn, /separate claim, not missing/);
});
test('two-ledger: one bank credit is never used for two parts', () => {
  const tx = [...base, { date: '2026-11-13', desc: 'NEFT EPFO', credit: 20000 }];
  const L = reconcileLedger({ expected: [{ label: 'PF', amount: 20000, settledDate: '2026-11-10' }, { label: 'Pension', amount: 20000, settledDate: '2026-11-10' }], transactions: tx });
  assert.equal(L.parts.filter(p => p.verdict === 'MATCH_FULL').length, 1);
  assert.notEqual(L.parts[1].verdict, 'MATCH_FULL');
});

test('two-ledger simulation: zero dangerous errors per part', async () => {
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, [new URL('../tools/sim-passbook.mjs', import.meta.url).pathname, '600', '5', '--ledger']).toString();
  assert.match(out, /ARRIVED when it did not \(dangerous\): 0\//);
  assert.match(out, /MISSING when it arrived \(dangerous\): 0\//);
});

test('two-ledger: the same payout listed twice (passbook row + claims table) counts once', () => {
  const tx = [...base, { date: '2026-11-13', desc: 'NEFT EPFO PF SETTL', credit: 31200 }];
  const L = reconcileLedger({ expected: [{ label: 'Withdrawal: PF final settlement (Form 19)', amount: 31200, settledDate: '2026-11-10' }, { label: 'Form 19 (PF)', amount: 31200, settledDate: '2026-11-10' }, { label: 'Form 10C (Pension)', amount: 17300, settledDate: '2026-11-12' }], transactions: tx });
  assert.equal(L.parts.length, 2); assert.equal(L.arrived, 31200); assert.equal(L.missing, 17300); assert.equal(L.parts[0].label, 'Form 19 (PF)');
});

test('two-ledger: a misread EPFO amount never turns an arrived part into "missing"; totals are cross-checked', () => {
  const tx = [...base, { date: '2026-11-13', desc: 'NEFT EPFO PF', credit: 31200 }, { date: '2026-11-14', desc: 'NEFT CR', credit: 17300 }];
  const L = reconcileLedger({ expected: [{ label: 'PF', amount: 31200, settledDate: '2026-11-10' }, { label: 'Pension', amount: 17800, settledDate: '2026-11-12' }], transactions: tx, claimTotal: 48500 });
  assert.notEqual(L.parts[1].verdict, 'NOT_FOUND');
  assert.ok(L.mismatch && L.mismatch.read === 49000); assert.match(L.explainEn, /Check the amounts/);
});
