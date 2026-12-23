/* Shesh conversation controller: one decision path for every channel (web, WhatsApp, phone).
 * Pure apart from the injected `understand` call. It never speaks, renders or stores anything itself:
 * it returns the Hindi replies to say and the effects a channel should show. Channels own audio, UI and storage.
 */
import { newSession, startVoiceOnly, startFromDocument, stepSession, classifyUtterance, lockIntent, PHASES, PHASE_KINDS, COMMAND_KINDS, amountSaid } from './meaninglock.js';
import { scriptLanguage } from './speech-text.js';
import { reconcile, reconcileLedger } from './reconcile.js';
import { newCase, nextStep, markFiled, addUtr, withDiagnosis, withPassbook, addDiary, syncCase } from './casefile.js';
import { detectMergedBank, checkIfsc, matchNames, detectReturned } from './diagnose.js';
import { spokenDate } from './fixture.js';
import { classifyScope, SCOPE_TEXT, OUT_OF_SCOPE, mentionsNominee } from './scope.js';
import { sanitize } from './redact.js';
import { parseNominees, equalShares, parseShares, nomineeNotes, caseSheet, loginHelp, HELPER_WHERE } from './helpsheet.js';

export const LANG_NAMES = { 'hi-IN': 'हिंदी', 'en-IN': 'English', 'te-IN': 'తెలుగు', 'ta-IN': 'தமிழ்', 'bn-IN': 'বাংলা', 'mr-IN': 'मराठी', 'kn-IN': 'ಕನ್ನಡ', 'gu-IN': 'ગુજરાતી', 'ml-IN': 'മലയാളം', 'pa-IN': 'ਪੰਜਾਬੀ', 'od-IN': 'ଓଡ଼ିଆ' };
// What the worker said about the account itself (EPFO booklet Q16). A joint account with a parent or sibling, or a
// Jan Dhan / zero-balance / basic account that may carry a deposit limit. Spouse-joint accounts are fine.
const ACCT_JOINT = /joint|जॉइंट|ज्वाइंट|साझा|జాయింట్/i;
const ACCT_REL = '(?:papa|pita|father|maa|mother|mummy|bhai|brother|beh?en|bahan|sister|beta|son|beti|daughter|पापा|पिता|माँ|मां|भाई|बहन|बेटा|बेटी|నాన్న|అమ్మ|అన్న|తమ్ముడు|అక్క|చెల్లి)';
// "khata papa ke saath hai": a relation right next to "ke saath". "khata aadhaar ke saath link hai" is not a joint account.
const ACCT_WITH_REL = new RegExp(`${ACCT_REL}\\s*(?:ji\\s*)?(?:ke|के|का)\\s*(?:saath|sath|साथ|naam|नाम)|(?:saath|साथ)\\s*(?:mein|me|में)?\\s*${ACCT_REL}|${ACCT_REL}\\s*(?:తో|తోటి)`, 'i');
const ACCT_SPOUSE = /wife|patni|पत्नी|biwi|husband|\bpati\b|पति|gharwal|భార్య|భర్త/i;
const ACCT_CAP = /jan\s*dhan|जन\s*धन|zero\s*balance|ज़ीरो\s*बैलेंस|जीरो\s*बैलेंस|basic\s*(?:savings|account|khata)|\bbsbd\b|chhota\s*khata|छोटा\s*खाता|small\s*account|జన్\s*ధన్|జీరో\s*బ్యాలెన్స్/i;
export function accountCue(text) {
  const t = String(text || '');
  if (ACCT_CAP.test(t)) return 'capped';
  if ((ACCT_JOINT.test(t) || ACCT_WITH_REL.test(t)) && !ACCT_SPOUSE.test(t)) return 'joint_other';
  return null;
}
const SKIP = /^(skip|chhodo|छोड़ो|छोड़ें|baad mein|बाद में|వద్దు|తర్వాత)$|వదిలేయ|తెలియదు|తెలీదు|గుర్తు\s*లేదు|pata nahi|पता नहीं|nahi pata|नहीं पता|don.?t know|rehne do|रहने दो|chhod do|छोड़ दो|skip karo/i;
const cleanName = t => String(t).replace(/^(mera|meri|मेरा|मेरी|my)\s+(naam|नाम|name)\s*(hai|है|is)?\s*/i, '').replace(/\s*(hai|है|likha hai|लिखा है|likha|लिखा)\s*[।.]?$/i, '').replace(/[।.]$/, '').trim();
// Where the conversation was before a side question (nominee): the pending bank/name check, or Shesh's last question.
const DIAG_ASK = { bank: 'अब बताइए, आपका खाता किस बैंक में है?', name_bank: 'बैंक पासबुक पर आपका नाम कैसे लिखा है?', name_epfo: 'EPFO में आपका नाम कैसे लिखा है?' };
const NOM_ASK = { who: 'रिश्ते बताइए, जैसे “पत्नी और दो बेटियाँ”। नाम मत बताइए।', share: 'क्या PF का पैसा सब में बराबर बाँटना है? हाँ कहिए, या हर एक का हिस्सा प्रतिशत में बोलिए।', minor: 'क्या कोई नॉमिनी 18 साल से कम उम्र का है?' };
// The question still waiting for an answer, asked again after a side answer (login help, where to find a helper).
function pendingAsk(c) {
  if (c.nom) return NOM_ASK[c.nom.step] || '';
  if (c.pendingScope) { const ps = c.pendingScope; return (ps.scope === 'family_claim' ? SCOPE_TEXT.family_claim.ask : SCOPE_TEXT[ps.scope]?.ask) || ''; }
  if (c.pendingEvidence || c.pendingConflict || c.pendingCaseAction) return 'और पहले वाले सवाल का जवाब “हाँ” या “नहीं” में दीजिए।';
  if (c.diag?.step || c.activeCase || c.session.draft) return resumeAsk(c);
  return 'और अगर PF का पैसा अटका है, तो अपनी बात बताइए।';
}
const resumeAsk = c => (c.diag?.step ? (c.diag.step === 'name_epfo' && c.familyClaim ? 'क्लेम या नॉमिनेशन में आपका नाम कैसे लिखा है?' : DIAG_ASK[c.diag.step]) : c.session.lastReply) || '';
const emptyDiag = returned => ({ step: null, bank: null, bankText: '', nameA: '', nameB: '', returned: returned || null });

export function newConversation({ today = new Date().toISOString().slice(0, 10), lang = 'auto' } = {}) {
  // Real channels resolve "kal" / "parson" against today, not the web demo's fixed fictional date.
  return { session: { ...newSession(), sessionDate: today }, diag: emptyDiag(), activeCase: null, pendingEvidence: null, pendingConflict: null, pendingCaseAction: null, pendingScope: null, familyClaim: false, nom: null, lastNomPlan: null, scopeAsked: false, saidBankIssue: false, passbookResult: null,
    replyLang: lang === 'auto' ? 'hi-IN' : lang, langMode: lang, helper: false, today };
}

// OTPs, passwords and long account numbers never travel further than this function.
export { sanitize };

function currentDiagnosis(c) {
  const d = {}; const g = c.diag;
  if (g.returned) d.returned = g.returned;
  if (g.bank) d.bankName = { into: g.bank.into, name: g.bank.names[0], year: g.bank.year };
  if (c.saidBankIssue && !g.bank) d.bankIssue = true;
  if (c.familyClaim) d.familyClaim = true;
  if (g.account) d.account = g.account;
  if (g.nameA && g.nameB) { const r = matchNames(g.nameA, g.nameB); d.name = { verdict: r.verdict, score: r.score, a: g.nameA, b: g.nameB }; }
  return d;
}
const out = c => ({ conv: c, replies: [], effects: [] });
const say = (o, t) => { o.replies.push(t); return o; };
const fx = (o, e) => { o.effects.push(e); return o; };
function saveCase(o, c) { o.conv.activeCase = c; fx(o, { type: 'case', case: c }); }

// ---------- evidence entry points ----------
export function startDocument(conv, doc) {
  const fresh = { ...newSession(), sessionDate: conv.today || conv.session?.sessionDate };
  const o = out({ ...conv, session: fresh, diag: emptyDiag(), pendingEvidence: null, pendingConflict: null });
  const ret = detectReturned(doc?.status, doc?.remarks, doc?.grievanceStatus);
  if (ret) { o.conv.diag = emptyDiag(ret); fx(o, { type: 'returned', returned: ret }); }
  const r = startFromDocument(fresh, doc); o.conv.session = r.state; fx(o, { type: 'state', receipt: r.receipt });
  // The reader missed the amount: Shesh asks for it, and the next answer that carries an amount completes the document.
  const amt = Number(doc?.amount); o.conv.pendingDoc = Number.isFinite(amt) && amt > 0 ? null : { ...doc };
  say(o, r.reply);
  if (ret) say(o, `ज़रूरी बात: EPFO की स्थिति में लिखा है कि पैसा वापस लौट गया${ret.date ? `, ${ret.date} को` : ''}। यानी पैसा खोया नहीं, बैंक ने लौटा दिया। अक्सर खाता बंद होने या IFSC/नाम न मिलने से ऐसा होता है।`);
  return o;
}
export function startVoice(conv) { const r = startVoiceOnly(conv.session); const o = out({ ...conv, session: r.state }); fx(o, { type: 'state', receipt: r.receipt }); return say(o, r.reply); }

function claimForMatch(c) {
  const d = c.session.document; if (d?.amount && d?.settledDate) return { amount: d.amount, settledDate: d.settledDate };
  const s = c.activeCase?.summary; if (s?.claimAmount && s?.settledDate) return { amount: s.claimAmount, settledDate: s.settledDate };
  return null;
}
export function addStatement(conv, transactions) {
  const o = out({ ...conv }); const claim = claimForMatch(conv);
  if (!claim) return say(o, 'पहले क्लेम का स्क्रीनशॉट दिखाइए या अपनी बात बताइए, ताकि मुझे रकम और सेटलमेंट की तारीख पता हो।');
  const st = conv.session; const observedDate = st.worker?.paymentDate && st.worker.paymentDate !== 'unknown' ? st.worker.paymentDate : null;
  const r = reconcile({ claim, transactions, observedDate });
  o.conv.passbookResult = r; fx(o, { type: 'passbook', result: r });
  if (conv.activeCase) saveCase(o, withPassbook(conv.activeCase, r));
  const obs = r.observed;
  if (st.phase === PHASES.SOURCE && obs && (obs.proposal === 'salary' || obs.proposal === 'pf')) {
    o.conv.pendingEvidence = { kind: obs.proposal, amount: obs.proposal === 'pf' && r.verdict === 'MATCH_FULL' ? obs.credit : null };
    const what = obs.proposal === 'salary' ? `${obs.date.slice(8)} तारीख का ${obs.credit} रुपये वाला पैसा हर महीने आता है और उस पर सैलरी लिखा है, यह सैलरी लगती है।` : `${obs.date.slice(8)} तारीख का ${obs.credit} रुपये वाला पैसा आपका PF लगता है।`;
    return say(o, `पासबुक देख ली। ${what} ${r.explainHi} क्या यह सही है?`);
  }
  return say(o, `पासबुक देख ली। ${r.explainHi}`);
}
export function addLedger(conv, payouts, transactions) {
  const o = out({ ...conv });
  const expected = (payouts || []).filter(x => x.type !== 'advance' || x.settledDate).map(x => ({ label: x.label, amount: x.amount, settledDate: x.settledDate }));
  if (!expected.length) return say(o, 'EPFO के कागज़ पर कोई भुगतान साफ नहीं पढ़ा गया। साफ फ़ोटो भेजिए।');
  const L = reconcileLedger({ expected, transactions: transactions || [], claimTotal: conv.session.document?.amount || conv.activeCase?.summary?.claimAmount || null });
  o.conv.passbookResult = { ...L, verdict: L.missing ? 'NOT_FOUND' : 'LEDGER', explainEn: L.explainEn, evidence: L.evidence };
  fx(o, { type: 'ledger', result: L });
  if (conv.activeCase) saveCase(o, withPassbook(conv.activeCase, { verdict: L.missing ? 'NOT_FOUND' : L.unsure ? 'AMBIGUOUS' : 'MATCH_FULL', claim: { amount: expected.reduce((s, x) => s + x.amount, 0), settledDate: expected[0].settledDate }, coverage: L.parts[0]?.coverage || {}, explainEn: L.explainEn, evidence: L.evidence }));
  return say(o, `दोनों पासबुक मिला लीं। ${L.explainHi}`);
}

// ---------- one turn ----------
// understand: async ({utterance, phase, question, sessionDate, claimAmount, language}) => model reading, or null when offline.
export async function turn(conv, raw, { understand = null, lang = null, prob = 1 } = {}) {
  const { text, hit } = sanitize(raw);
  const o = out({ ...conv });
  if (!text.trim()) return o;
  if (hit) { fx(o, { type: 'redacted' }); return say(o, 'OTP, पासवर्ड या खाता नंबर मुझे भी मत बताइए। मैं इनके बिना ही आपकी मदद कर सकती हूँ।'); }
  const c = o.conv;
  if (c.pendingDoc) {
    const a = amountSaid(text); const doc = c.pendingDoc; c.pendingDoc = null;
    if (a) return startDocument(c, { ...doc, amount: a });
  }
  // Typed text carries no language: take it from the script (Telugu letters, or English words), as for VAANI.
  if (!lang) { lang = scriptLanguage(text); prob = 1; }
  // Switch reply language only on a real sentence, never on a bank or person's name.
  if (c.langMode === 'auto' && lang && !c.diag.step && text.trim().split(/\s+/).length >= 4) {
    const before = c.replyLang;
    if (lang === 'hi-IN') c.replyLang = 'hi-IN'; else if (LANG_NAMES[lang] && lang !== 'en-IN' && prob >= 0.6) c.replyLang = lang; else if (lang === 'en-IN' && prob >= 0.9 && !/[ऀ-ॿ]/.test(text)) c.replyLang = 'en-IN';
    if (c.replyLang !== before) fx(o, { type: 'lang', lang: c.replyLang });
  }
  // Login trouble ("OTP nahi aata", "UAN nahi pata") and "where do I find a helper": answered at any point, from short
  // utterances only. Information, not an action, so no "haan" is needed; any pending question is asked again after it.
  const lh = loginHelp(text);
  const hw = !lh && text.trim().split(/\s+/).length <= 12 && HELPER_WHERE.rx.test(text);
  if (lh || hw) {
    if (lh) fx(o, { type: 'sheet', kind: 'login', topic: lh.id });
    return say(o, `${lh ? lh.hi + ' मददगार के लिए इसका पर्चा भेज दिया है।' : HELPER_WHERE.hi} ${pendingAsk(c)}`.trim());
  }
  if (c.pendingEvidence) {
    const pe = c.pendingEvidence; c.pendingEvidence = null; const k = classifyUtterance(text, PHASES.CONSENT).kind;
    if (k === 'yes') {
      const reader = { mode: 'evidence', agreed: true, rulesKind: pe.kind, llmKind: 'passbook', why: 'passbook evidence, confirmed by you' };
      let r = stepSession(c.session, text, { intent: { kind: pe.kind }, reader });
      if (pe.kind === 'pf' && pe.amount && r.state.phase === PHASES.AMOUNT) r = stepSession(r.state, String(pe.amount), { intent: { kind: 'amount', amount: pe.amount }, reader });
      return apply(o, r, true);
    }
    if (k === 'no') {
      const sub = classifyUtterance(text, c.session.phase).kind;
      if (!['pf', 'salary', 'correct_origin'].includes(sub)) return say(o, `ठीक है, पासबुक का अनुमान छोड़ती हूँ। ${c.session.lastReply || ''}`);
    }
  }
  if (c.pendingConflict) {
    const pc = c.pendingConflict; c.pendingConflict = null; const k = classifyUtterance(text, PHASES.CONSENT).kind;
    if (k === 'yes') {
      if (c.activeCase) saveCase(o, addDiary(c.activeCase, { who: 'Worker (contradicts passbook)', said: pc.said, date: c.today }));
      return apply(o, stepSession(c.session, pc.said, { intent: pc.intent, reader: { ...pc.reader, agreed: true, why: 'worker insists; passbook disagrees (noted in the case)' } }));
    }
    return say(o, `ठीक है। ${c.session.lastReply || ''}`);
  }
  if (c.pendingCaseAction) {
    const pa = c.pendingCaseAction; c.pendingCaseAction = null; const k = classifyUtterance(text, PHASES.CONSENT).kind;
    if (k === 'yes' && c.activeCase) {
      if (pa.type === 'filed') { saveCase(o, markFiled(c.activeCase, pa.reg || '', c.today)); const n = c.activeCase.ladder.find(r => r.id === 'remind');
        fx(o, { type: 'reminders' }); return say(o, `दर्ज कर लिया${pa.reg ? `, नंबर ${pa.reg}` : ''}। अगर ${n?.due ? spokenDate(n.due) : '7 कामकाजी दिन'} तक काम का जवाब न आए, तो रिमाइंडर भेजिए और 14470 पर फ़ोन कीजिए।`); }
      if (pa.type === 'utr') { saveCase(o, addUtr(c.activeCase, pa.utr, c.today)); return say(o, 'UTR दर्ज कर लिया। अब बैंक से पूछिए कि यह पैसा किस खाते में गया। यह कदम केस में जोड़ दिया है।'); }
    }
    if (k === 'no') return say(o, 'ठीक है, कुछ दर्ज नहीं किया।');
  }
  if (c.pendingScope) {
    // Out-of-scope routes are only given after the worker says yes; "no" goes back to the normal flow with their story.
    const ps = c.pendingScope; c.pendingScope = null; const k = classifyUtterance(text, PHASES.CONSENT).kind;
    if (ps.scope === 'family_claim') {
      if (k === 'yes') {
        c.familyClaim = true; c.session = { ...c.session, familyClaim: true }; fx(o, { type: 'scope', scope: 'family_claim' });
        if (ps.then === 'returned' && !c.diag.returned) { c.pendingScope = { scope: 'returned', text: ps.text, lang: ps.lang }; return say(o, SCOPE_TEXT.returned.ask); }
        say(o, 'ठीक है, यह क्लेम आपके नाम से आगे बढ़ाएँगे।');
        return interpret(o, ps.text, { understand, lang: ps.lang });
      }
      if (k === 'no') say(o, 'ठीक है, मैं गलत समझी।');
      return interpret(o, ps.text, { understand, lang: ps.lang });
    }
    if (k === 'yes' && ps.scope === 'nominee') {
      fx(o, { type: 'scope', scope: 'nominee' }); c.nom = { step: 'who', tries: 0 };
      return say(o, `${SCOPE_TEXT.nominee.refer} किन-किन को नॉमिनी बनाना है? रिश्ते बताइए, जैसे “पत्नी और दो बेटियाँ”।`);
    }
    if (k === 'yes' && ps.scope === 'death_claim') {
      // They confirmed it is a late member's claim: if it later turns out "settled, not received", the complaint is the claimant's.
      c.familyClaim = true; c.session = { ...c.session, familyClaim: true };
      fx(o, { type: 'scope', scope: 'death_claim' }); fx(o, { type: 'sheet', kind: 'death' });
      return say(o, SCOPE_TEXT.death_claim.refer);
    }
    if (ps.mid) return say(o, `ठीक है। ${resumeAsk(c)}`);   // a mid-flow question never re-reads the old words
    if (k === 'yes' && ps.scope === 'returned') {
      c.diag = { ...c.diag, returned: c.diag.returned || { date: null, said: true } }; fx(o, { type: 'returned', returned: c.diag.returned }); fx(o, { type: 'scope', scope: 'returned' });
      say(o, SCOPE_TEXT.returned.note);
      if (c.session.phase !== PHASES.PROBLEM) return interpret(o, ps.text, { understand, lang: ps.lang });
      // "Yes, it was sent and came back" already confirms the money is not in the bank: this haan is the read-back's answer.
      const reader = { mode: 'scope', agreed: true, rulesKind: 'nonreceipt', llmKind: null, why: 'worker confirmed the payment was returned' };
      const r1 = stepSession(c.session, ps.text, { intent: { kind: 'nonreceipt' }, reader });
      return apply(o, stepSession(r1.state, text, { intent: { kind: 'yes' }, reader }));
    }
    if (k === 'yes') { fx(o, { type: 'scope', scope: ps.scope }); return say(o, SCOPE_TEXT[ps.scope].refer); }
    // "nahi, settled hai par paisa nahi aaya": the new words carry the correction, so read them, not the old story.
    const says = text.trim().split(/\s+/).length >= 4;
    if (k === 'no') { say(o, 'ठीक है, मैं गलत समझी।'); return interpret(o, says ? text : ps.text, { understand, lang: ps.lang }); }
    return interpret(o, says ? text : ps.text, { understand, lang: ps.lang });
  }
  if (c.nom) return handleNom(o, text);
  // "Nominee kaise badlun?" at any point: ask first; it never touches the complaint in progress.
  if (mentionsNominee(text) && text.trim().split(/\s+/).length <= 12 && c.session.phase !== PHASES.WELCOME && !(c.session.phase === PHASES.PROBLEM && !c.scopeAsked)) {
    c.pendingScope = { scope: 'nominee', text, lang: lang || null, mid: true }; fx(o, { type: 'scope_question', scope: 'nominee', cue: 'nominee' });
    return say(o, SCOPE_TEXT.nominee.ask);
  }
  if (c.diag.step) return handleDiag(o, text);
  if (c.activeCase && caseCommand(o, text)) return o;
  if (c.session.phase === PHASES.WELCOME) c.session = startVoiceOnly(c.session).state;
  // The worker's first story: is this the problem Shesh is built for? Ask, never dismiss.
  const words = text.trim().split(/\s+/).length;
  const sc = c.session.phase === PHASES.PROBLEM && !c.scopeAsked && words >= 2 ? classifyScope(text) : null;
  if (sc && (words >= 5 || sc.familyClaim || sc.scope === 'nominee')) {
    c.scopeAsked = true;
    if (sc.bankIssue) c.saidBankIssue = true;
    if (sc.familyClaim && sc.scope !== 'death_claim') {
      c.pendingScope = { scope: 'family_claim', text, lang: lang || null, then: sc.scope };
      fx(o, { type: 'scope_question', scope: 'family_claim', cue: sc.cue });
      return say(o, SCOPE_TEXT.family_claim.ask);
    }
    if (OUT_OF_SCOPE.has(sc.scope) || (sc.scope === 'returned' && !c.diag.returned)) {
      c.pendingScope = { scope: sc.scope, text, lang: lang || null };
      fx(o, { type: 'scope_question', scope: sc.scope, cue: sc.cue });
      return say(o, SCOPE_TEXT[sc.scope].ask);
    }
  }
  return interpret(o, text, { understand, lang, prob });
}

async function interpret(o, text, { understand = null, lang = null } = {}) {
  const c = o.conv;
  let llm = null;
  if (understand) { try { llm = await understand({ utterance: text, phase: c.session.phase, question: c.session.lastReply || '', sessionDate: c.session.sessionDate, claimAmount: c.session.document?.amount || null, facts: Object.fromEntries(Object.entries(c.session.facts || {}).map(([k, v]) => [k, v.value])), lastFact: c.session.lastSlot || null, language: lang }); } catch { llm = null; } }
  // Defence in depth: whatever model sits behind `understand`, a kind that isn't allowed in this phase abstains.
  if (llm && ![...(PHASE_KINDS[c.session.phase] || PHASE_KINDS.problem), ...COMMAND_KINDS].includes(llm.kind)) llm = { ...llm, rejectedKind: llm.kind === 'unrecognized' ? undefined : llm.kind, kind: 'unrecognized' };
  const { intent, reader } = lockIntent(c.session, text, llm);
  // A rejected claim is not a "settled but not received" problem: ask, using the existing scope question, before going on.
  if (!c.rejectedAsked) {
    const peek = stepSession(c.session, text, { intent, reader });
    if (peek.state.facts?.claimStatus?.value === 'rejected' && ['CONFIRM_CRITICAL_NEGATION', 'OFFER_DRAFT', 'DRAFT_CREATED', 'ASK_PAYMENT_ORIGIN'].includes(peek.receipt.action)) {
      c.rejectedAsked = true; c.pendingScope = { scope: 'rejected', text, lang: lang || null };
      fx(o, { type: 'scope_question', scope: 'rejected', cue: 'rejected' });
      return say(o, SCOPE_TEXT.rejected.ask);
    }
  }
  fx(o, { type: 'reading', reader, gloss: llm?.gloss || '' });
  const eff = intent.kind === 'confirm_reading' ? intent.proposed : intent;
  // Never silently let a spoken claim override the worker's own passbook evidence.
  const pb = c.passbookResult, claimed = Number(c.session.document?.amount || 0);
  const conflict = pb && ((c.session.phase === PHASES.AMOUNT && eff.kind === 'amount' && pb.verdict === 'NOT_FOUND' && (eff.amount === -1 || eff.amount >= claimed * 0.5))
    || (c.session.phase === PHASES.SOURCE && eff.kind === 'pf' && pb.observed?.label === 'salary'));
  if (conflict) {
    c.pendingConflict = { intent: eff, reader, said: text };
    return say(o, eff.kind === 'pf' ? 'आपकी पासबुक में वह पेमेंट हर महीने आने वाली सैलरी जैसा दिखता है, उस पर सैलरी लिखा है। क्या आप पक्का कह रहे हैं कि वह PF था? हाँ कहें तो मैं आपकी बात दर्ज करूँगी, और पासबुक से मेल न खाने की बात भी।'
      : 'आपकी पासबुक में सेटलमेंट के बाद ऐसी कोई रकम नहीं दिखी। क्या यह पैसा किसी दूसरे खाते में आया? हाँ कहें तो मैं आपकी बात दर्ज करूँगी, और पासबुक से मेल न खाने की बात भी।');
  }
  return apply(o, stepSession(c.session, text, { intent, reader }));
}

function apply(o, r, fromEvidence = false) {
  const c = o.conv; const before = c.session; c.session = r.state;
  fx(o, { type: 'state', receipt: r.receipt });
  let reply = r.reply;
  if (reply && fromEvidence) reply = reply.replace('आपके अनुसार', 'पासबुक और आपकी पुष्टि के अनुसार');
  if (!reply) return o;
  if (r.receipt.action === 'DRAFT_CREATED' && c.session.draft) {
    if (!c.activeCase) { const c0 = newCase(c.session, { now: c.today, diagnosis: currentDiagnosis(c) }); saveCase(o, c.passbookResult ? withPassbook(c0, c.passbookResult) : c0); }
    else saveCase(o, syncCase(c.activeCase, c.session));
    fx(o, { type: 'draft', draft: c.session.draft });
    c.diag = { ...emptyDiag(c.diag.returned), step: 'bank' };
    return say(o, 'आपका संदेश तैयार है। सुनना हो तो “सुनाओ” कहिए। भेजने से पहले दो छोटी जाँच, ताकि पैसा फिर न अटके: आपका खाता किस बैंक में है?');
  }
  // A later correction supersedes what the open case says (and its draft), so a stale message is never shared.
  if (c.activeCase && !c.helper && (JSON.stringify(before.worker) !== JSON.stringify(c.session.worker) || before.draft !== c.session.draft)) saveCase(o, syncCase(c.activeCase, c.session));
  return say(o, reply);
}

function handleDiag(o, text) {
  const c = o.conv; const g = { ...c.diag }; c.diag = g;
  const ask = { bank: 'अब बताइए, आपका खाता किस बैंक में है?', name_bank: 'बैंक पासबुक पर आपका नाम कैसे लिखा है?', name_epfo: 'EPFO में आपका नाम कैसे लिखा है?' }[g.step];
  if (/sunao|सुनाओ|padho|पढ़ो|read it|dobara/i.test(text) && c.session.draft) { fx(o, { type: 'read_draft', draft: c.session.draft, language: c.session.draftLanguage }); return say(o, ask); }
  const skip = SKIP.test(text.trim());
  if (g.step === 'bank') {
    g.bankText = skip ? '' : text; const merged = skip ? null : detectMergedBank(text); g.bank = merged;
    const m = text.toUpperCase().match(/\b[A-Z]{4}0[A-Z0-9]{6}\b/); const ifsc = m ? checkIfsc(m[0]) : null;
    fx(o, { type: 'diag', bankText: g.bankText, merged, ifsc });
    g.account = skip ? null : accountCue(text);
    g.step = 'name_bank'; if (c.activeCase) saveCase(o, withDiagnosis(c.activeCase, currentDiagnosis(c)));
    const lead = merged ? `ध्यान दीजिए: ${merged.names[0].replace(/\b\w/g, x => x.toUpperCase())} अब ${merged.into} का हिस्सा है। ${c.familyClaim ? 'अगर क्लेम में पुराना IFSC दिया है' : 'अगर UAN में पुराना IFSC है'}, तो पैसा वापस लौट सकता है। इसे सबसे पहले ठीक करना होगा।` : skip ? 'ठीक है।' : 'ठीक है, यह बैंक किसी विलय से नहीं बदला है।';
    const acct = g.account === 'joint_other' ? ' EPFO के मुताबिक़ खाता आपके अपने नाम पर हो, या सिर्फ़ पति या पत्नी के साथ जॉइंट; यह बात केस में जोड़ दी है।'
      : g.account === 'capped' ? ' EPFO चेतावनी देता है कि जिस खाते में जमा की सीमा हो, उसमें दिक्कत हो सकती है। बैंक से पूछिए कि इस खाते पर कोई सीमा तो नहीं; यह बात केस में जोड़ दी है।' : '';
    return say(o, `${lead}${acct} अब बताइए, बैंक पासबुक पर आपका नाम ठीक कैसे लिखा है?`);
  }
  if (g.step === 'name_bank') {
    g.nameA = skip ? '' : cleanName(text); g.step = 'name_epfo';
    if (skip) { g.step = null; return finishDiag(o, ''); }
    return say(o, c.familyClaim ? 'और क्लेम या नॉमिनेशन में आपका नाम कैसे लिखा है? पता न हो तो “पता नहीं” कहिए।' : 'और EPFO या UAN में आपका नाम कैसे लिखा है? पता न हो तो “पता नहीं” कहिए।');
  }
  if (g.step === 'name_epfo') {
    g.step = null;
    if (skip || !g.nameA) return finishDiag(o, '');
    g.nameB = cleanName(text); const r = matchNames(g.nameA, g.nameB);
    fx(o, { type: 'diag', bankText: g.bankText, merged: g.bank, name: r, a: g.nameA, b: g.nameB });
    const line = r.verdict === 'same' ? 'दोनों नाम एक ही हैं, बस लिखावट या लिपि अलग है। यह रुकावट की वजह नहीं लगती।'
      : r.verdict === 'variant' ? `नाम लगभग एक जैसे हैं, पर पूरी तरह नहीं, जैसे छोटा अक्षर या अधूरा नाम। EPFO इसे mismatch मान सकता है, ${c.familyClaim ? 'इसलिए शिकायत में यह बात लिखिए।' : 'इसलिए HR से ठीक करवाना अच्छा रहेगा।'}`
      : 'बैंक और EPFO में नाम अलग हैं। यह पैसा अटकने की असली वजह हो सकती है। इसे केस में पहले कदम में रखा है।';
    return finishDiag(o, line);
  }
  return o;
}
function finishDiag(o, line) {
  const c = o.conv; c.diag = { ...c.diag, step: null };
  saveCase(o, c.activeCase ? withDiagnosis(c.activeCase, currentDiagnosis(c)) : newCase(c.session, { diagnosis: currentDiagnosis(c), now: c.today }));
  const first = nextStep(c.activeCase); const who = first.id === 'file' ? ' इसे आपके EPFO क्षेत्रीय कार्यालय की शिकायत शाखा पढ़ेगी।' : '';
  return say(o, `${line ? line + ' ' : ''}आपका केस ${c.activeCase.id.replaceAll('-', ' ')} तैयार है। पहला कदम: ${first.hi}${who} आगे का पूरा रास्ता भेज दिया है: कहाँ जाएगा, कौन देखेगा, और कब आगे बढ़ना है। पढ़ना-लिखना मुश्किल हो तो “पर्चा” कहिए: मदद करने वाले के लिए हर कदम लिख दूँगी।`);
}

// ---------- nominees by voice: who, what share, any minors. Names, Aadhaar and bank details are never asked here ----------
const STOP_NOM = /^(?:(?:chhodo|छोड़ो|छोड़ें|cancel|skip|stop|later|band karo|बंद करो|rehne do|रहने दो|baad mein|बाद में|ఆపు|ఆపండి|తర్వాత)(?:\s|$)|ఆపేయ|వదిలేయ|వదిలెయ)/i;
const EQUAL = /barabar|बराबर|equal|सम(ान)?\s*हिस्से|సమానం|సమానంగా/i;
const groupHi = people => { const m = new Map(); for (const p of people) m.set(p.hi, (m.get(p.hi) || 0) + 1); return [...m].map(([h, n]) => n > 1 ? `${n} ${h}` : h).join(', '); };
function handleNom(o, text) {
  const c = o.conv; const n = { ...c.nom }; c.nom = n;
  const back = () => (c.diag?.step || c.activeCase ? ` ${resumeAsk(c)}` : '');
  if (STOP_NOM.test(text.trim())) { c.nom = null; return say(o, `ठीक है, नॉमिनी की सूची छोड़ दी।${back()}`); }
  const finish = minor => {
    const plan = { people: n.people, shares: n.shares || null, minor }; c.nom = null; c.lastNomPlan = plan;
    fx(o, { type: 'sheet', kind: 'enomination', plan });
    const notes = nomineeNotes(plan).filter(x => !/शादी के बाद/.test(x.hi)).map(x => x.hi).slice(0, 2);
    return say(o, `नॉमिनी की सूची तैयार है: ${n.people.map((p, i) => `${p.hi}${n.shares ? ` ${n.shares[i]}%` : ''}`).join(', ')}। ${notes.join(' ')} मददगार के लिए पर्चा भेज दिया है। हर नॉमिनी का आधार, नाम और जन्मतिथि आधार के हिसाब से, पता, बैंक खाता और फ़ोटो साथ लाइए; ये मुझे मत बताइए।${c.diag?.step ? back() : ''}`);
  };
  if (n.step === 'who') {
    const people = parseNominees(text);
    if (!people.length) {
      if (++n.tries >= 2) { c.nom = null; fx(o, { type: 'sheet', kind: 'enomination', plan: null }); return say(o, `मैं रिश्ते समझ नहीं पाई। मददगार के लिए नॉमिनेशन का पूरा पर्चा भेज दिया है; उसमें सब लिखा है।${c.diag?.step ? back() : ''}`); }
      return say(o, 'रिश्ते बताइए, जैसे “पत्नी और दो बेटियाँ” या “माँ और भाई”। नाम मत बताइए।');
    }
    n.people = people; n.tries = 0;
    if (people.length === 1) { n.shares = [100]; n.step = 'minor'; return say(o, `${groupHi(people)}। एक ही नॉमिनी हैं, तो पूरा 100% उन्हीं का। क्या वे 18 साल से कम उम्र के हैं?`); }
    n.step = 'share';
    return say(o, `${groupHi(people)}: कुल ${people.length} लोग। क्या PF का पैसा सब में बराबर बाँटना है? हाँ कहिए, या इसी क्रम में हर एक का हिस्सा प्रतिशत में बोलिए, जैसे “50, 25, 25”।`);
  }
  if (n.step === 'share') {
    const k = classifyUtterance(text, PHASES.CONSENT).kind;
    const sh = parseShares(text, n.people.length) || (k === 'yes' || EQUAL.test(text) ? equalShares(n.people.length) : null);
    if (!sh) {
      if (++n.tries >= 2) { n.shares = null; n.step = 'minor'; n.tries = 0; return say(o, 'हिस्से 100 के बराबर नहीं बने। यह मददगार के साथ तय कर लीजिए; कुल 100% होना चाहिए। क्या कोई नॉमिनी 18 साल से कम उम्र का है?'); }
      return say(o, `${n.people.length} हिस्से बताइए जिनका जोड़ 100 हो, या बराबर बाँटने के लिए “हाँ” कहिए।`);
    }
    n.shares = sh; n.step = 'minor'; n.tries = 0;
    return say(o, `हिस्से: ${n.people.map((p, i) => `${p.hi} ${sh[i]}%`).join(', ')}। क्या कोई नॉमिनी 18 साल से कम उम्र का है?`);
  }
  if (n.step === 'minor') {
    const k = classifyUtterance(text, PHASES.CONSENT).kind;
    if (k === 'yes' || k === 'no') return finish(k === 'yes');
    if (++n.tries >= 2) return finish(null);
    return say(o, 'हाँ या नहीं: क्या कोई नॉमिनी 18 साल से कम उम्र का है?');
  }
  c.nom = null; return o;
}

function caseCommand(o, text) {
  const c = o.conv; const t = text.toLowerCase();
  // Case-changing commands are short. A long story that mentions "file" or "madad" is a story, not a command (same rule as MeaningLock).
  // (A long "14470 ne bola ki …" is still saved to the diary: that only records what the worker said.)
  const shortCmd = text.trim().split(/\s+/).length <= 12;
  // Assisted filing: a sheet for whoever helps the worker type it in, with the worker beside them for the OTP.
  if (shortCmd && /(parcha|parchi|पर्चा|पर्ची|helper sheet|\bsheet\b|షీట్|kaise bhar|कैसे भर|form kaise|फ़ॉर्म कैसे|फॉर्म कैसे|kaise file|कैसे फ़ाइल|कैसे फाइल|padh nahi|पढ़ नहीं|likh nahi|लिख नहीं|anpadh|अनपढ़|padhna nahi|पढ़ना नहीं)/.test(t)) {
    const s = caseSheet(c.activeCase); fx(o, { type: 'sheet', kind: 'case' });
    say(o, `${s.forWorker} ${s.safety[1].hi}`); return true;
  }
  // Recording a filing or a UTR changes the case and its deadlines, so Shesh reads it back first.
  if (shortCmd && /utr|यूटीआर|यू टी आर/.test(t)) {
    const m = text.match(/[A-Za-z]{0,6}\d[A-Za-z0-9]{7,}/); if (!m) { say(o, 'UTR नंबर साफ नहीं सुना। एक-एक अक्षर बोलिए या लिखकर भेजिए।'); return true; }
    c.pendingCaseAction = { type: 'utr', utr: m[0] }; say(o, `UTR ${m[0].split('').join(' ')} दर्ज करूँ? हाँ या नहीं।`); return true;
  }
  if (shortCmd && /(file|फ़ाइल|फाइल|submit|भेज|bhej|darj|दर्ज|ఫైల్|ఫిర్యాదు|పంప|నమోదు)/.test(t) && /(kar diya|कर दिया|diya|दिया|ho gaya|हो गया|done|kiya|किया|\bfiled\b|submitted|\bsent\b|చేశాను|పంపాను)/.test(t)) {
    const m = text.match(/[A-Za-z0-9][A-Za-z0-9\/-]{5,}/g); const reg = m ? m.find(x => /\d/.test(x)) : null;
    c.pendingCaseAction = { type: 'filed', reg }; say(o, `आपने शिकायत भेज दी${reg ? `, नंबर ${reg}` : ''}, यह दर्ज करूँ? हाँ या नहीं।`); return true;
  }
  if (/rti|आरटीआई|आर टी आई/.test(t)) { fx(o, { type: 'rti' }); say(o, 'RTI का मसौदा तैयार है। इसमें भुगतान की तारीख, IFSC, UTR और पैसा लौटा या नहीं, यह सब माँगा गया है।'); return true; }
  if (/(aage kya|आगे क्या|kya karun|क्या करूँ|mera case|मेरा केस|status|next step|kahan tak|कहाँ तक|what\s*(should|do|can)\s*i\s*do|what\s*next|what\s*now|తర్వాత\s*ఏమి|ఇప్పుడు\s*ఏం)/.test(t)) { const n = nextStep(c.activeCase); say(o, n ? `अगला कदम: ${n.hi}` : 'सारे कदम पूरे हो गए हैं। अगर पैसा आ गया हो, तो केस बंद कर सकते हैं।'); fx(o, { type: 'next', step: n }); return true; }
  if (/(ne|ने)\s+(bola|kaha|बोला|कहा|bataya|बताया)|unhone|उन्होंने|\b(said|told me)\b|చెప్పారు/.test(t)) {
    const who = /14470|helpline|हेल्पलाइन/.test(t) ? 'Helpline 14470' : /office|ऑफिस|daftar|दफ़्तर|camp|कैंप/.test(t) ? 'EPFO office' : /bank|बैंक/.test(t) ? 'Bank' : /hr|एचआर|company|कंपनी/.test(t) ? 'HR' : 'Official';
    saveCase(o, addDiary(c.activeCase, { who, said: text, date: c.today })); say(o, 'लिख लिया, आज की तारीख के साथ। यह RTI और आगे की शिकायत में सबूत की तरह जाएगा।'); return true;
  }
  if (/(hr|एचआर|company|कंपनी)/.test(t) && /(message|मैसेज|संदेश|likho|लिखो|bhejo|भेजो)/.test(t)) { fx(o, { type: 'hr' }); say(o, 'HR के लिए संदेश तैयार है, हिंदी और अंग्रेज़ी में।'); return true; }
  if (shortCmd && /^(share|शेयर)\b|\b(helper|madadgar|मददगार)\b.*(bhejo|भेजो|link|लिंक)|(link|लिंक)\s*(bhejo|भेजो|do|दो)|send\s*(the\s*|a\s*)?link|లింక్\s*పంప/i.test(t)) { fx(o, { type: 'share' }); say(o, 'मदद करने वाले के लिए लिंक भेज रही हूँ। इसमें आपका नाम और पूरा UTR नहीं है।'); return true; }
  return false;
}
