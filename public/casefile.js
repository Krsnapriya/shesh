// The case file: what happens after the worker says "yes, make the message".
// A case lives only on the worker's phone (localStorage). It can be handed to a trusted helper
// (union desk, NGO, CSC operator, family) as a link whose data sits in the URL fragment, which
// browsers never send to any server.
import { rupees } from './fixture.js';

const DAY = 86400000;
const iso = d => new Date(d).toISOString().slice(0, 10);
const enDate = isoDate => new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const addDays = (isoDate, n) => iso(new Date(`${isoDate}T00:00:00Z`).getTime() + n * DAY);

/* The ladder. Each rung says WHERE it goes, WHO reads it, WHAT they can do, and WHEN to move on.
   Shesh never files anything: every rung is an action the worker (or their helper) takes. */
export function buildLadder(c) {
  const d = c.diagnosis || {};
  const rungs = [];
  if (d.bank?.status === 'retired' || d.bankName) {
    const into = d.bank?.bank?.into || d.bankName?.into || 'the new bank';
    rungs.push({ id: 'kyc-bank', title: 'Fix the bank details in your UAN first',
      where: 'UAN member portal → Manage → KYC (your employer approves)',
      who: 'Your employer approves; then EPFO uses the new IFSC',
      what: `Your bank merged into ${into}. Ask your branch for the new IFSC, update it in UAN KYC, and ask your HR to approve it.`,
      when: 'Before or alongside the grievance', hi: `आपका बैंक ${into} में मिल चुका है। पुराना IFSC बदलवाइए, वरना पैसा लौट सकता है।` });
  }
  if (d.name && d.name.verdict !== 'same') {
    rungs.push({ id: 'kyc-name', title: 'Fix the name mismatch',
      where: 'UAN portal → Modify basic details / Joint Declaration (employer verifies)',
      who: 'Employer verifies, then your EPFO office approves',
      what: `Bank: “${d.name.a}”. EPFO: “${d.name.b}”. Ask HR to correct it so the records match.`,
      when: 'Before re-claiming', hi: 'बैंक और EPFO में आपका नाम अलग लिखा है। HR से नाम ठीक करवाइए।' });
  }
  rungs.push(
    { id: 'file', title: 'Send the follow-up on EPFiGMS', where: 'epfigms.gov.in (EPFO’s own grievance portal)',
      who: 'The grievance cell of your EPFO regional office', what: 'Paste Shesh’s message. You get a registration number by SMS; tell Shesh that number.',
      when: 'Today', link: 'https://epfigms.gov.in/', hi: 'आज EPFiGMS पर संदेश भेजिए और रजिस्ट्रेशन नंबर मुझे बताइए।' },
    { id: 'remind', title: 'No useful answer? Remind and call', where: 'EPFiGMS → View status → Send reminder · EPFO helpline 14470',
      who: 'Same grievance cell, plus EPFO’s helpline', what: 'Quote your registration number. Ask for the payment date, amount and UTR.',
      when: `After 15 days (${enDate(addDays(c.filedOn || c.created, 15))})`, due: addDays(c.filedOn || c.created, 15), tel: '14470',
      hi: '15 दिन में जवाब न आए तो रिमाइंडर भेजिए और 14470 पर फ़ोन कीजिए।' },
    { id: 'rti', title: 'Ask for the facts under RTI', where: 'rtionline.gov.in → EPFO (₹10 fee)',
      who: 'EPFO’s Public Information Officer, who must reply within 30 days by law', what: 'Shesh drafts the RTI: payment date, account and IFSC used, UTR, whether it bounced and why.',
      when: `If still stuck after ${enDate(addDays(c.filedOn || c.created, 21))}`, due: addDays(c.filedOn || c.created, 21), link: 'https://rtionline.gov.in/',
      hi: 'फिर भी न सुलझे तो RTI से भुगतान की पूरी जानकारी माँगिए।' },
    { id: 'escalate', title: 'Escalate', where: 'pgportal.gov.in (CPGRAMS), or your district’s monthly EPFO camp (Nidhi Aapke Nikat; ask 14470 for the date)',
      who: 'Officers above the grievance cell', what: 'Attach the EPFiGMS number, the RTI reply and Shesh’s case summary.',
      when: `After ${enDate(addDays(c.filedOn || c.created, 30))}`, due: addDays(c.filedOn || c.created, 30), link: 'https://pgportal.gov.in/',
      hi: 'तब भी न हो तो CPGRAMS पर या EPFO कैंप में मामला ऊपर ले जाइए।' },
  );
  if (c.utr) rungs.splice(rungs.findIndex(r => r.id === 'remind'), 0, { id: 'bank', title: 'Ask your bank to trace the UTR',
    where: 'Your bank branch (then RBI’s complaint portal, cms.rbi.org.in, if the bank doesn’t resolve it in 30 days)',
    who: 'Your bank, then the RBI Ombudsman', what: `EPFO says it paid with UTR ${c.utr}. The bank must tell you where that credit went.`,
    when: 'As soon as you have the UTR', link: 'https://cms.rbi.org.in/', hi: 'UTR मिल गया है। बैंक से पूछिए कि यह पैसा कहाँ गया।' });
  return rungs.map(r => ({ ...r, done: !!c.done?.[r.id] }));
}

export function newCase(state, { diagnosis = {}, now = state.sessionDate } = {}) {
  const d = state.document || {};
  const w = state.worker || {};
  const id = `SH-${now.replaceAll('-', '').slice(2)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const c = {
    id, created: now, updated: now, filedOn: null, regNo: null, utr: null, done: {},
    summary: {
      claimAmount: d.amount ?? null, settledDate: d.settledDate || null, disposedDate: d.disposedDate || null,
      nonreceipt: w.nonreceipt, paymentObserved: w.paymentObserved, origin: w.origin, amountReceived: w.amountReceived,
    },
    draft: state.draft || '', draftLanguage: state.draftLanguage || 'hi', diagnosis,
  };
  c.ladder = buildLadder(c);
  return c;
}
export function nextStep(c) { return buildLadder(c).find(r => !r.done) || null; }
export function markFiled(c, regNo, on) { const n = { ...c, regNo: String(regNo || '').slice(0, 40), filedOn: on, done: { ...c.done, file: true }, updated: on }; n.ladder = buildLadder(n); return n; }
export function markDone(c, stepId, on) { const n = { ...c, done: { ...c.done, [stepId]: true }, updated: on }; n.ladder = buildLadder(n); return n; }
export function addUtr(c, utr, on) { const n = { ...c, utr: String(utr).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 22), updated: on }; n.ladder = buildLadder(n); return n; }
export function withDiagnosis(c, diagnosis) { const n = { ...c, diagnosis: { ...c.diagnosis, ...diagnosis } }; n.ladder = buildLadder(n); return n; }

export function rtiDraft(c) {
  const s = c.summary;
  return [
    'To: The Central Public Information Officer, Employees’ Provident Fund Organisation',
    'Subject: Information under Section 6(1) of the RTI Act, 2005 about my PF withdrawal payment',
    '',
    `My PF withdrawal claim${s.claimAmount ? ` of ${rupees(s.claimAmount)}` : ''} is shown as “Settled”${s.settledDate ? ` on ${s.settledDate}` : ''}${c.regNo ? `. Grievance registration number: ${c.regNo}` : ''}. I could not identify the credit in my bank account. Please provide:`,
    '1. The date the payment was made, and the amount paid.',
    '2. The bank account number (last 4 digits) and IFSC to which it was sent.',
    '3. The UTR / transaction reference number.',
    '4. Whether the payment was returned or rejected by the bank, and the reason recorded.',
    '5. The action taken on my grievance, with dates and the name of the officer.',
    '',
    'I am attaching the RTI fee. [Name, UAN and address to be filled by the applicant]',
  ].join('\n');
}

export function icsFor(c) {
  const ev = buildLadder(c).filter(r => r.due && !r.done);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//shesh//case//EN'];
  for (const r of ev) {
    const d = r.due.replaceAll('-', '');
    lines.push('BEGIN:VEVENT', `UID:${c.id}-${r.id}@shesh`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `SUMMARY:Shesh: ${r.title} (${c.id})`,
      `DESCRIPTION:${(r.what + ' Where: ' + r.where).replace(/[,;]/g, ' ')}`, 'BEGIN:VALARM', 'TRIGGER:-PT9H', 'ACTION:DISPLAY', 'DESCRIPTION:Shesh reminder', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// Helper hand-off: the case travels inside the link's #fragment, never through a server.
const b64u = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
export function shareLink(c, origin) {
  const slim = { id: c.id, created: c.created, filedOn: c.filedOn, regNo: c.regNo, utr: c.utr, done: c.done, summary: c.summary, diagnosis: c.diagnosis, draft: c.draft };
  return `${origin}/#case=${b64u(JSON.stringify(slim))}`;
}
export function readShared(hash) {
  const m = String(hash || '').match(/#case=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try { const c = JSON.parse(unb64u(m[1])); if (!c?.id) return null; c.ladder = buildLadder(c); return c; } catch { return null; }
}

const KEY = 'shesh.cases.v1';
export const store = {
  all(ls = globalThis.localStorage) { try { return JSON.parse(ls?.getItem(KEY) || '[]'); } catch { return []; } },
  save(c, ls = globalThis.localStorage) { const all = store.all(ls).filter(x => x.id !== c.id); all.unshift(c); ls?.setItem(KEY, JSON.stringify(all.slice(0, 20))); return c; },
  remove(id, ls = globalThis.localStorage) { ls?.setItem(KEY, JSON.stringify(store.all(ls).filter(x => x.id !== id))); },
};
