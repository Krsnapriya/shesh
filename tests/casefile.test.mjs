import test from 'node:test';
import assert from 'node:assert/strict';
import * as ML from '../public/meaninglock.js';
import { newCase, nextStep, markFiled, addUtr, withDiagnosis, rtiDraft, icsFor, shareLink, readShared, store, buildLadder } from '../public/casefile.js';
import { checkIfsc, matchNames } from '../public/diagnose.js';

function draftedState() {
  let r = ML.startDemo(ML.newSession());
  for (const t of ['haan','Complaint close ho gayi, par mere paise nahi aaye','haan','Ruko, kal ek payment aaya tha, PF ka tha ya salary ka, pata nahi','pata nahi','haan']) r = ML.stepSession(r.state, t);
  return r.state;
}

test('a case starts with filing on EPFiGMS and has a dated escalation ladder', () => {
  const c = newCase(draftedState());
  assert.equal(nextStep(c).id, 'file');
  assert.deepEqual(c.ladder.map(r => r.id), ['file','remind','rti','escalate']);
  const filed = markFiled(c, 'EPFIGMS/E/2026/12345', '2026-11-14');
  assert.equal(nextStep(filed).id, 'remind');
  assert.equal(filed.ladder.find(r => r.id === 'remind').due, '2026-11-24', '7 working days (EPFO Citizens’ Charter), weekends skipped');
  assert.ok(filed.ladder.every(r => r.where && r.who && r.what && r.when), 'every rung says where, who, what, when');
});

test('diagnosis reshapes the ladder: merged bank and name mismatch come first', () => {
  const c = withDiagnosis(newCase(draftedState()), { bank: checkIfsc('ANDB0001234'), name: { ...matchNames('Ravi Kumar', 'Ravi Shankar'), a:'Ravi Kumar', b:'Ravi Shankar' } });
  assert.deepEqual(c.ladder.slice(0, 3).map(r => r.id), ['kyc-bank','kyc-name','file']);
});

test('a UTR adds the bank-trace rung with the RBI route', () => {
  const c = addUtr(markFiled(newCase(draftedState()), 'X1', '2026-11-14'), 'n123 456', '2026-11-20');
  const bank = c.ladder.find(r => r.id === 'bank');
  assert.ok(bank && /N123456/.test(bank.what) && /cms\.rbi\.org\.in/.test(bank.where));
});

test('RTI draft asks for the facts that settle the question', () => {
  const t = rtiDraft(markFiled(newCase(draftedState()), 'REG-9', '2026-11-14'));
  for (const k of ['UTR','IFSC','returned','REG-9','₹48,500']) assert.ok(t.includes(k), k);
});

test('reminders export as a calendar file', () => {
  const ics = icsFor(markFiled(newCase(draftedState()), 'R', '2026-11-14'));
  assert.match(ics, /BEGIN:VCALENDAR/); assert.match(ics, /DTSTART;VALUE=DATE:20261124/);   // 7 working days after 14 Nov
});

test('helper link carries the case in the fragment and round-trips (incl. Hindi text)', () => {
  const c = newCase(draftedState());
  const url = shareLink(c, 'https://shesh.example');
  assert.match(url, /^https:\/\/shesh\.example\/#case=/);
  const back = readShared(new URL(url).hash);
  assert.equal(back.id, c.id); assert.equal(back.draft, c.draft); assert.equal(back.ladder[0].id, 'file');
  assert.equal(readShared('#case=garbage!!'), null);
});

test('cases persist locally, newest first', () => {
  const mem = new Map(); const ls = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const a = newCase(draftedState()), b = newCase(draftedState());
  store.save(a, ls); store.save(b, ls);
  assert.equal(store.all(ls)[0].id, b.id); store.remove(b.id, ls); assert.equal(store.all(ls).length, 1);
});

import { withPassbook, addDiary, hrMessage, smsSummary, deskSummary, deskCsv } from '../public/casefile.js';
import { reconcile } from '../public/reconcile.js';

test('passbook evidence and the diary flow into the filing step and the RTI', () => {
  const r = reconcile({ claim:{ amount:48500, settledDate:'2026-11-10' }, transactions:[{ date:'2026-11-05', desc:'UPI', debit:10 },{ date:'2026-11-12', desc:'NEFT-SAL-ACME', credit:18200 },{ date:'2026-11-20', desc:'UPI', debit:5 }] });
  let c = withPassbook(newCase(draftedState()), r);
  assert.match(c.ladder.find(x => x.id === 'file').what, /Attach the passbook/);
  c = addDiary(c, { who:'Helpline 14470', said:'Payment was returned, update your bank', date:'2026-11-18' });
  const rti = rtiDraft(c);
  assert.match(rti, /no credit matching ₹48,500/); assert.match(rti, /Helpline 14470: “Payment was returned/);
});

test('HR message asks for exactly the fixes the checks found, in English or Hindi', () => {
  const c = withDiagnosis(newCase(draftedState()), { bank: checkIfsc('SYNB0001234'), name: { verdict:'variant', a:'Ramesh Kumar Yadav', b:'R. K. Yadav' } });
  const en = hrMessage(c, 'en'), hi = hrMessage(c, 'hi');
  assert.match(en, /Canara Bank/); assert.match(en, /R\. K\. Yadav/); assert.match(hi, /जॉइंट डिक्लेरेशन/);
});

test('basic-phone summary fits an SMS and names the next step', () => {
  const s = smsSummary(markFiled(newCase(draftedState()), 'REG-1', '2026-11-14'));
  assert.ok(s.length <= 300); assert.match(s, /REG-1/); assert.match(s, /Agla kadam/);
});

test('help desk sees patterns and overdue steps, and the CSV carries no names', () => {
  const a = markFiled(withDiagnosis(newCase(draftedState()), { bankName:{ into:'Canara Bank' }, name:{ verdict:'mismatch', a:'Secret Name', b:'Other' } }), 'R1', '2026-11-01');
  const b = newCase(draftedState());
  const d = deskSummary([a, b], '2026-11-30');
  assert.equal(d.total, 2); assert.equal(d.causes['Merged bank → Canara Bank'], 1); assert.equal(d.names, 1);
  assert.ok(d.overdue.some(o => o.id === a.id && /Remind/.test(o.step)));
  assert.ok(!/Secret Name/.test(deskCsv([a, b])));
});

test('a returned payment puts "fix bank details and re-claim" first on the ladder', () => {
  const c = withDiagnosis(newCase(draftedState()), { returned: { returned: true, date: '2019-04-18' } });
  assert.equal(c.ladder[0].id, 'returned'); assert.match(c.ladder[0].what, /not lost/);
});

test('helper link is minimised: no names, only the last 4 UTR digits', async () => {
  const { withDiagnosis, sharedFields } = await import('../public/casefile.js');
  let c = withDiagnosis(newCase(draftedState()), { name: { verdict: 'likely', score: 0.8, a: 'Ramesh Kumar Yadav', b: 'R. K. Yadav' } });
  c = addUtr(c, 'N326261234567890');
  const url = shareLink(c, 'https://shesh.example');
  const raw = Buffer.from(url.split('#case=')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  assert.doesNotMatch(raw, /Ramesh|Yadav|N32626123456/); assert.match(raw, /…7890/);
  assert.equal(readShared(new URL(url).hash).diagnosis.name.verdict, 'likely');
  assert.ok(sharedFields(c).some(x => /UTR/.test(x)));
});

test('a correction after the case opened supersedes its summary and stale draft', async () => {
  const { syncCase } = await import('../public/casefile.js');
  const m = await import('../public/meaninglock.js');
  const st = draftedState(); const c = newCase(st);
  const corrected = m.stepSession(st, 'nahi nahi, salary thi', { intent: { kind: 'correct_origin', origin: 'salary' } }).state;
  const n = syncCase(c, corrected);
  assert.equal(n.summary.origin, 'salary'); assert.equal(n.draft, ''); assert.equal(n.draftStale, true);
  assert.doesNotMatch(new URL(shareLink(n, 'https://x.y')).hash, /draft%22:%22[^%]/);
  assert.equal(syncCase(c, st), c, 'no change → same object');
});
