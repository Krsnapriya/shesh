// Gaps a worker hits before the portal opens (login, OTP, UAN), bank-account rules from EPFO's booklet (Q15–16),
// and a Telugu-speaking worker completing every route. Telugu words are NOT native-reviewed (see docs/FACTS.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/conversation.js';
import { classifyScope } from '../public/scope.js';
import { caseSheet, enominationSheet, deathClaimSheet, sheetText, parseNominees, loginHelp, loginSheet } from '../public/helpsheet.js';
import { buildLadder } from '../public/casefile.js';

async function say(lines, c = C.newConversation({ today: '2026-12-07' })) {
  let o = C.startVoice(c); c = o.conv; const log = [];
  for (const l of lines) { o = await C.turn(c, l); c = o.conv; log.push({ said: l, reply: o.replies.join(' '), fx: o.effects }); }
  return { c, log, last: log.at(-1) };
}
const kinds = r => r.fx.map(e => e.type + (e.kind ? ':' + e.kind : ''));
const TO_BANK = ['Complaint बंद हो गई, पर मेरे पैसे नहीं आए', 'haan', 'nahi, koi payment nahi aaya', 'haan bana do'];

// ---------- privacy: numbers spoken with the word "number" ----------
test('redaction: a mobile or Aadhaar number is hidden even when the sentence says "number"', () => {
  for (const t of ['mera naya mobile number 98765 43210 hai', 'mobile number 9876543210', 'aadhaar number 1234 5678 9012', 'मेरा आधार नंबर 1234-5678-9012 है', '+91 98765 43210 mera number']) {
    const r = C.sanitize(t); assert.equal(r.hit, true, t); assert.doesNotMatch(r.text, /\d{5}/, t);
  }
  for (const t of ['file kar diya, number EPFHO/E/2026/0001234', 'UTR number SBIN426312345678 mila']) assert.equal(C.sanitize(t).hit, false, t);
});
test('redaction: saying the word OTP without a number is not treated as telling the OTP', async () => {
  const { last } = await say([...TO_BANK, 'OTP nahi aata']);
  assert.ok(!kinds(last).includes('redacted'));
});

// ---------- login help, by voice, at any point ----------
const LOGIN = [
  ['OTP nahi aata', /आधार सेवा केंद्र/, 'otp'],
  ['mobile number badal gaya', /Forgot Password/, 'otp'],
  ['mera UAN nahi pata', /Know your UAN|9966044425/, 'uan'],
  ['password bhool gaya', /Forgot Password/, 'password'],
  ['UAN activate kaise karein', /Activate UAN/, 'activate'],
  ['mere do UAN hain', /uanepf@epfindia\.gov\.in/, 'two_uan'],
  ['UAN aadhaar se link nahi hai', /e-KYC/, 'aadhaar_seed'],
  ['passbook nahi dikh raha portal par', /PF ट्रस्ट|employer|कंपनी/, 'exempted'],
];
test('login help: each problem gets its sourced answer and a helper sheet', async () => {
  for (const [said, rx, id] of LOGIN) {
    assert.equal(loginHelp(said)?.id, id, said);
    const { last } = await say([said]);
    assert.match(last.reply, rx, said);
    assert.ok(kinds(last).includes('sheet:login'), said);
  }
});
test('login help mid bank question comes back to the bank question', async () => {
  for (const [said] of LOGIN.slice(0, 4)) {
    const { c } = await say(TO_BANK); assert.equal(c.diag.step, 'bank');
    const o = await C.turn(c, said);
    assert.match(o.replies.join(' '), /किस बैंक में है/, said);
    const o2 = await C.turn(o.conv, 'Syndicate Bank'); assert.match(o2.replies.join(' '), /Canara/, said);
  }
});
test('login help is not triggered by a long story that mentions OTP or password', () => {
  assert.equal(loginHelp('claim settled ho gaya tha, otp bhi aaya tha, password bhi tha, par paisa abhi tak account mein nahi aaya'), null);
});
test('where to find a helper: free EPFO facilitation centre, red flags, and the stated limit', async () => {
  const { last } = await say(['madad kahan milegi']);
  assert.match(last.reply, /मदद-केंद्र/); assert.match(last.reply, /मुफ़्त/); assert.match(last.reply, /जाँच नहीं कर सकती/);
});

// ---------- every sheet starts with "can the worker log in?" ----------
test('sheets: a login check comes before the steps, for the worker, the e-nomination and the death claim', async () => {
  const { c } = await say([...TO_BANK, 'skip', 'skip']);
  for (const s of [caseSheet(c.activeCase), enominationSheet({ people: parseNominees('patni'), shares: [100], minor: false })]) {
    const t = sheetText(s);
    assert.ok(t.indexOf('Aadhaar Service Centre') < t.indexOf('STEP 2'), s.kind);
    for (const rx of [/Know your UAN/, /Activate UAN/, /Forgot Password/, /uanepf@epfindia\.gov\.in/, /9966044425/]) assert.match(t, rx, s.kind);
  }
  const d = sheetText(deathClaimSheet());
  assert.match(d, /claimant’s own Aadhaar-linked mobile/); assert.match(d, /composite claim form/i);
  const l = sheetText(loginSheet('otp'));
  assert.match(l, /Aadhaar Service Centre/); assert.match(l, /Q31/);
});

// ---------- bank account rules (booklet Q15, Q16) ----------
test('bank step: pending-claim rule and the own-or-spouse account rule are on the sheet', async () => {
  const { c } = await say([...TO_BANK, 'Syndicate Bank', 'skip']);
  const t = sheetText(caseSheet(c.activeCase));
  assert.match(t, /cannot be changed while a claim is pending/); assert.match(t, /joint only with (the|their) spouse/);
});
test('bank step: a joint account with a parent, or a Jan Dhan / zero-balance account, is flagged without claiming it bounced', async () => {
  let r = await say([...TO_BANK, 'SBI, joint account papa ke saath hai']);
  assert.match(r.last.reply, /पति या पत्नी/); assert.ok(r.c.diag.account === 'joint_other');
  r = await say([...TO_BANK, 'SBI jan dhan khata hai']);
  assert.match(r.last.reply, /सीमा/); assert.doesNotMatch(r.last.reply, /लौट गया|bounce/); assert.equal(r.c.diag.account, 'capped');
  r = await say([...TO_BANK, 'SBI jan dhan khata hai', 'skip', 'skip']);
  const ladder = buildLadder(r.c.activeCase).map(x => x.what).join(' ');
  assert.match(ladder, /limit/);
});

// ---------- a Telugu-speaking worker, every route ----------
test('Telugu: the scope reader understands settled-not-received, death and nominee stories', () => {
  assert.equal(classifyScope('నా పీఎఫ్ క్లెయిమ్ సెటిల్ అయింది కానీ డబ్బులు ఇంకా రాలేదు').scope, 'not_received');
  const d = classifyScope('మా నాన్న చనిపోయారు పీఎఫ్ డబ్బులు ఎలా తీసుకోవాలి'); assert.equal(d.scope, 'death_claim'); assert.equal(d.familyClaim, true);
  const f = classifyScope('నా భర్త చనిపోయారు క్లెయిమ్ సెటిల్ అయింది కానీ డబ్బులు రాలేదు'); assert.equal(f.scope, 'not_received'); assert.equal(f.familyClaim, true);
  assert.equal(classifyScope('నేను నామినీ మార్చాలి ఎలా చేయాలి').scope, 'nominee');
});
test('Telugu: relations and counts for the nominee planner', () => {
  const p = parseNominees('భార్య మరియు ఇద్దరు పిల్లలు');
  assert.deepEqual(p.map(x => x.rel), ['wife', 'child', 'child']);
  assert.deepEqual(parseNominees('అమ్మ, నాన్న').map(x => x.rel), ['mother', 'father']);
  assert.deepEqual(parseNominees('ముగ్గురు కూతుళ్లు').map(x => x.rel), ['daughter', 'daughter', 'daughter']);
});
test('Telugu worker: settled but not received, to an open case', async () => {
  const { c, log } = await say(['నా పీఎఫ్ క్లెయిమ్ సెటిల్ అయింది కానీ డబ్బులు ఇంకా రాలేదు', 'అవును', 'లేదు, ఏ పేమెంట్ రాలేదు', 'అవును, మెసేజ్ తయారు చేయండి', 'ఎస్బీఐ', 'వదిలేయండి']);
  assert.ok(c.session.draft, log.map(l => l.said + ' → ' + l.reply.slice(0, 80)).join('\n'));
  assert.ok(c.activeCase, log.map(l => l.said + ' → ' + l.reply.slice(0, 80)).join('\n'));
});
test('Telugu worker: nominee planner to the e-nomination sheet', async () => {
  const { last, c } = await say(['నేను నామినీ మార్చాలి ఎలా చేయాలి', 'అవును', 'భార్య మరియు ఇద్దరు పిల్లలు', 'సమానంగా', 'అవును']);
  const sh = last.fx.find(e => e.type === 'sheet' && e.kind === 'enomination');
  assert.ok(sh, last.reply); assert.deepEqual(sh.plan.shares, [34, 33, 33]); assert.equal(sh.plan.minor, true);
  assert.equal(c.nom, null);
});
test('Telugu worker: stopping the planner, and the death route', async () => {
  let r = await say(['నేను నామినీ మార్చాలి ఎలా చేయాలి', 'అవును', 'ఆపండి']);
  assert.equal(r.c.nom, null); assert.match(r.last.reply, /छोड़ दी/);
  r = await say(['మా నాన్న చనిపోయారు పీఎఫ్ డబ్బులు ఎలా తీసుకోవాలి', 'అవును']);
  assert.ok(kinds(r.last).includes('sheet:death'), r.last.reply);
  r = await say(['మా నాన్న చనిపోయారు పీఎఫ్ డబ్బులు ఎలా తీసుకోవాలి', 'కాదు']);
  assert.ok(!kinds(r.last).includes('sheet:death'));
});
test('Telugu worker: the family claim (death, settled, unpaid) becomes the claimant’s complaint after yes', async () => {
  const { c } = await say(['నా భర్త చనిపోయారు క్లెయిమ్ సెటిల్ అయింది కానీ డబ్బులు రాలేదు', 'అవును']);
  assert.equal(c.familyClaim, true);
});
test('Telugu worker: login help ("OTP రావడం లేదు")', async () => {
  const { last } = await say(['ఓటీపీ రావడం లేదు']);
  assert.match(last.reply, /आधार सेवा केंद्र/); assert.ok(kinds(last).includes('sheet:login'));
});

// ---------- review fixes (7 Dec) ----------
test('Telugu worker: skipping or not knowing a name never invents a name mismatch', async () => {
  let r = await say(['నా పీఎఫ్ క్లెయిమ్ సెటిల్ అయింది కానీ డబ్బులు ఇంకా రాలేదు', 'అవును', 'లేదు, ఏ పేమెంట్ రాలేదు', 'అవును, మెసేజ్ తయారు చేయండి', 'ఎస్బీఐ', 'వదిలేయండి']);
  assert.equal(r.c.diag.step, null); assert.ok(!r.c.diag.nameA);
  assert.ok(!buildLadder(r.c.activeCase).some(x => x.id === 'kyc-name'));
  r = await say(['నా పీఎఫ్ క్లెయిమ్ సెటిల్ అయింది కానీ డబ్బులు ఇంకా రాలేదు', 'అవును', 'లేదు, ఏ పేమెంట్ రాలేదు', 'అవును, మెసేజ్ తయారు చేయండి', 'ఎస్బీఐ', 'రమేష్ కుమార్ యాదవ్', 'తెలియదు']);
  assert.equal(r.c.diag.step, null); assert.ok(!buildLadder(r.c.activeCase).some(x => x.id === 'kyc-name'));
  assert.doesNotMatch(r.last.reply, /नाम अलग हैं/);
});
test('redaction: a spoken password is hidden ("at the rate"), a question about the password is not', () => {
  for (const t of ['mera password ramesh at the rate 1973 hai', 'password Ramesh 1973', 'mera password hai abc@1973']) assert.equal(C.sanitize(t).hit, true, t);
  for (const t of ['password bhool gaya', 'password reset karna hai', 'पासवर्ड भूल गया', 'password nahi yaad']) assert.equal(C.sanitize(t).hit, false, t);
});
test('bank step: "khata aadhaar/mobile ke saath link hai" is not a joint account', async () => {
  for (const t of ['SBI, khata aadhaar ke saath link hai', 'SBI, account mobile ke saath juda hai', 'SBI, joint account wife ke saath']) {
    const r = await say([...TO_BANK, t]); assert.equal(r.c.diag.account ?? null, null, t); assert.doesNotMatch(r.last.reply, /जॉइंट/, t);
  }
});
test('a case command that mentions a new number stays a case command', async () => {
  const { c } = await say([...TO_BANK, 'skip', 'skip']);
  const o = await C.turn(c, 'naya number mila EPFHO/E/2026/0001234');
  assert.ok(!o.effects.some(e => e.type === 'sheet' && e.kind === 'login'));
  assert.doesNotMatch(o.replies.join(' '), /आधार सेवा केंद्र/);
});
