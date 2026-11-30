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
  assert.equal(filed.ladder.find(r => r.id === 'remind').due, '2026-11-29');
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
  assert.match(ics, /BEGIN:VCALENDAR/); assert.match(ics, /DTSTART;VALUE=DATE:20261129/);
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
