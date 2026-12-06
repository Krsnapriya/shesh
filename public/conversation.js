/* Shesh conversation controller: one decision path for every channel (web, WhatsApp, phone).
 * Pure apart from the injected `understand` call. It never speaks, renders or stores anything itself:
 * it returns the Hindi replies to say and the effects a channel should show. Channels own audio, UI and storage.
 */
import { newSession, startVoiceOnly, startFromDocument, stepSession, classifyUtterance, lockIntent, PHASES, PHASE_KINDS, COMMAND_KINDS } from './meaninglock.js';
import { reconcile, reconcileLedger } from './reconcile.js';
import { newCase, nextStep, markFiled, addUtr, withDiagnosis, withPassbook, addDiary, syncCase } from './casefile.js';
import { detectMergedBank, checkIfsc, matchNames, detectReturned } from './diagnose.js';
import { spokenDate } from './fixture.js';
import { classifyScope, SCOPE_TEXT, OUT_OF_SCOPE } from './scope.js';

export const LANG_NAMES = { 'hi-IN': 'हिंदी', 'en-IN': 'English', 'te-IN': 'తెలుగు', 'ta-IN': 'தமிழ்', 'bn-IN': 'বাংলা', 'mr-IN': 'मराठी', 'kn-IN': 'ಕನ್ನಡ', 'gu-IN': 'ગુજરાતી', 'ml-IN': 'മലയാളം', 'pa-IN': 'ਪੰਜਾਬੀ', 'od-IN': 'ଓଡ଼ିଆ' };
const SKIP = /^(skip|chhodo|छोड़ो|छोड़ें|baad mein|बाद में)$|pata nahi|पता नहीं|nahi pata|नहीं पता|don.?t know|rehne do|रहने दो|chhod do|छोड़ दो|skip karo/i;
const cleanName = t => String(t).replace(/^(mera|meri|मेरा|मेरी|my)\s+(naam|नाम|name)\s*(hai|है|is)?\s*/i, '').replace(/\s*(hai|है|likha hai|लिखा है|likha|लिखा)\s*[।.]?$/i, '').replace(/[।.]$/, '').trim();
const emptyDiag = returned => ({ step: null, bank: null, bankText: '', nameA: '', nameB: '', returned: returned || null });

export function newConversation({ today = new Date().toISOString().slice(0, 10), lang = 'auto' } = {}) {
  // Real channels resolve "kal" / "parson" against today, not the web demo's fixed fictional date.
  return { session: { ...newSession(), sessionDate: today }, diag: emptyDiag(), activeCase: null, pendingEvidence: null, pendingConflict: null, pendingCaseAction: null, pendingScope: null, scopeAsked: false, saidBankIssue: false, passbookResult: null,
    replyLang: lang === 'auto' ? 'hi-IN' : lang, langMode: lang, helper: false, today };
}

// OTPs, passwords and long account numbers never travel further than this function.
export function sanitize(raw) {
  let s = String(raw || ''); let hit = false;
  s = s.replace(/(?<![A-Za-z])(?:otp|one\s*time\s*password|pin|ओटीपी|पिन)\s*(?:is|hai|है|:)?\s*(?:[0-9०-९][ -]?){3,7}[0-9०-९]/gi, () => { hit = true; return '[REDACTED]'; });
  s = s.replace(/(?<![A-Za-z])(?:password|पासवर्ड)\s*(?:is|hai|है|:)?\s*[A-Za-z0-9@#$!]{4,}/gi, () => { hit = true; return '[REDACTED]'; });
  if (!/utr|यूटीआर|यू टी आर|registration|रजिस्ट्रेशन|number|नंबर|epfigms/i.test(s)) s = s.replace(/(?:[0-9०-९][ -]?){9,18}[0-9०-९]/g, () => { hit = true; return '[REDACTED]'; });
  return { text: s, hit };
}

function currentDiagnosis(c) {
  const d = {}; const g = c.diag;
  if (g.returned) d.returned = g.returned;
  if (g.bank) d.bankName = { into: g.bank.into, name: g.bank.names[0], year: g.bank.year };
  if (c.saidBankIssue && !g.bank) d.bankIssue = true;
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
  // Switch reply language only on a real sentence, never on a bank or person's name.
  if (c.langMode === 'auto' && lang && !c.diag.step && text.trim().split(/\s+/).length >= 4) {
    const before = c.replyLang;
    if (lang === 'hi-IN') c.replyLang = 'hi-IN'; else if (LANG_NAMES[lang] && lang !== 'en-IN' && prob >= 0.6) c.replyLang = lang; else if (lang === 'en-IN' && prob >= 0.9 && !/[ऀ-ॿ]/.test(text)) c.replyLang = 'en-IN';
    if (c.replyLang !== before) fx(o, { type: 'lang', lang: c.replyLang });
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
        fx(o, { type: 'reminders' }); return say(o, `दर्ज कर लिया${pa.reg ? `, नंबर ${pa.reg}` : ''}। अगर ${n?.due ? spokenDate(n.due) : '15 दिन'} तक काम का जवाब न आए, तो रिमाइंडर भेजिए और 14470 पर फ़ोन कीजिए।`); }
      if (pa.type === 'utr') { saveCase(o, addUtr(c.activeCase, pa.utr, c.today)); return say(o, 'UTR दर्ज कर लिया। अब बैंक से पूछिए कि यह पैसा किस खाते में गया। यह कदम केस में जोड़ दिया है।'); }
    }
    if (k === 'no') return say(o, 'ठीक है, कुछ दर्ज नहीं किया।');
  }
  if (c.pendingScope) {
    // Out-of-scope routes are only given after the worker says yes; "no" goes back to the normal flow with their story.
    const ps = c.pendingScope; c.pendingScope = null; const k = classifyUtterance(text, PHASES.CONSENT).kind;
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
  if (c.diag.step) return handleDiag(o, text);
  if (c.activeCase && caseCommand(o, text)) return o;
  if (c.session.phase === PHASES.WELCOME) c.session = startVoiceOnly(c.session).state;
  // The worker's first story: is this the problem Shesh is built for? Ask, never dismiss.
  if (c.session.phase === PHASES.PROBLEM && !c.scopeAsked && text.trim().split(/\s+/).length >= 5) {
    const sc = classifyScope(text); c.scopeAsked = true;
    if (sc.bankIssue) c.saidBankIssue = true;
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
  if (understand) { try { llm = await understand({ utterance: text, phase: c.session.phase, question: c.session.lastReply || '', sessionDate: c.session.sessionDate, claimAmount: c.session.document?.amount || null, language: lang }); } catch { llm = null; } }
  // Defence in depth: whatever model sits behind `understand`, a kind that isn't allowed in this phase abstains.
  if (llm && ![...(PHASE_KINDS[c.session.phase] || PHASE_KINDS.problem), ...COMMAND_KINDS].includes(llm.kind)) llm = { ...llm, kind: 'unrecognized' };
  const { intent, reader } = lockIntent(c.session, text, llm);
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
    g.step = 'name_bank'; if (c.activeCase) saveCase(o, withDiagnosis(c.activeCase, currentDiagnosis(c)));
    const lead = merged ? `ध्यान दीजिए: ${merged.names[0].replace(/\b\w/g, x => x.toUpperCase())} अब ${merged.into} का हिस्सा है। अगर UAN में पुराना IFSC है, तो पैसा वापस लौट सकता है। इसे सबसे पहले ठीक करना होगा।` : skip ? 'ठीक है।' : 'ठीक है, यह बैंक किसी विलय से नहीं बदला है।';
    return say(o, `${lead} अब बताइए, बैंक पासबुक पर आपका नाम ठीक कैसे लिखा है?`);
  }
  if (g.step === 'name_bank') {
    g.nameA = skip ? '' : cleanName(text); g.step = 'name_epfo';
    if (skip) { g.step = null; return finishDiag(o, ''); }
    return say(o, 'और EPFO या UAN में आपका नाम कैसे लिखा है? पता न हो तो “पता नहीं” कहिए।');
  }
  if (g.step === 'name_epfo') {
    g.step = null;
    if (skip || !g.nameA) return finishDiag(o, '');
    g.nameB = cleanName(text); const r = matchNames(g.nameA, g.nameB);
    fx(o, { type: 'diag', bankText: g.bankText, merged: g.bank, name: r, a: g.nameA, b: g.nameB });
    const line = r.verdict === 'same' ? 'दोनों नाम एक ही हैं, बस लिखावट या लिपि अलग है। यह रुकावट की वजह नहीं लगती।'
      : r.verdict === 'variant' ? 'नाम लगभग एक जैसे हैं, पर पूरी तरह नहीं, जैसे छोटा अक्षर या अधूरा नाम। EPFO इसे mismatch मान सकता है, इसलिए HR से ठीक करवाना अच्छा रहेगा।'
      : 'बैंक और EPFO में नाम अलग हैं। यह पैसा अटकने की असली वजह हो सकती है। इसे केस में पहले कदम में रखा है।';
    return finishDiag(o, line);
  }
  return o;
}
function finishDiag(o, line) {
  const c = o.conv; c.diag = { ...c.diag, step: null };
  saveCase(o, c.activeCase ? withDiagnosis(c.activeCase, currentDiagnosis(c)) : newCase(c.session, { diagnosis: currentDiagnosis(c), now: c.today }));
  const first = nextStep(c.activeCase); const who = first.id === 'file' ? ' इसे आपके EPFO क्षेत्रीय कार्यालय की शिकायत शाखा पढ़ेगी।' : '';
  return say(o, `${line ? line + ' ' : ''}आपका केस ${c.activeCase.id.replaceAll('-', ' ')} तैयार है। पहला कदम: ${first.hi}${who} आगे का पूरा रास्ता भेज दिया है: कहाँ जाएगा, कौन देखेगा, और कब आगे बढ़ना है।`);
}

function caseCommand(o, text) {
  const c = o.conv; const t = text.toLowerCase();
  // Case-changing commands are short. A long story that mentions "file" or "madad" is a story, not a command (same rule as MeaningLock).
  // (A long "14470 ne bola ki …" is still saved to the diary: that only records what the worker said.)
  const shortCmd = text.trim().split(/\s+/).length <= 12;
  // Recording a filing or a UTR changes the case and its deadlines, so Shesh reads it back first.
  if (shortCmd && /utr|यूटीआर|यू टी आर/.test(t)) {
    const m = text.match(/[A-Za-z]{0,6}\d[A-Za-z0-9]{7,}/); if (!m) { say(o, 'UTR नंबर साफ नहीं सुना। एक-एक अक्षर बोलिए या लिखकर भेजिए।'); return true; }
    c.pendingCaseAction = { type: 'utr', utr: m[0] }; say(o, `UTR ${m[0].split('').join(' ')} दर्ज करूँ? हाँ या नहीं।`); return true;
  }
  if (shortCmd && /(file|फ़ाइल|फाइल|submit|भेज|bhej|darj|दर्ज)/.test(t) && /(kar diya|कर दिया|diya|दिया|ho gaya|हो गया|done|kiya|किया)/.test(t)) {
    const m = text.match(/[A-Za-z0-9][A-Za-z0-9\/-]{5,}/g); const reg = m ? m.find(x => /\d/.test(x)) : null;
    c.pendingCaseAction = { type: 'filed', reg }; say(o, `आपने शिकायत भेज दी${reg ? `, नंबर ${reg}` : ''}, यह दर्ज करूँ? हाँ या नहीं।`); return true;
  }
  if (/rti|आरटीआई|आर टी आई/.test(t)) { fx(o, { type: 'rti' }); say(o, 'RTI का मसौदा तैयार है। इसमें भुगतान की तारीख, IFSC, UTR और पैसा लौटा या नहीं, यह सब माँगा गया है।'); return true; }
  if (/(aage kya|आगे क्या|kya karun|क्या करूँ|mera case|मेरा केस|status|next step|kahan tak|कहाँ तक)/.test(t)) { const n = nextStep(c.activeCase); say(o, n ? `अगला कदम: ${n.hi}` : 'सारे कदम पूरे हो गए हैं। अगर पैसा आ गया हो, तो केस बंद कर सकते हैं।'); fx(o, { type: 'next', step: n }); return true; }
  if (/(ne|ने)\s+(bola|kaha|बोला|कहा|bataya|बताया)|unhone|उन्होंने/.test(t)) {
    const who = /14470|helpline|हेल्पलाइन/.test(t) ? 'Helpline 14470' : /office|ऑफिस|daftar|दफ़्तर|camp|कैंप/.test(t) ? 'EPFO office' : /bank|बैंक/.test(t) ? 'Bank' : /hr|एचआर|company|कंपनी/.test(t) ? 'HR' : 'Official';
    saveCase(o, addDiary(c.activeCase, { who, said: text, date: c.today })); say(o, 'लिख लिया, आज की तारीख के साथ। यह RTI और आगे की शिकायत में सबूत की तरह जाएगा।'); return true;
  }
  if (/(hr|एचआर|company|कंपनी)/.test(t) && /(message|मैसेज|संदेश|likho|लिखो|bhejo|भेजो)/.test(t)) { fx(o, { type: 'hr' }); say(o, 'HR के लिए संदेश तैयार है, हिंदी और अंग्रेज़ी में।'); return true; }
  if (shortCmd && /^(share|शेयर)\b|\b(helper|madadgar|मददगार)\b.*(bhejo|भेजो|link|लिंक)|(link|लिंक)\s*(bhejo|भेजो|do|दो)/i.test(t)) { fx(o, { type: 'share' }); say(o, 'मदद करने वाले के लिए लिंक भेज रही हूँ। इसमें आपका नाम और पूरा UTR नहीं है।'); return true; }
  return false;
}
