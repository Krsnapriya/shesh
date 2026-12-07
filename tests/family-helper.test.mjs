import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/conversation.js';
import { classifyScope } from '../public/scope.js';
import { caseSheet, enominationSheet, deathClaimSheet, sheetText, parseNominees, equalShares, parseShares, nomineeNotes } from '../public/helpsheet.js';
import { buildLadder, rtiDraft, hrMessage, addUtr, markFiled } from '../public/casefile.js';

async function say(lines, c = C.newConversation({ today: '2026-12-07' })) {
  let o = C.startVoice(c); c = o.conv; const log = [];
  for (const l of lines) { o = await C.turn(c, l); c = o.conv; log.push({ said: l, reply: o.replies.join(' '), fx: o.effects }); }
  return { c, log, last: log.at(-1) };
}
const kinds = r => r.fx.map(e => e.type + (e.kind ? ':' + e.kind : ''));

// ---------- the scope reader ----------
test('scope: a death claim that is settled but unpaid stays in scope, as a family claim', () => {
  for (const t of ['papa ki death ke baad claim settled hua par paisa nahi aaya', 'my husband died, claim settled for rs 5151 but not received', 'पति की मृत्यु के बाद क्लेम settled दिखा पर पैसे नहीं आए']) {
    const r = classifyScope(t); assert.equal(r.scope, 'not_received', t); assert.equal(r.familyClaim, true, t);
  }
});
test('scope: other death questions and nominee changes get their own routes', () => {
  assert.equal(classifyScope('mere pati ki death ho gayi PF kaise milega').scope, 'death_claim');
  assert.equal(classifyScope('पिताजी का निधन हो गया, क्लेम रिजेक्ट हो गया').scope, 'death_claim');
  assert.equal(classifyScope('nominee kaise badlun').scope, 'nominee');
  assert.equal(classifyScope('मुझे अपनी पत्नी को नॉमिनी बनाना है').scope, 'nominee');
});
test('scope: the member’s own Form 10D or a passing nominee mention is NOT a family claim', () => {
  const own = classifyScope('I had filled form 10d and status indicates Claim Settled. However, I have not received the funds yet');
  assert.equal(own.scope, 'not_received'); assert.equal(own.familyClaim, false);
  const passing = classifyScope('claim settled but money not received, nominee details also correct');
  assert.equal(passing.scope, 'not_received'); assert.equal(passing.familyClaim, false);
});

// ---------- family claim: confirmed first, then the claimant's complaint ----------
test('family claim: asked first; only a haan makes it a family claim; nahi carries on normally', async () => {
  const yes = await say(['papa ki death ke baad claim settled hua par paisa nahi aaya', 'haan']);
  assert.match(yes.log[0].reply, /मृत्यु हुई/); assert.equal(yes.c.familyClaim, true); assert.equal(yes.c.session.familyClaim, true);
  const no = await say(['papa ki death ke baad claim settled hua par paisa nahi aaya', 'nahi']);
  assert.equal(no.c.familyClaim, false); assert.equal(no.c.session.familyClaim, undefined);
  assert.match(no.last.reply, /गलत समझी/);
});
test('family claim: the draft, name check, ladder, RTI and HR message are about the late member’s claim', async () => {
  const { c, log } = await say(['papa ki death ke baad claim settled hua par paisa nahi aaya', 'haan', 'haan', 'nahi, koi payment nahi aaya', 'haan bana do', 'Syndicate Bank', 'Ramesh Kumar Yadav', 'R K Yadav']);
  assert.match(c.session.draft, /स्वर्गीय/); assert.match(c.session.draft, /UAN: _+/);
  assert.ok(log.some(l => /क्लेम या नॉमिनेशन में आपका नाम/.test(l.reply)), 'asks the claimant’s name in the claim, not the member’s EPFO name');
  assert.ok(log.some(l => /अगर क्लेम में पुराना IFSC/.test(l.reply)));
  const ladder = buildLadder(c.activeCase);
  assert.equal(ladder[0].id, 'kyc-bank'); assert.doesNotMatch(ladder[0].where, /UAN member portal/, 'a family member cannot use the late member’s UAN KYC');
  assert.match(ladder.find(r => r.id === 'kyc-name').where, /EPFiGMS/);
  assert.match(rtiDraft(c.activeCase), /death claim/); assert.match(hrMessage(c.activeCase, 'en'), /death claim/);
});

// ---------- nominees by voice ----------
test('nominee parsing: relations and counts, never names; ages are not counts', () => {
  assert.deepEqual(parseNominees('patni aur do betiyan').map(p => p.rel), ['wife', 'daughter', 'daughter']);
  assert.deepEqual(parseNominees('पत्नी और दो बेटियाँ').map(p => p.rel), ['wife', 'daughter', 'daughter']);
  assert.deepEqual(parseNominees('meri biwi, 3 bachche aur maa').map(p => p.rel), ['wife', 'child', 'child', 'child', 'mother']);
  assert.deepEqual(parseNominees('beti 18 saal ki aur beta').map(p => p.rel), ['daughter', 'son']);
  assert.deepEqual(parseNominees('dost'), []);
});
test('nominee shares always add up to exactly 100', () => {
  for (let n = 1; n <= 12; n++) assert.equal(equalShares(n).reduce((a, b) => a + b, 0), 100, `n=${n}`);
  assert.deepEqual(parseShares('50, 30 aur 20', 3), [50, 30, 20]);
  assert.equal(parseShares('50 50', 3), null); assert.equal(parseShares('60 60', 2), null);
});
test('nominee rules: outside-family, parents, minors, pension and marriage notes come from the plan', () => {
  const notes = nomineeNotes({ people: parseNominees('patni aur bhai'), minor: true }).map(n => n.en).join(' ');
  assert.match(notes, /INVALID/); assert.match(notes, /guardian/); assert.match(notes, /maximum 2, up to age 25/); assert.match(notes, /marriage/);
  assert.match(nomineeNotes({ people: parseNominees('maa') }).map(n => n.en).join(' '), /dependent/);
});
test('nominee route: asked first, then planned by voice; the sheet comes only at the end', async () => {
  const { log, c } = await say(['mujhe apni patni ko nominee banana hai', 'haan', 'patni aur do betiyan', 'haan', 'haan']);
  assert.match(log[0].reply, /नॉमिनी जोड़ना या बदलना/); assert.deepEqual(kinds(log[0]), ['scope_question']);
  assert.ok(!log.slice(0, 4).some(l => kinds(l).includes('sheet:enomination')), 'no sheet before the plan is finished');
  assert.match(log[3].reply, /34%/);
  const sheet = log[4].fx.find(e => e.type === 'sheet');
  assert.deepEqual(sheet.plan.shares, [34, 33, 33]); assert.equal(sheet.plan.minor, true);
  assert.ok(!log.some(l => /नाम बताइए|आधार नंबर बताइए/.test(l.reply)), 'never asks for names or Aadhaar');
  assert.equal(c.nom, null); assert.deepEqual(c.lastNomPlan.shares, [34, 33, 33]);
});
test('nominee route: shares that do not add up are asked once more, then left to the helper; chhodo exits', async () => {
  const bad = await say(['nominee add karna hai', 'haan', 'pati aur beti', '70 70', '10 10', 'nahi']);
  assert.match(bad.log[3].reply, /जोड़ 100/); assert.match(bad.log[4].reply, /मददगार के साथ तय/);
  assert.equal(bad.log[5].fx.find(e => e.type === 'sheet').plan.shares, null);
  const quit = await say(['nominee add karna hai', 'haan', 'chhodo']);
  assert.equal(quit.c.nom, null); assert.match(quit.last.reply, /छोड़ दी/);
});
test('a nominee question in the middle of a complaint is asked first and never touches the complaint', async () => {
  const base = await say(['Complaint बंद हो गई, पर मेरे पैसे नहीं आए', 'haan']);
  const phase = base.c.session.phase, draft = base.c.session.draft;
  let o = await C.turn(base.c, 'nominee kaise badlun'); assert.match(o.replies.join(' '), /नॉमिनी जोड़ना या बदलना/);
  o = await C.turn(o.conv, 'nahi');
  assert.equal(o.conv.session.phase, phase); assert.equal(o.conv.session.draft, draft); assert.equal(o.conv.nom, null);
});

// ---------- after a death ----------
test('death claim route: asked first; after haan the death-claim sheet and the claimant flag', async () => {
  const { log, c } = await say(['mere pati ki death ho gayi PF kaise milega', 'haan']);
  assert.deepEqual(kinds(log[0]), ['scope_question']);
  assert.ok(kinds(log[1]).includes('sheet:death')); assert.match(log[1].reply, /फ़ॉर्म 20/); assert.equal(c.familyClaim, true);
  const t = sheetText(deathClaimSheet());
  for (const must of [/Form 20/, /Form 10D/, /5\(IF\)/, /more than five family members/, /₹2,50,000/, /maximum of 2 children up to age 25/, /equal shares/]) assert.match(t, must);
});

// ---------- the helper sheet ----------
test('helper sheet: one block per step left, the complaint to paste, OTP safety, and no identifiers', async () => {
  const { c } = await say(['Complaint बंद हो गई, पर मेरे पैसे नहीं आए', 'haan', 'nahi, koi payment nahi aaya', 'haan bana do', 'Syndicate Bank', 'Ramesh Kumar Yadav', 'R K Yadav']);
  const withUtr = addUtr(markFiled(c.activeCase, 'EPFIGMS/E/2026/0012345', '2026-12-07'), 'N326261234567890', '2026-12-08');
  const s = caseSheet(withUtr), t = sheetText(s);
  const left = buildLadder(withUtr).filter(r => !r.done).map(r => r.id);
  assert.deepEqual(s.blocks.map(b => b.id), ['login', ...left], 'the login check first, then every remaining step');
  assert.doesNotMatch(t, /Ramesh|Yadav/, 'no names'); assert.doesNotMatch(t, /N326261234567890/, 'no full UTR'); assert.match(t, /…7890/);
  assert.doesNotMatch(t, /\b\d{12}\b/, 'no 12-digit numbers (Aadhaar/UAN)');
  assert.match(t, /OTP/); assert.match(t, /never on a call or WhatsApp/); assert.match(t, /Modify Basic Details|KYC/);
  const fresh = sheetText(caseSheet(c.activeCase)); assert.ok(fresh.includes(c.activeCase.draft.split('\n')[0]), 'the complaint text is on the sheet to paste');
  assert.ok(s.blocks.every(b => b.src?.url && b.steps.length), 'every block has steps and a source');
});
test('“parcha” in a case opens the helper sheet; the case reply tells the worker it exists', async () => {
  const { log } = await say(['Complaint बंद हो गई, पर मेरे पैसे नहीं आए', 'haan', 'nahi, koi payment nahi aaya', 'haan bana do', 'skip', 'skip', 'parcha']);
  assert.match(log[5].reply, /“पर्चा” कहिए/);
  assert.ok(kinds(log[6]).includes('sheet:case')); assert.match(log[6].reply, /OTP/);
});
test('e-nomination sheet: EPFO’s steps, what to bring per nominee, and the plan', () => {
  const t = sheetText(enominationSheet({ people: parseNominees('patni aur beti'), shares: [60, 40], minor: false }));
  for (const must of [/Manage → E-nomination/, /e-sign/, /Virtual ID/, /add up to 100/, /Wife \(पत्नी\): 60%/, /Daughter \(बेटी\): 40%/, /under 100 KB/, /field offices/]) assert.match(t, must);
});

test('helper sheet: names in the diary (officials quoted verbatim) never reach the sheet', async () => {
  const { c } = await say(['Complaint बंद हो गई, पर मेरे पैसे नहीं आए', 'haan', 'nahi, koi payment nahi aaya', 'haan bana do', 'skip', 'skip', '14470 helpline ne bola ki Sharma ji dekhenge, 10 din lagenge']);
  assert.ok(c.activeCase.diary.some(d => /Sharma/.test(d.said)), 'the diary has the name');
  assert.match(rtiDraft(c.activeCase), /Sharma/, 'the full RTI in the case keeps it');
  assert.doesNotMatch(sheetText(caseSheet(c.activeCase)), /Sharma/);
});
test('helper sheet from a shared link (no names in the link) never prints “undefined”', async () => {
  const { c } = await say(['Complaint बंद हो गई, पर मेरे पैसे नहीं आए', 'haan', 'nahi, koi payment nahi aaya', 'haan bana do', 'SBI', 'Ramesh Kumar Yadav', 'Suresh Patel']);
  const { shareLink, readShared } = await import('../public/casefile.js');
  const shared = readShared('#' + shareLink(c.activeCase, 'https://x.example').split('#')[1]);
  const t = sheetText(caseSheet(shared));
  assert.doesNotMatch(t, /undefined/); assert.match(t, /Modify Basic Details/); assert.doesNotMatch(t, /Ramesh|Suresh/);
  assert.doesNotMatch(buildLadder(shared).map(r => r.what).join(' '), /undefined/);
});
test('a nominee question during the bank check comes back to the bank question, either way', async () => {
  const base = await say(['Complaint बंद हो गई, पर मेरे पैसे नहीं आए', 'haan', 'nahi, koi payment nahi aaya', 'haan bana do']);
  assert.equal(base.c.diag.step, 'bank');
  let o = await C.turn(base.c, 'nominee kaise badlun'); o = await C.turn(o.conv, 'nahi');
  assert.match(o.replies.join(' '), /किस बैंक में है/);
  o = await C.turn(base.c, 'nominee kaise badlun'); o = await C.turn(o.conv, 'haan'); o = await C.turn(o.conv, 'maa'); o = await C.turn(o.conv, 'nahi');
  assert.match(o.replies.join(' '), /किस बैंक में है/, 'after the planner, Shesh asks the bank question again');
  o = await C.turn(o.conv, 'Syndicate Bank');
  assert.match(o.replies.join(' '), /Canara/, 'the next answer is read as the bank');
});
