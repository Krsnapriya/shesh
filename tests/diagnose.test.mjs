import test from 'node:test';
import assert from 'node:assert/strict';
import { toLatin, matchNames, checkIfsc, detectMergedBank, partialReasons } from '../public/diagnose.js';

test('one transliterator covers nine Indic scripts', () => {
  assert.equal(toLatin('ਰਾਮ ਸਿੰਘ'), 'raam singh');
  assert.equal(toLatin('രാമകൃഷ്ണൻ'), 'raamakrishnan');
  for (const s of ['रामकृष्ण', 'రామకృష్ణ', 'রামকৃষ্ণ', 'ರಾಮಕೃಷ್ಣ', 'રામકૃષ્ણ']) assert.match(toLatin(s), /^raamakrishn|^ramakrishn/);
});

test('same person across scripts and spellings is recognised', () => {
  const same = [['Ramesh Kumar Yadav','రమేష్ కుమార్ యాదవ్'],['Rama Krishna','Ramakrishna'],['Ramchandra Yadav','रामचंद्र यादव'],['Mohd Irfan Khan','Mohammad Irfan Khan'],
    ['Lakshmi Narayana','Laxmi Narayan'],['Shaikh Salim','Sheikh Saleem'],['Ramakrishna','ராமகிருஷ்ணா'],['Ram Singh','ਰਾਮ ਸਿੰਘ'],['Pooja','Puja'],['Gita Devi','Geeta'],['Bikash Das','Vikas Das']];
  for (const [a, b] of same) assert.notEqual(matchNames(a, b).verdict, 'mismatch', `${a} vs ${b}`);
});

test('different people are never merged', () => {
  const diff = [['Priya Sharma','Riya Sharma'],['Ravi Kumar','Ravi Shankar'],['Suresh Patil','Ramesh Patil'],['Anil Kumar','Sunil Kumar'],['Mohan','Rohan']];
  for (const [a, b] of diff) assert.equal(matchNames(a, b).verdict, 'mismatch', `${a} vs ${b}`);
});

test('initials are flagged as a variant to correct, not silently accepted', () => {
  assert.equal(matchNames('R. Krishna', 'Rama Krishna').verdict, 'variant');
});

test('retired IFSC prefixes from bank mergers are caught', () => {
  assert.equal(checkIfsc('ANDB0001234').status, 'retired');
  assert.equal(checkIfsc('ANDB0001234').bank.into, 'Union Bank of India');
  assert.equal(checkIfsc('SBIN0001234').status, 'ok');
  assert.equal(checkIfsc('SBN0001').status, 'invalid');
  assert.equal(detectMergedBank('mera khata andhra bank mein hai').into, 'Union Bank of India');
  assert.equal(detectMergedBank('मेरा खाता देना बैंक में है').into, 'Bank of Baroda');
  assert.equal(detectMergedBank('SBI mein hai'), null);
});

test('partial amounts give questions to ask, TDS only above ₹50,000', () => {
  assert.ok(partialReasons({ claimed:48500, received:10000 }).every(r => r.id !== 'tds'));
  assert.ok(partialReasons({ claimed:80000, received:60000 }).some(r => r.id === 'tds'));
  assert.equal(partialReasons({ claimed:48500, received:48500 }).length, 0);
});

test('speech-recognition glued names ("KumarYadav") are split before matching', () => {
  assert.equal(matchNames('Ramesh KumarYadav', 'R. K. Yadav').verdict, 'variant');
  assert.equal(matchNames('Ramesh KumarYadav', 'रमेश कुमार यादव').verdict, 'same');
});

import { detectReturned } from '../public/diagnose.js';
test('EPFO "Settled But Returned" status is recognised, with its date', () => {
  const r = detectReturned('Settled But Returned', 'Payment sent via NEFT has been returned on 18.04.2019');
  assert.ok(r.returned); assert.equal(r.date, '2019-04-18');
  assert.equal(detectReturned('Settled', 'Payment sent via NEFT on 16.10.2018'), null);
});
