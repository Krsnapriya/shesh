/* Assisted filing. Many workers can't read a portal, and nobody can file for them without their UAN login and an OTP.
 * So Shesh does everything it can by voice, then hands a trusted helper (a CSC operator, a union desk, a family member)
 * a sheet that says exactly where to go, what to type and which Shesh text to paste, while the worker sits beside them
 * for the OTP. The sheet never contains a UAN, Aadhaar number, password, OTP or anyone's name: those are filled in
 * person, on the portal, and never pass through Shesh.
 * Every rule here is in docs/FACTS.md with its source; menu labels are quoted only where EPFO's own documents give them.
 */
import { buildLadder, rtiDraft, addWorkingDays } from './casefile.js';
export { addWorkingDays };

export const SRC = {
  booklet: { label: 'EPFO Employees’ Information Booklet', url: 'https://www.epfo.gov.in/wp-content/themes/epfo-child/assets/pdfs/Employees_Information_Booklet.pdf' },
  charter: { label: 'EPFO Citizens’ Charter (Nov 2022)', url: 'https://pmvbry-cdn.epfindia.gov.in/wp-content/uploads/2025/11/CitizenCharter.pdf' },
  edli: { label: 'EPFO EDLI Manual (composite death claim form, e-nomination, payment without nomination)', url: 'https://www.epfo.gov.in/wp-content/uploads/2025/11/EDLI_Manual.pdf' },
  epfigms: { label: 'EPFiGMS home page (menus, OTP, fraud warning)', url: 'https://epfigms.gov.in/' },
  faq: { label: 'EPFO FAQ', url: 'https://www.epfo.gov.in/faq-epfo/' },
  rti: { label: 'RTI Rules 2012: ₹10 fee (rule 3)', url: 'https://ncte.gov.in/website/pdf/RTI/RTI_Rules_2012_31_07_2012.pdf' },
  rbi: { label: 'RBI complaint portal', url: 'https://cms.rbi.org.in/' },
};
export const MEMBER_PORTAL = 'https://unifiedportal-mem.epfindia.gov.in/memberinterface/';
export const HELPLINES = '14470 or 1800118005 (EPFO, toll-free)';

// Read aloud to the worker and printed for the helper. Each line is either EPFO's own warning or a rule Shesh keeps.
export const SAFETY = [
  { hi: 'मदद करने वाले के पास बैठकर ही काम कराइए। OTP आपके फ़ोन पर आएगा; उसे सिर्फ़ पास बैठे मददगार को बताइए, फ़ोन या WhatsApp पर कभी किसी को नहीं।',
    en: 'The worker sits beside the helper the whole time. The OTP comes to the worker’s phone; they say it only to the helper sitting with them, never on a call or WhatsApp.' },
  { hi: 'EPFO या उसके कर्मचारी कभी फ़ोन, मैसेज या WhatsApp पर UAN, पासवर्ड, आधार, बैंक खाता या OTP नहीं माँगते।',
    en: 'EPFO says its staff never ask for UAN, password, PAN, Aadhaar, bank details or OTP over messages, calls, WhatsApp or social media (EPFiGMS home page).' },
  { hi: 'मददगार आपका पासवर्ड, आधार कार्ड, ATM कार्ड या PIN अपने पास न रखे। काम के बाद पोर्टल से लॉग-आउट करवाइए।',
    en: 'The helper keeps none of: UAN password, Aadhaar card, ATM card, PIN. Log out of every portal at the end.' },
  { hi: 'UAN चालू करना मुफ़्त है। EPFO के हर दफ़्तर में मदद-केंद्र है, वहाँ भी यह काम हो सकता है।',
    en: 'UAN activation is free (EPFO booklet, Q18). Every EPFO field office has a facilitation centre (Citizens’ Charter).' },
  { hi: 'शेष यह नहीं जाँच सकती कि मददगार कौन है। किसी भरोसेमंद को ही चुनिए: यूनियन, CSC, या परिवार।',
    en: 'Shesh cannot vouch for the helper. The worker chooses someone they trust.' },
];

// ---------- one block per step the worker still has to do ----------
const BLANKS = ['UAN: ____________ (the worker says it, or reads it from their UAN card)', 'Password: typed by the worker, or reset with “Forgot password” (OTP to their mobile)'];
function block(r, c) {
  const fam = !!c.diagnosis?.familyClaim;
  switch (r.id) {
    case 'returned': return { id: r.id, title: 'The payment came back: fix the bank details, then ask EPFO to pay again', where: 'UAN member portal, then EPFiGMS', url: 'https://epfigms.gov.in/',
      steps: ['Do the “bank details” step below first, so the next payment does not bounce too.', 'Then file on EPFiGMS (step below) with Shesh’s message, adding: “The payment was returned; please pay it again to the corrected account.”', `Call ${HELPLINES} and ask whether a fresh claim is needed. Sources disagree on this; EPFO decides.`],
      src: SRC.epfigms, sure: 'secondary' };
    case 'kyc-bank': return fam
      ? { id: r.id, title: 'Check the bank account given in the death claim', where: 'Your EPFO regional office, through EPFiGMS', url: 'https://epfigms.gov.in/',
          steps: ['In the EPFiGMS complaint (step below), give EPFO the claimant’s correct account number and IFSC (the new IFSC if the bank merged).', `Ask ${HELPLINES} which proof of the account they need.`],
          src: SRC.epfigms, sure: 'secondary' }
      : { id: r.id, title: 'Correct the bank details in UAN', where: 'UAN member portal', url: MEMBER_PORTAL,
          steps: ['Log in with UAN, password and captcha.', 'Open the KYC / bank section (under “Manage”; labels can change, follow the screen).', 'Type the account number and IFSC exactly as in the passbook. If the bank merged, ask the branch for the new IFSC first.', 'Save. The employer approves it online; an SMS comes when it is approved (EPFO booklet, Q27–28).', 'If the employer does not approve: give HR Shesh’s HR message; if nobody responds, complain on EPFiGMS (EPFO booklet, Q26).'],
          blanks: BLANKS, src: SRC.booklet, sure: 'verified' };
    case 'kyc-name': return fam
      ? { id: r.id, title: 'Name in the claim and in the bank passbook differ', where: 'Your EPFO regional office, through EPFiGMS', url: 'https://epfigms.gov.in/',
          steps: ['Mention the difference in the EPFiGMS complaint and ask what EPFO needs to accept it.', `Or ask ${HELPLINES}.`], src: SRC.epfigms, sure: 'secondary' }
      : { id: r.id, title: 'Correct the name in EPFO records', where: 'UAN member portal → Manage → Modify Basic Details', url: MEMBER_PORTAL,
          steps: ['Log in with UAN, password and captcha.', 'Manage → Modify Basic Details.', 'Enter Aadhaar number, name and date of birth exactly as on Aadhaar. Save / Submit, then “Yes”.', 'Tell the employer to approve the name change request (EPFO booklet, Q42).'],
          blanks: BLANKS, src: SRC.booklet, sure: 'verified' };
    case 'file': return { id: r.id, title: 'File the complaint on EPFiGMS', where: 'epfigms.gov.in → Register Grievance', url: 'https://epfigms.gov.in/',
      steps: [fam ? 'Register Grievance. Choose the category that fits the claimant (if unsure which, ask 14470).' : 'Register Grievance → PF Member.',
        'Enter the UAN and captcha, check the details shown, and get the OTP. It goes to the mobile registered with that UAN.',
        'Choose the PF account, and paste Shesh’s message (below) as the complaint.',
        c.passbook && ['NOT_FOUND', 'PARTIAL', 'MATCH_SPLIT'].includes(c.passbook.verdict) ? 'Attach a photo of the passbook page (there is also an “Upload Grievance Document” menu on the home page).' : 'Attach nothing unless EPFO asks; the “Upload Grievance Document” menu is on the home page.',
        'Submit. The registration number comes by SMS and email. Then tell Shesh: “file kar diya, number …”.'],
      blanks: ['UAN of the member: ____________', fam ? 'Claimant’s mobile for OTP: the one EPFO has for this claim' : 'OTP: read aloud by the worker, here, in person'],
      paste: c.draft ? { label: 'Paste this as the complaint', text: c.draft } : null, src: SRC.epfigms, sure: 'secondary' };
    case 'remind': return { id: r.id, title: 'No useful answer? Send a reminder and call', where: 'epfigms.gov.in → Send Reminder / View Status', url: 'https://epfigms.gov.in/',
      steps: [`EPFO’s Citizens’ Charter sets 7 working days for a grievance. After that${r.due ? ` (from ${r.due})` : ''}, use “Send Reminder” with the registration number${c.regNo ? ` (${c.regNo})` : ''}.`, `Call ${HELPLINES}. Ask for the payment date, the account and IFSC used, and the UTR. Tell Shesh what they said: “14470 ne bola …”.`],
      src: SRC.charter, sure: 'verified' };
    case 'rti': return { id: r.id, title: 'Ask for the facts under RTI', where: 'rtionline.gov.in', url: 'https://rtionline.gov.in/',
      steps: ['Submit a request to EPFO (Employees’ Provident Fund Organisation) as the public authority; follow the screen.', 'Paste Shesh’s RTI text (below) and fill the name, UAN and address fields in person.', 'Pay the ₹10 fee online and keep the registration number. EPFO must reply within 30 days.'],
      // The diary quotes officials verbatim and may carry names, so this copy leaves it out; the full RTI stays in the case.
      paste: { label: 'Paste this as the RTI request (the diary of what officials said is in the full RTI in the case, not here)', text: rtiDraft({ ...c, diary: [] }) }, src: SRC.rti, sure: 'secondary' };
    case 'escalate': return { id: r.id, title: 'Escalate', where: 'pgportal.gov.in (CPGRAMS)', url: 'https://pgportal.gov.in/',
      steps: ['Lodge a grievance on CPGRAMS (EPFO’s charter lists it next to EPFiGMS).', 'Give the EPFiGMS number, the RTI reply if any, and Shesh’s case summary.'], src: SRC.charter, sure: 'verified' };
    case 'bank': return { id: r.id, title: 'Ask the bank where the UTR went', where: 'Your bank branch, then cms.rbi.org.in', url: SRC.rbi.url,
      steps: [`Show the branch the UTR ending …${String(c.utr || '').slice(-4)} and ask which account it was credited to, or why it was returned.`, 'If the bank does not resolve it in 30 days, complain to the RBI Ombudsman at cms.rbi.org.in.'], src: SRC.rbi, sure: 'secondary' };
    default: return null;
  }
}

/** The sheet for an open case: one block per step not yet done. Contains no names and no full UTR. */
export function caseSheet(c) {
  const rungs = buildLadder(c).filter(r => !r.done);
  const blocks = rungs.map(r => block(r, c)).filter(Boolean);
  return { kind: 'case', id: c.id, title: `Helper sheet for case ${c.id}`, family: !!c.diagnosis?.familyClaim, safety: SAFETY, blocks,
    forWorker: 'मदद करने वाले के लिए पर्चा तैयार है: हर कदम पर किस पोर्टल पर क्या भरना है, और शेष का कौन-सा संदेश चिपकाना है। OTP आपके फ़ोन पर आएगा; उसे सिर्फ़ पास बैठे मददगार को बताइए।' };
}

// ---------- nominees: Shesh helps decide WHO and WHAT SHARE by voice; the helper types it into e-nomination ----------
const REL = [
  { k: 'wife', hi: 'पत्नी', en: 'Wife', fam: 'yes', rx: /wife|patni|पत्नी|biwi|बीवी|gharwali|घरवाली/i },
  { k: 'husband', hi: 'पति', en: 'Husband', fam: 'yes', rx: /husband|\bpati\b|पति(?!्)|gharwala|घरवाला/i },
  { k: 'daughter', hi: 'बेटी', en: 'Daughter', fam: 'yes', rx: /daughter|\bbeti|betiy|बेटी|बेटियाँ|बेटियां|ladki|लड़की|लड़कियाँ|putri|पुत्री/i },
  { k: 'son', hi: 'बेटा', en: 'Son', fam: 'yes', rx: /\bsons?\b|\bbet[ae]\b|बेटा|बेटे|ladk[ae]\b|लड़का|लड़के|putra|पुत्र/i },
  { k: 'child', hi: 'बच्चा', en: 'Child', fam: 'yes', rx: /child|children|kids?\b|bachch?[ae]|baccha|bache|बच्चा|बच्चे|बच्चों/i },
  { k: 'mother', hi: 'माँ', en: 'Mother', fam: 'parent', rx: /mother|\bmaa\b|\bma\b|mummy|mata|माँ|मां|माता|अम्मा|amma/i },
  { k: 'father', hi: 'पिता', en: 'Father', fam: 'parent', rx: /father|papa|pita|पिता|पापा|बाबूजी|abba/i },
  { k: 'brother', hi: 'भाई', en: 'Brother', fam: 'check', rx: /brother|bhai|भाई/i },
  { k: 'sister', hi: 'बहन', en: 'Sister', fam: 'check', rx: /sister|beh?en|bahan|बहन/i },
];
const NUM = { ek: 1, one: 1, 'एक': 1, do: 2, two: 2, 'दो': 2, teen: 3, three: 3, 'तीन': 3, char: 4, chaar: 4, four: 4, 'चार': 4, paanch: 5, panch: 5, five: 5, 'पाँच': 5, 'पांच': 5, chhe: 6, che: 6, six: 6, 'छह': 6, 'छः': 6, saat: 7, seven: 7, 'सात': 7 };
const toDigits = s => String(s).replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d));

/** "patni aur do betiyan" → [{rel:'wife'}, {rel:'daughter'}, {rel:'daughter'}]. Returns [] when nothing is recognised. */
export function parseNominees(raw) {
  const people = [];
  for (const seg of toDigits(raw).split(/\s*(?:,|\band\b|\baur\b|और|तथा|&|\+|\/)\s*/i)) {
    const r = REL.find(x => x.rx.test(seg)); if (!r) continue;
    // The count comes before the relation ("do betiyan", "2 sons"); "beti 18 saal ki" is an age, not a count.
    const before = seg.slice(0, seg.search(r.rx)).trim().split(/\s+/).filter(Boolean);
    const w = before[before.length - 1] || '';
    const n = /^\d$/.test(w) ? Number(w) : (NUM[w.toLowerCase()] || 1);
    for (let i = 0; i < n; i++) people.push({ rel: r.k, hi: r.hi, en: r.en, fam: r.fam });
  }
  return people.slice(0, 12);
}
/** Equal shares that add up to exactly 100 (the portal needs a total of 100%). */
export function equalShares(n) {
  if (!n) return []; const base = Math.floor(100 / n), extra = 100 - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}
/** "50, 30, 20" → [50,30,20] when there is one number per nominee and they add up to 100; otherwise null. */
export function parseShares(raw, n) {
  const nums = (toDigits(raw).match(/\d{1,3}/g) || []).map(Number).filter(x => x > 0 && x <= 100);
  return nums.length === n && nums.reduce((a, b) => a + b, 0) === 100 ? nums : null;
}
/** Warnings about the plan, all from EPFO's booklet (family rule) or EPS rules (pension). */
export function nomineeNotes(plan) {
  const notes = [];
  const hasFamily = plan.people.some(p => p.fam === 'yes');
  const outside = plan.people.filter(p => p.fam === 'check');
  if (outside.length) notes.push({ hi: `${[...new Set(outside.map(p => p.hi))].join(', ')}: अगर आपकी शादी हुई है या बच्चे हैं, तो नॉमिनी परिवार से ही होना चाहिए, वरना नॉमिनेशन अमान्य होगा। पक्का न हो तो EPFO दफ़्तर से पूछिए।`,
    en: 'If the member has a family (spouse, children), a nominee outside the family makes the nomination INVALID (EPFO booklet). Brother/sister: check with the EPFO office.' });
  if (plan.people.some(p => p.fam === 'parent')) notes.push({ hi: 'माता-पिता परिवार में तभी गिने जाते हैं जब वे आप पर निर्भर हों।', en: 'Parents count as family when they are dependent on the member (EPF Scheme para 2(g)).' });
  if (plan.minor) notes.push({ hi: '18 साल से कम उम्र के हर नॉमिनी के लिए एक अभिभावक का नाम, रिश्ता और पता देना होगा।', en: 'For each nominee under 18, give a guardian’s name, relationship and address (EPFO booklet, step 7).' });
  if (hasFamily) notes.push({ hi: 'पेंशन इस बँटवारे से नहीं मिलती: वह EPS के नियम से पति या पत्नी को, और ज़्यादा से ज़्यादा दो बच्चों को 25 साल की उम्र तक मिलती है। यह बँटवारा PF और बीमा के लिए है।',
    en: 'Pension is not split by these shares: EPS pays the spouse, and children (maximum 2, up to age 25). The shares apply to the PF amount (and EDLI insurance).' });
  notes.push({ hi: 'शादी के बाद नया नॉमिनेशन ज़रूरी है; पुराना अमान्य हो जाता है। जब चाहें बदल सकते हैं, आख़िरी नॉमिनेशन ही मान्य होता है।', en: 'A nomination made before marriage becomes invalid on marriage. Members can re-file any number of times; only the latest is valid (EPFO booklet).' });
  return notes;
}

export function enominationSheet(plan = null) {
  const rows = plan?.people?.length ? plan.people.map((p, i) => ({ n: i + 1, rel: p.en, relHi: p.hi, share: plan.shares?.[i] ?? null })) : [];
  return { kind: 'enomination', title: 'Helper sheet: e-nomination (EPF Form 2)', safety: SAFETY, rows, minor: !!plan?.minor, notes: plan ? nomineeNotes(plan) : nomineeNotes({ people: [] }),
    blocks: [
      { id: 'enom-ready', title: 'Before you start', where: 'Have these ready', url: MEMBER_PORTAL,
        steps: ['The member’s mobile number is linked with their Aadhaar, and the UAN is activated and Aadhaar-linked.', 'Member’s profile photo (JPG, under 100 KB) and permanent/current address are updated (View → Profile).',
          'For EACH nominee, bring: Aadhaar number, name and date of birth as on Aadhaar, relationship, address, bank account number with IFSC, and a photo (JPG, under 100 KB).', 'For a nominee under 18: the guardian’s name, relationship and address.',
          'No computer? EPFO field offices file e-nomination online for members who visit (EDLI Manual 10.2.1.1).'], src: SRC.booklet, sure: 'verified' },
      { id: 'enom-steps', title: 'File the e-nomination', where: 'UAN member portal → Manage → E-nomination', url: MEMBER_PORTAL,
        steps: ['Log in with UAN, password and captcha. EPFO advises a desktop browser.', 'Manage → E-nomination. Check the details shown (name, date of birth, address, joining dates) and click “Proceed”.',
          'Click “Yes” to update the family declaration, then “Add family details” for each nominee (“Add Row” for more). Save family details.', 'Under “Nomination details”, enter each nominee’s share in %. The shares must add up to 100. Click “Save EPF nomination”.',
          'Click “e-sign”, enter the member’s Aadhaar Virtual ID (VID) to get an OTP on the Aadhaar-linked mobile, and enter the OTP. The worker reads the OTP out here, in person.', 'Done: the nomination is registered. Give a copy to the employer for their record.'],
        blanks: BLANKS, src: SRC.booklet, sure: 'verified' },
    ],
    forWorker: 'नॉमिनेशन का पर्चा तैयार है: हर नॉमिनी के लिए क्या-क्या लाना है, और पोर्टल पर कहाँ भरना है। आख़िर में आधार OTP आपके फ़ोन पर आएगा; उसे सिर्फ़ पास बैठे मददगार को बताइए।' };
}

// ---------- after a member dies: who claims, which forms, what the family can get ----------
export function deathClaimSheet() {
  return { kind: 'death', title: 'Helper sheet: claims after a PF member dies', safety: SAFETY,
    blocks: [
      { id: 'death-who', title: 'Who claims, and how', where: 'UAN member portal (nominee’s online claim) or the EPFO regional office', url: MEMBER_PORTAL,
        steps: ['The nominee, legal heir or dependant must approach EPFO; the money is not sent automatically (Citizens’ Charter).',
          'If the member had filed e-nomination, the nominee can file the claim online with an OTP on the nominee’s own Aadhaar-linked mobile (EPFO booklet). EPFO’s website links “Death Claim Filing” to the member portal.',
          'If there was no nomination, the insurance (EDLI) goes to the family members in equal shares, with exclusions such as adult sons and married daughters whose husbands are alive (EDLI Manual 5.4.3). Ask the EPFO office how the PF amount will be divided.'],
        src: SRC.charter, sure: 'verified' },
      { id: 'death-forms', title: 'The forms', where: 'Composite Claim Form (death cases)', url: SRC.edli.url,
        steps: ['One composite form covers Form 20 (PF), Form 10D (pension) and Form 5(IF) (insurance); tick what applies (EDLI Manual 4.1.1).',
          'The employer fills some fields (for example non-contributory service) and attests the form.', 'Large family: if there are more than five family members, their details go on a separate sheet attested by the employer (composite form, item 11).',
          'Insurance (EDLI) is paid only if the member died while in service: at least ₹2,50,000 and at most ₹7,00,000 (EPFO booklet).'],
        blanks: ['Name of the deceased member, UAN or PF number, date of death: filled in person from the family’s documents'], src: SRC.edli, sure: 'verified' },
      { id: 'death-pension', title: 'Family pension (EPS): what each person can get', where: 'Form 10D', url: SRC.booklet.url,
        steps: ['Widow/widower: 50% of the member’s pension, or ₹1,000 a month, whichever is higher.', 'Children: a maximum of 2 children up to age 25, each 25% of the widow pension or ₹250, whichever is higher.',
          'A disabled child: for life. Orphans (no parent): 75% of the widow pension or ₹750, maximum 2, up to age 25.', 'Nominee pension and dependent-parent pension exist when there is no family (EPFO booklet, EPS benefits).'],
        src: SRC.booklet, sure: 'verified' },
      { id: 'death-time', title: 'How long it should take, and what if the money does not come', where: 'EPFiGMS, or tell Shesh', url: 'https://epfigms.gov.in/',
        steps: ['EPFO’s Citizens’ Charter: Form 20 and Form 5(IF) claims, 3 working days (20 days under the scheme).', 'If the claim shows “Settled” but the money did not come, tell Shesh “settled hai par paisa nahi aaya”: Shesh then drafts the complaint for the claimant.',
          `Help: any EPFO office’s facilitation centre, or ${HELPLINES}.`], src: SRC.charter, sure: 'verified' },
    ],
    forWorker: 'डेथ क्लेम का पर्चा तैयार है: कौन क्लेम करे, कौन-से फ़ॉर्म, और परिवार को क्या-क्या मिल सकता है। इसे मददगार या EPFO दफ़्तर को दिखाइए।' };
}

/** Plain text for WhatsApp, download and print. */
export function sheetText(s) {
  const L = [s.title, '='.repeat(Math.min(60, s.title.length)), '',
    'FOR THE WORKER AND THE HELPER, BEFORE YOU START', ...s.safety.map(x => `• ${x.en}\n  ${x.hi}`), ''];
  if (s.rows?.length) {
    L.push('NOMINEES (decided with Shesh by voice; type them in “Add family details”)');
    for (const r of s.rows) L.push(`${r.n}. ${r.rel} (${r.relHi})${r.share != null ? `: ${r.share}%` : ': share ____ %'}   Aadhaar no., name and DOB as on Aadhaar, address, bank a/c + IFSC, photo: bring in person`);
    if (!s.rows.some(r => r.share != null)) L.push('Shares: decide together; they must add up to 100%.');
    L.push('');
  }
  if (s.notes?.length) { L.push('RULES TO KNOW'); for (const n of s.notes) L.push(`• ${n.en}\n  ${n.hi}`); L.push(''); }
  s.blocks.forEach((b, i) => {
    L.push(`STEP ${i + 1}. ${b.title}`, `Where: ${b.where}${b.url ? `  (${b.url})` : ''}`);
    b.steps.forEach((t, j) => L.push(`  ${j + 1}) ${t}`));
    if (b.blanks?.length) L.push('  Fill in person, never written here:', ...b.blanks.map(t => `   - ${t}`));
    if (b.paste) L.push(`  ${b.paste.label}:`, '  ----------', ...b.paste.text.split('\n').map(t => `  ${t}`), '  ----------');
    L.push(`  Source: ${b.src.label}${b.sure === 'secondary' ? ' (menu labels not in an EPFO document: follow the screen)' : ''}`, '');
  });
  L.push('Made by Shesh. Shesh adds no UAN, Aadhaar, password, OTP or names; text the worker typed or dictated into the complaint is included as they said it. Fictional demo: not an EPFO app.');
  return L.join('\n');
}
