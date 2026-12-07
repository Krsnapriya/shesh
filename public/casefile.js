// The case file: what happens after the worker says "yes, make the message".
// A case lives only on the worker's phone (localStorage). It can be handed to a trusted helper
// (union desk, NGO, CSC operator, family) as a link whose data sits in the URL fragment, which
// browsers never send to any server.
import { rupees } from './fixture.js';
import { evidenceLine } from './reconcile.js';

const DAY = 86400000;
const iso = d => new Date(d).toISOString().slice(0, 10);
const enDate = isoDate => new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const addDays = (isoDate, n) => iso(new Date(`${isoDate}T00:00:00Z`).getTime() + n * DAY);
// EPFO's Citizens' Charter sets 7 working days for a grievance (Saturdays and Sundays skipped; public holidays are not known here).
export function addWorkingDays(isoDate, n) {
  const d = new Date(`${isoDate}T00:00:00Z`); let left = n;
  while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) left--; }
  return iso(d.getTime());
}
const CHARTER = { label: 'EPFO Citizens’ Charter: grievances in 7 working days; toll-free 1800118005', url: 'https://pmvbry-cdn.epfindia.gov.in/wp-content/uploads/2025/11/CitizenCharter.pdf' };

/* The ladder. Each rung says WHERE it goes, WHO reads it, WHAT they can do, and WHEN to move on.
   Shesh never files anything: every rung is an action the worker (or their helper) takes. */
export function buildLadder(c) {
  const d = c.diagnosis || {};
  const fam = !!d.familyClaim;   // the claimant is a nominee or family member of a member who died
  const rungs = [];
  if (d.returned) {
    rungs.push({ id: 'returned', title: d.returned.said ? 'You said the payment was returned' : 'EPFO says the payment was RETURNED',
      where: fam ? 'EPFiGMS: give EPFO the claimant’s correct bank account and ask it to pay again' : 'UAN member portal → Manage → KYC (bank), then EPFiGMS',
      who: 'Your employer approves the new bank details; your EPFO office pays again',
      what: `The money is not lost: the bank sent it back to EPFO${d.returned.date ? ` on ${d.returned.date}` : ''}. Usually the account was closed, or the IFSC/name did not match. Fix the bank details first, then ask EPFO on EPFiGMS to pay the returned amount again. Ask 14470 whether your office wants a fresh claim instead: offices differ.`,
      when: 'Now: until the bank details are fixed, any payment can bounce again', src: { label: 'EPFiGMS, EPFO’s grievance portal', url: 'https://epfigms.gov.in/' }, hi: 'पैसा वापस लौटा है, खोया नहीं। पहले UAN में बैंक की जानकारी ठीक करवाइए, फिर EPFiGMS पर दोबारा भुगतान माँगिए। नया क्लेम चाहिए या नहीं, 14470 पर पूछ लीजिए।' });
  }
  if (d.bank?.status === 'retired' || d.bankName) {
    const into = d.bank?.bank?.into || d.bankName?.into || 'the new bank';
    if (fam) rungs.push({ id: 'kyc-bank', title: 'Give EPFO the bank’s new IFSC for the claim',
      where: 'EPFiGMS (your complaint), or your EPFO regional office', who: 'Your EPFO regional office, which pays the claimant’s account',
      what: `The bank in the claim merged into ${into}. Ask the branch for the new IFSC and give it to EPFO in your complaint; ask 14470 what proof they need.`,
      when: 'With the grievance', hi: `क्लेम में दिया बैंक अब ${into} का हिस्सा है। शाखा से नया IFSC लेकर शिकायत में EPFO को बताइए।` });
    else rungs.push({ id: 'kyc-bank', title: 'Fix the bank details in your UAN first',
      where: 'UAN member portal → Manage → KYC (your employer approves)',
      who: 'Your employer approves; then EPFO uses the new IFSC',
      what: `Your bank merged into ${into}. Ask your branch for the new IFSC, update it in UAN KYC, and ask your HR to approve it.`,
      when: 'Before or alongside the grievance', src: (d.bank?.bank?.year || d.bankName?.year) === 2019 ? { label: 'RBI: Vijaya and Dena into Bank of Baroda (1 Apr 2019)', url: 'https://website.rbi.org.in/documents/87730/39872377/PR2329EN30032019.pdf' } : (d.bank?.bank?.year || d.bankName?.year) === 2020 ? { label: 'PIB: 10 banks merged into 4 (1 Apr 2020)', url: 'https://pib.gov.in/PressReleasePage.aspx?PRID=1605147' } : undefined, hi: `आपका बैंक ${into} में मिल चुका है। पुराना IFSC बदलवाइए, वरना पैसा लौट सकता है।` });
  } else if (d.bankIssue && fam) {
    rungs.push({ id: 'kyc-bank', title: 'Check the bank account given in the claim', where: 'EPFiGMS (your complaint), or your EPFO regional office',
      who: 'Your EPFO regional office', what: 'You said the bank details were wrong, or the account changed or closed. Give EPFO the correct account number and IFSC in your complaint; ask 14470 what proof they need.',
      when: 'With the grievance', hi: 'आपने बताया कि बैंक की जानकारी गलत थी। शिकायत में EPFO को सही खाता नंबर और IFSC बताइए।' });
  } else if (d.bankIssue) {
    // The worker said the bank details were wrong, the account changed or closed (11.7% of real complaints mention this).
    rungs.push({ id: 'kyc-bank', title: 'Check and fix the bank details in your UAN first',
      where: 'UAN member portal → Manage → KYC (your employer approves)',
      who: 'Your employer approves; then EPFO pays to the corrected account',
      what: 'You said the bank details were wrong, or the account changed or closed. Compare the account number (including any leading 0) and IFSC in UAN KYC with your passbook, correct them, and ask HR to approve.',
      when: 'Before or alongside the grievance', hi: 'आपने बताया कि बैंक की जानकारी गलत थी, या खाता बदला या बंद हुआ। UAN में खाता नंबर और IFSC अपनी पासबुक से मिलाइए, ठीक करवाइए, और HR से मंज़ूर करवाइए।' });
  }
  // EPFO booklet Q16: seed an account in your own name, or joint only with your spouse; beware accounts with a deposit limit.
  // Shesh only notes what the worker said; it never claims this caused the bounce.
  if (d.account && !fam) {
    const note = d.account === 'joint_other'
      ? 'You said the account is joint with someone other than your spouse. EPFO’s booklet says to give an account in your own name, or joint only with your spouse (Q16). Use such an account in UAN KYC and ask HR to approve.'
      : 'You said this is a Jan Dhan, zero-balance or basic account. EPFO’s booklet warns about accounts with a deposit limit (Q16): ask your bank whether this account has a limit below your claim amount, and if so give another account in your own name.';
    const noteHi = d.account === 'joint_other' ? 'EPFO के मुताबिक़ खाता आपके अपने नाम पर हो, या सिर्फ़ पति या पत्नी के साथ जॉइंट।' : 'बैंक से पूछिए कि इस खाते में जमा की कोई सीमा तो नहीं; हो, तो अपने नाम का दूसरा खाता दीजिए।';
    const r = rungs.find(x => x.id === 'kyc-bank');
    if (r) { r.what += ' ' + note; r.hi += ' ' + noteHi; }
    else rungs.push({ id: 'kyc-bank', title: 'Check the bank account in your UAN', where: 'UAN member portal → Manage → KYC (your employer approves)',
      who: 'Your employer approves; then EPFO pays to that account', what: note, when: 'Before or alongside the grievance',
      src: { label: 'EPFO Employees’ Information Booklet, Q15–16', url: 'https://www.epfo.gov.in/wp-content/themes/epfo-child/assets/pdfs/Employees_Information_Booklet.pdf' }, hi: noteHi });
  }
  if (d.name && d.name.verdict !== 'same' && fam) {
    rungs.push({ id: 'kyc-name', title: 'Your name in the claim differs from your bank passbook', where: 'EPFiGMS (your complaint), or your EPFO regional office',
      who: 'Your EPFO regional office', what: `${d.name.a && d.name.b ? `Bank: “${d.name.a}”. Claim/nomination: “${d.name.b}”. ` : 'The names in the claim and the bank passbook differ. '}Mention it in the complaint and ask what EPFO needs to accept it.`,
      when: 'With the grievance', hi: 'बैंक और क्लेम में आपका नाम अलग लिखा है। शिकायत में यह बताइए और पूछिए कि EPFO को क्या चाहिए।' });
  } else if (d.name && d.name.verdict !== 'same') {
    rungs.push({ id: 'kyc-name', title: 'Fix the name mismatch',
      where: 'UAN portal → Modify basic details / Joint Declaration (employer verifies)',
      who: 'Employer verifies, then your EPFO office approves',
      what: `${d.name.a && d.name.b ? `Bank: “${d.name.a}”. EPFO: “${d.name.b}”. ` : 'The names in the bank passbook and in EPFO differ. '}Ask HR to correct it so the records match.`,
      when: 'Before re-claiming', hi: 'बैंक और EPFO में आपका नाम अलग लिखा है। HR से नाम ठीक करवाइए।' });
  }
  rungs.push(
    { id: 'file', title: 'Send the follow-up on EPFiGMS', where: 'epfigms.gov.in (EPFO’s own grievance portal)',
      who: 'The grievance cell of your EPFO regional office', what: `Paste Shesh’s message.${c.passbook && ['NOT_FOUND','PARTIAL','MATCH_SPLIT'].includes(c.passbook.verdict) ? ' Attach the passbook page: it is your evidence.' : ''} You get a registration number by SMS; tell Shesh that number.`,
      when: 'Today', link: 'https://epfigms.gov.in/', src: { label: 'EPFiGMS, EPFO’s grievance portal', url: 'https://epfigms.gov.in/' }, hi: 'आज EPFiGMS पर संदेश भेजिए और रजिस्ट्रेशन नंबर मुझे बताइए।' },
    { id: 'remind', title: 'No useful answer? Remind and call', where: 'EPFiGMS → View status → Send reminder · EPFO helpline 14470',
      who: 'Same grievance cell, plus EPFO’s helpline', what: 'EPFO’s Citizens’ Charter sets 7 working days for a grievance. Send a reminder quoting your registration number, and call 14470 or the toll-free 1800118005. Ask for the payment date, amount and UTR.',
      when: `After 7 working days (${enDate(addWorkingDays(c.filedOn || c.created, 7))})`, due: addWorkingDays(c.filedOn || c.created, 7), tel: '14470', src: CHARTER, src2: { label: 'DoT: short code 14470 allotted to EPFO', url: 'https://dotws.cdot.in/sites/default/files/Short%20code%2014470%20to%20EPFO.pdf' },
      hi: '7 कामकाजी दिन में काम का जवाब न आए तो रिमाइंडर भेजिए और 14470 या टोल-फ़्री 1800118005 पर फ़ोन कीजिए।' },
    { id: 'rti', title: 'Ask for the facts under RTI', where: 'rtionline.gov.in → EPFO (₹10 fee)',
      who: 'EPFO’s Public Information Officer, who must reply within 30 days by law', what: 'Shesh drafts the RTI: payment date, account and IFSC used, UTR, whether it bounced and why.',
      when: `If still stuck after ${enDate(addDays(c.filedOn || c.created, 21))}`, due: addDays(c.filedOn || c.created, 21), link: 'https://rtionline.gov.in/', src: { label: 'RTI Rules 2012: ₹10 fee (rule 3); RTI Act s.7(1): 30 days', url: 'https://ncte.gov.in/website/pdf/RTI/RTI_Rules_2012_31_07_2012.pdf' },
      hi: 'फिर भी न सुलझे तो RTI से भुगतान की पूरी जानकारी माँगिए।' },
    { id: 'escalate', title: 'Escalate', where: 'pgportal.gov.in (CPGRAMS), or your district’s monthly EPFO camp (Nidhi Aapke Nikat; ask 14470 for the date)',
      who: 'Officers above the grievance cell', what: 'Attach the EPFiGMS number, the RTI reply and Shesh’s case summary.',
      when: `After ${enDate(addDays(c.filedOn || c.created, 30))}`, due: addDays(c.filedOn || c.created, 30), link: 'https://pgportal.gov.in/', src: { label: 'DARPG guidelines (Aug 2024): grievances in 21 days', url: 'https://pgportal.gov.in/Home/Preview/Q29tcHJlaGVuc2l2ZUd1aWRlbGluZXNGb3JIYW5kbGluZ1RoZVB1YmxpY0dyaWV2YW5jZXMucGRm' },
      hi: 'तब भी न हो तो CPGRAMS पर या EPFO कैंप में मामला ऊपर ले जाइए।' },
  );
  if (c.utr) rungs.splice(rungs.findIndex(r => r.id === 'remind'), 0, { id: 'bank', title: 'Ask your bank to trace the UTR',
    where: 'Your bank branch (then RBI’s complaint portal, cms.rbi.org.in, if the bank doesn’t resolve it in 30 days)',
    who: 'Your bank, then the RBI Ombudsman', what: `EPFO says it paid with UTR ${c.utr}. The bank must tell you where that credit went.`,
    when: 'As soon as you have the UTR', link: 'https://cms.rbi.org.in/', src: { label: 'RBI Integrated Ombudsman complaint portal', url: 'https://cms.rbi.org.in/' }, hi: 'UTR मिल गया है। बैंक से पूछिए कि यह पैसा कहाँ गया।' });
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
// A correction after the case opened supersedes what the case says; a stale draft is never kept or shared.
export function syncCase(c, state) {
  const w = state.worker || {};
  const summary = { ...c.summary, nonreceipt: w.nonreceipt, paymentObserved: w.paymentObserved, origin: w.origin, amountReceived: w.amountReceived };
  const changed = JSON.stringify(summary) !== JSON.stringify(c.summary) || (state.draft || '') !== (c.draft || '');
  if (!changed) return c;
  const n = { ...c, summary, draft: state.draft || '', draftStale: !state.draft && !!c.draft, updated: state.sessionDate || c.updated };
  n.ladder = buildLadder(n); return n;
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
    `${c.diagnosis?.familyClaim ? 'The death claim filed for the PF of my late family member (UAN: ____________)' : 'My PF withdrawal claim'}${s.claimAmount ? ` of ${rupees(s.claimAmount)}` : ''} is shown as “Settled”${s.settledDate ? ` on ${s.settledDate}` : ''}${c.regNo ? `. Grievance registration number: ${c.regNo}` : ''}. I could not identify the credit in my bank account. Please provide:`,
    '1. The date the payment was made, and the amount paid.',
    '2. The bank account number (last 4 digits) and IFSC to which it was sent.',
    '3. The UTR / transaction reference number.',
    '4. Whether the payment was returned or rejected by the bank, and the reason recorded.',
    '5. The action taken on my grievance, with dates and the name of the officer.',
    ...(c.passbook && evidenceLine(c.passbook) ? ['', `Evidence: ${evidenceLine(c.passbook)}`] : []),
    ...(c.diary?.length ? ['', 'Earlier communication:', ...c.diary.map(d => `- ${d.date}, ${d.who}: “${d.said}”`)] : []),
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
  // Data minimisation: a link can be forwarded, and base64 is not protection. No names, and only the last 4 UTR digits.
  const d = { ...(c.diagnosis || {}) };
  if (d.name) d.name = { verdict: d.name.verdict };
  const slim = { id: c.id, created: c.created, filedOn: c.filedOn, regNo: c.regNo, utr: c.utr ? `…${String(c.utr).slice(-4)}` : null, done: c.done, summary: c.summary, diagnosis: d, draft: c.draft, passbook: c.passbook || null, diary: c.diary || [] };
  return `${origin}/#case=${b64u(JSON.stringify(slim))}`;
}
export function sharedFields(c) {
  return ['the claim amount and dates', 'the complaint message', c.regNo && 'the grievance number', c.utr && 'the last 4 digits of the UTR',
    c.passbook && 'the passbook result', (c.diary || []).length && 'what officials told you', c.diagnosis?.bankName && 'your bank’s name'].filter(Boolean);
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

export function withPassbook(c, r) {
  const slim = r ? { verdict: r.verdict, claim: r.claim, coverage: r.coverage, explainEn: r.explainEn, evidence: r.evidence || null,
    split: r.split ? { parts: r.split.parts.map(p => ({ date: p.date, credit: p.credit })) } : null } : null;
  const n = { ...c, passbook: slim }; n.ladder = buildLadder(n); return n;
}

// #4 What officials said: a dated diary that goes into the RTI and escalation.
export function addDiary(c, { who, said, date }) {
  const entry = { date, who: String(who || 'EPFO').slice(0, 40), said: String(said || '').replace(/\s+/g, ' ').trim().slice(0, 300) };
  if (!entry.said) return c;
  const n = { ...c, diary: [...(c.diary || []), entry], updated: date }; n.ladder = buildLadder(n); return n;
}

// #3 A message to HR: the employer's approval is the usual bottleneck for KYC fixes.
export function hrMessage(c, lang = 'en') {
  const d = c.diagnosis || {}, asks = [], asksHi = [];
  const into = d.bank?.bank?.into || d.bankName?.into;
  if (d.familyClaim) {
    asks.push('help me with the death claim of my late family member: confirm the claim details EPFO has and the bank account I gave for it' + (into ? ` (my bank has merged into ${into}; I need to give EPFO the new IFSC)` : ''));
    asksHi.push('मेरे स्वर्गीय परिवार-सदस्य के डेथ क्लेम में मदद करें: EPFO के पास क्लेम का विवरण और मेरा दिया बैंक खाता पक्का करें' + (into ? ` (मेरा बैंक ${into} में मिल गया है; EPFO को नया IFSC देना है)` : ''));
    const head = 'मेरे स्वर्गीय परिवार-सदस्य का PF डेथ क्लेम “Settled” दिख रहा है, पर पैसा मेरे खाते में नहीं आया।', headEn = 'The death claim for my late family member’s PF shows “Settled”, but the money has not reached my account.';
    if (lang === 'hi') return `नमस्ते सर/मैडम,\n${head}${c.regNo ? ` शिकायत नंबर: ${c.regNo}।` : ''} कृपया:\n${asksHi.map((a, i) => `${i + 1}. ${a}`).join('\n')}\nधन्यवाद।`;
    return `Dear HR team,\n${headEn}${c.regNo ? ` Grievance no.: ${c.regNo}.` : ''} Could you please:\n${asks.map((a, i) => `${i + 1}. ${a}`).join('\n')}\nThank you.`;
  }
  if (into) { asks.push(`approve the updated bank account / IFSC in my UAN KYC (my old bank has merged into ${into}; the old IFSC can make my PF payment bounce)`); asksHi.push(`मेरे UAN KYC में नया बैंक खाता / IFSC मंज़ूर कर दें (मेरा पुराना बैंक ${into} में मिल गया है, पुराने IFSC से PF का पैसा लौट सकता है)`); }
  if (d.name && d.name.verdict !== 'same') { asks.push(`verify my name correction in EPFO records: bank passbook says “${d.name.a}”, EPFO shows “${d.name.b}” (Joint Declaration / modify basic details)`); asksHi.push(`EPFO रिकॉर्ड में मेरे नाम का सुधार सत्यापित कर दें: पासबुक में “${d.name.a}”, EPFO में “${d.name.b}” (जॉइंट डिक्लेरेशन)`); }
  if (!asks.length) { asks.push('help me confirm with EPFO where my settled PF withdrawal was paid (date, account/IFSC used, UTR)'); asksHi.push('EPFO से पता करने में मदद करें कि मेरा सेटल्ड PF किस खाते में, किस तारीख को और किस UTR से भेजा गया'); }
  if (lang === 'hi') return `नमस्ते सर/मैडम,\nमेरा PF निकासी क्लेम “Settled” दिख रहा है, पर पैसा मेरे खाते में नहीं आया।${c.regNo ? ` शिकायत नंबर: ${c.regNo}।` : ''} कृपया:\n${asksHi.map((a, i) => `${i + 1}. ${a}`).join('\n')}\nधन्यवाद।`;
  return `Dear HR team,\nMy PF withdrawal claim shows “Settled” but the money has not reached my account.${c.regNo ? ` Grievance no.: ${c.regNo}.` : ''} Could you please:\n${asks.map((a, i) => `${i + 1}. ${a}`).join('\n')}\nThank you.`;
}

// #6 For a basic phone: a short SMS-sized summary.
export function smsSummary(c) {
  const n = nextStep(c);
  const t = `Shesh case ${c.id}: PF claim${c.summary?.claimAmount ? ` Rs ${c.summary.claimAmount}` : ''} Settled, paisa nahi aaya.${c.regNo ? ` Shikayat no ${c.regNo}.` : ''} Agla kadam: ${n ? n.title : 'sab kadam poore'}.${n?.tel ? ` Call ${n.tel}.` : ''}`;
  return t.slice(0, 300);
}

// #5 Help desk: patterns and overdue work across the cases on this device. No names leave the device.
export function deskSummary(cases, today) {
  const by = (f) => cases.reduce((m, c) => { const k = f(c); if (k) m[k] = (m[k] || 0) + 1; return m; }, {});
  const overdue = [];
  for (const c of cases) for (const r of buildLadder(c)) if (r.due && !r.done && r.due < today && c.done?.file) overdue.push({ id: c.id, step: r.title, due: r.due });
  return {
    total: cases.length,
    filed: cases.filter(c => c.done?.file).length,
    causes: by(c => c.diagnosis?.bank?.bank?.into || c.diagnosis?.bankName?.into ? `Merged bank → ${c.diagnosis?.bank?.bank?.into || c.diagnosis?.bankName?.into}` : null),
    names: cases.filter(c => c.diagnosis?.name && c.diagnosis.name.verdict !== 'same').length,
    passbook: by(c => c.passbook?.verdict || null),
    nextSteps: by(c => nextStep(c)?.title || 'Done'),
    overdue,
  };
}
export function deskCsv(cases) {
  const rows = [['case', 'created', 'filed', 'claim_amount', 'merged_bank', 'name_check', 'passbook', 'next_step']];
  for (const c of cases) rows.push([c.id, c.created, c.filedOn || '', c.summary?.claimAmount ?? '', c.diagnosis?.bankName?.into || c.diagnosis?.bank?.bank?.into || '', c.diagnosis?.name?.verdict || '', c.passbook?.verdict || '', nextStep(c)?.title || 'Done']);
  return rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
}
