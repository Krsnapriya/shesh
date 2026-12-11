// The on-device document reader (providers/ocr.mjs): pure parsers always; real Tesseract on the fictional samples when installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isoDate, amountsIn, parseClaimPage, parseEpfoPayouts, ocrAvailable, readClaimPage, readEpfoPage, readStatementPage } from '../providers/ocr.mjs';
import { SAMPLE_READS } from '../public/fixture.js';

test('ocr parsers: Indian dates and rupee amounts', () => {
  assert.equal(isoDate('Settled on 10/11/2026'), '2026-11-10');
  assert.equal(isoDate('02.12.2026'), '2026-12-02');
  assert.equal(isoDate('5 Dec 2026'), '2026-12-05');
  assert.equal(isoDate('nothing'), null);
  assert.deepEqual(amountsIn('Amount %48,500'), [48500]);
  assert.deepEqual(amountsIn('Rs. 1,23,456.00'), [123456]);
});

test('ocr parsers: a claim page; the page title is not the status, a missing field stays null', () => {
  const r = parseClaimPage('Member Claim Status\nClaim ID DEMO-PF-77\nForm 19 - PF final settlement\nClaim amount Rs. 31,750\nClaim status Settled\nDate of settlement 02/12/2026\nGrievance X\nGrievance status: Closed\nClosed on: 05/12/2026\nReply: Claim settled. Grievance closed.');
  assert.equal(r.amount, 31750); assert.equal(r.status, 'Settled'); assert.equal(r.settledDate, '2026-12-02');
  assert.equal(r.grievanceStatus, 'Closed'); assert.equal(r.disposedDate, '2026-12-05'); assert.equal(r.claimId, 'DEMO-PF-77');
  assert.equal(parseClaimPage('Claim Status\nClaim ID ABC12345').status, null);
});

test('ocr parsers: payouts keep PF and pension apart; a 31,200 amount is not "Form 31"', () => {
  const r = parseEpfoPayouts('DEMO-PF-01A Form 19 (PF) 31,200 Settled 10-11-2026\nDEMO-PF-01B Form 10C (Pension) 17,300 Settled 12-11-2026');
  assert.deepEqual(r.payouts.map(p => [p.type, p.amount, p.settledDate]), [['pf', 31200, '2026-11-10'], ['pension', 17300, '2026-11-12']]);
});

const du = f => 'data:image/png;base64,' + readFileSync(new URL(`../public/${f}`, import.meta.url)).toString('base64');
test('ocr on this machine reads the fictional samples exactly as the fixture expects', { skip: !ocrAvailable() && 'tesseract not installed' }, async () => {
  const d = await readClaimPage(du('sample-screenshot.png'));
  for (const k of ['amount', 'status', 'settledDate', 'grievanceStatus', 'disposedDate']) assert.equal(d[k], SAMPLE_READS.document[k], k);
  const e = await readEpfoPage(du('sample-epfo.png'));
  assert.deepEqual(e.payouts.map(p => [p.type, p.amount]), SAMPLE_READS.epfo.payouts.map(p => [p.type, p.amount]));
  const s = await readStatementPage(du('sample-passbook-2.png'));
  assert.deepEqual(s.transactions.map(t => [t.date, t.credit, t.debit]), SAMPLE_READS.passbook2.transactions.map(t => [t.date, t.credit ?? null, t.debit ?? null]));
});
