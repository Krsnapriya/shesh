/* Voice filing: Shesh fills the complaint form by voice and the caller confirms every field before anything is filed.
 *
 * For a worker who cannot type. Fields come from two places:
 *   - the DEMO MEMBER REGISTRY (fictional profiles in personas.js): name, employer, claim, bank account. Shesh reads
 *     each one back; the caller says yes, or no and says what is right (a correction is recorded as the caller's word,
 *     never as a verified fact).
 *   - the CALL itself: the problem as Shesh understood it, and any amount the caller said arrived.
 * Before reading any record, Shesh matches the caller to the profile with one question (birth year). It never asks
 * for a UAN, Aadhaar, OTP or password, and a match is NOT identity verification: only an officer event can verify
 * identity (resolution.js, predicate I). If the answer does not match twice, no record is read out at all.
 *
 * Pure: no I/O. Used by the phone line (channels/call.mjs), the simulated call (call.js) and the server's replay
 * (channels/cases.mjs), so the server decides what is filed from the caller's replies alone.
 * Telugu lines were written for this build and are NOT native-reviewed yet (docs/native-review). */
import { hearYesNo, issueOf, spellId, ISSUE_EN } from './resolution.js';
import { HI_0_99 } from './speech-text.js';

const MONTHS = {
  'hi-IN': ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  'te-IN': ['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'],
};
const dateIn = (iso, lang) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${Number(m[3])} ${(MONTHS[lang] || MONTHS['hi-IN'])[Number(m[2]) - 1]} ${m[1]}` : ''; };
const rs = n => `₹${Number(n).toLocaleString('en-IN')}`;
const dateEn = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${Number(m[3])} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1]} ${m[1]}` : ''; };

/** The demo grievance number for a case: derived from the case id, so there is one source of truth. Not an EPFO number. */
export const grievanceNo = caseId => `DEMO-GRV-${String(caseId || '').replace(/^SH-/, '')}`;

export const ACTION_EN = Object.freeze({
  settled_not_received: 'Trace the settlement payment: where it was sent, and whether it was credited',
  returned_payment: 'Find why the bank returned the payment, correct the bank details and pay again',
  partial_payment: 'Explain the deduction with proof, or pay the balance',
  claim_rejected: 'Give the rejection reason and the fix, or reconsider the claim',
});

const L = {
  'hi-IN': {
    identity: 'आगे बढ़ने से पहले मैं आपको डेमो रजिस्टर के रिकॉर्ड से मिलाऊँगी। अपने जन्म का साल बोलिए। UAN या कोई और नंबर मत बोलिए।',
    identityAgain: 'यह रिकॉर्ड से नहीं मिला। एक बार फिर, अपने जन्म का साल बोलिए।',
    identityOk: 'धन्यवाद, रिकॉर्ड मिल गया। अब मैं शिकायत का फ़ॉर्म भरूँगी और हर बात आपसे पक्की करूँगी।',
    identityFail: 'रिकॉर्ड से मिलान नहीं हुआ, इसलिए मैं रिकॉर्ड की कोई जानकारी नहीं पढ़ूँगी। पहचान की जाँच अधिकारी करेंगे।',
    member: (f) => `रिकॉर्ड में नाम ${f.name} है, और कंपनी ${f.employer}। सही है? हाँ या नहीं बोलिए।`,
    claim: (f) => `आपका PF क्लेम ${rs(f.amount)} का है, और ${dateIn(f.settledDate, 'hi-IN')} को ${f.statusHi} दिखता है। सही है?`,
    bank: (f) => `पैसा ${f.bankName} के उस खाते में जाना था जिसके आख़िरी चार अंक ${f.bankLast4.split('').join(' ')} हैं। सही है?`,
    problem: (f) => `मैंने आपकी परेशानी यह समझी: ${f.issueHi}। सही है?`,
    received: (f) => `आपने बताया कि PF के ${rs(f.amountReceived)} आए हैं। सही है?`,
    again: 'हाँ या नहीं बोलिए, या फ़ोन पर हाँ के लिए 1, नहीं के लिए 2 दबाइए।',
    correctAsk: 'तो सही क्या है? अपने शब्दों में बोलिए।',
    correctCheck: (t) => `आपने कहा: ${t}। क्या मैं इसे आपकी तरफ़ से सुधार के रूप में लिख दूँ? हाँ या नहीं।`,
    corrected: 'ठीक है, सुधार लिख दिया। अधिकारी इसे जाँचेंगे।',
    disputed: 'ठीक है, मैंने इस जानकारी पर निशान लगा दिया है। अधिकारी आपसे पूछकर ठीक करेंगे।',
    problemWrong: 'ठीक है, मैंने कुछ दर्ज नहीं किया। हेल्प डेस्क आपकी बात फिर से समझेगा।',
    consent: (f) => `शिकायत में यह माँगा जाएगा: ${f.actionHi}। क्या मैं यह शिकायत डेमो शिकायत पोर्टल पर दर्ज करूँ? हाँ या नहीं बोलिए।`,
    declined: 'ठीक है, कुछ दर्ज नहीं किया। आपकी भरी हुई जानकारी हेल्प डेस्क की स्क्रीन पर है।',
    unclear: 'मैं ठीक से समझ नहीं पाई, इसलिए कुछ दर्ज नहीं किया। हेल्प डेस्क आपसे बात करेगा।',
    filed: (id) => `आपकी शिकायत डेमो पोर्टल पर दर्ज हो गई। शिकायत नंबर के आख़िरी अक्षर हैं: ${spellId(id)}। अधिकारी का जवाब आने पर मैं आपको फ़ोन करूँगी। धन्यवाद।`,
  },
  'te-IN': {
    identity: 'ముందుకు వెళ్ళే ముందు, మిమ్మల్ని డెమో రిజిస్టర్ రికార్డుతో సరిపోలుస్తాను. మీరు పుట్టిన సంవత్సరం చెప్పండి. UAN లేదా ఇంకే నంబర్ చెప్పవద్దు.',
    identityAgain: 'ఇది రికార్డుతో సరిపోలలేదు. మరోసారి, మీరు పుట్టిన సంవత్సరం చెప్పండి.',
    identityOk: 'ధన్యవాదాలు, రికార్డు దొరికింది. ఇప్పుడు ఫిర్యాదు ఫారం నింపుతాను, ప్రతి విషయం మీతో నిర్ధారిస్తాను.',
    identityFail: 'రికార్డుతో సరిపోలలేదు, అందుకే రికార్డులోని వివరాలు ఏవీ చదవను. గుర్తింపును అధికారి తనిఖీ చేస్తారు.',
    member: (f) => `రికార్డులో పేరు ${f.name}, కంపెనీ ${f.employer}. ఇది సరైనదేనా? అవును లేదా కాదు అని చెప్పండి.`,
    claim: (f) => `మీ పీఎఫ్ క్లెయిమ్ ${rs(f.amount)}, ${dateIn(f.settledDate, 'te-IN')} న ${f.statusTe} అని చూపిస్తోంది. ఇది సరైనదేనా?`,
    bank: (f) => `డబ్బులు ${f.bankName} లో చివరి నాలుగు అంకెలు ${f.bankLast4.split('').join(' ')} ఉన్న ఖాతాలోకి రావాలి. ఇది సరైనదేనా?`,
    problem: (f) => `మీ సమస్య ఇది అని అర్థం చేసుకున్నాను: ${f.issueTe}. ఇది సరైనదేనా?`,
    received: (f) => `పీఎఫ్ డబ్బులు ${rs(f.amountReceived)} వచ్చాయని చెప్పారు. ఇది సరైనదేనా?`,
    again: 'అవును లేదా కాదు అని చెప్పండి, లేదా అవును అయితే 1, కాదు అయితే 2 నొక్కండి.',
    correctAsk: 'అయితే సరైనది ఏమిటి? మీ మాటల్లో చెప్పండి.',
    correctCheck: (t) => `మీరు చెప్పింది: ${t}. దీన్ని మీ తరఫు సవరణగా రాయమంటారా? అవును లేదా కాదు.`,
    corrected: 'సరే, సవరణ రాశాను. అధికారి దీన్ని తనిఖీ చేస్తారు.',
    disputed: 'సరే, ఈ వివరాన్ని గుర్తు పెట్టాను. అధికారి మిమ్మల్ని అడిగి సరిచేస్తారు.',
    problemWrong: 'సరే, నేను ఏమీ నమోదు చేయలేదు. హెల్ప్ డెస్క్ మీ సమస్యను మళ్ళీ అడిగి తెలుసుకుంటుంది.',
    consent: (f) => `ఫిర్యాదులో ఇది అడుగుతాం: ${f.actionTe}. ఈ ఫిర్యాదును డెమో ఫిర్యాదు పోర్టల్‌లో నమోదు చేయనా? అవును లేదా కాదు అని చెప్పండి.`,
    declined: 'సరే, ఏమీ నమోదు చేయలేదు. మీరు చెప్పిన వివరాలు హెల్ప్ డెస్క్ స్క్రీన్‌పై ఉన్నాయి.',
    unclear: 'నాకు సరిగ్గా అర్థం కాలేదు, అందుకే ఏమీ నమోదు చేయలేదు. హెల్ప్ డెస్క్ మీతో మాట్లాడుతుంది.',
    filed: (id) => `మీ ఫిర్యాదు డెమో పోర్టల్‌లో నమోదైంది. ఫిర్యాదు నంబర్ చివరి అక్షరాలు: ${spellId(id)}. అధికారి సమాధానం వచ్చాక మీకు ఫోన్ చేస్తాను. ధన్యవాదాలు.`,
  },
};
export const filingLang = lang => (L[lang] ? lang : 'hi-IN');
const T = lang => L[filingLang(lang)];

const ISSUE = {
  settled_not_received: { hi: 'PF क्लेम सेटल दिखता है, पर पैसे खाते में नहीं आए', te: 'పీఎఫ్ క్లెయిమ్ సెటిల్ అయినట్లు చూపిస్తోంది, కానీ డబ్బులు ఖాతాలోకి రాలేదు' },
  returned_payment: { hi: 'PF का भुगतान बैंक से वापस लौट गया, और पैसे नहीं मिले', te: 'పీఎఫ్ చెల్లింపు బ్యాంక్ నుండి తిరిగి వెళ్ళిపోయింది, డబ్బులు అందలేదు' },
  partial_payment: { hi: 'PF का पूरा पैसा नहीं, सिर्फ़ कुछ हिस्सा मिला', te: 'పీఎఫ్ డబ్బులు పూర్తిగా కాదు, కొంత మాత్రమే అందాయి' },
  claim_rejected: { hi: 'PF क्लेम रिजेक्ट हो गया', te: 'పీఎఫ్ క్లెయిమ్ రిజెక్ట్ అయింది' },
};
const ACTION = {
  settled_not_received: { hi: 'अधिकारी पता करें कि PF का भुगतान कहाँ भेजा गया और खाते में जमा हुआ या नहीं', te: 'పీఎఫ్ చెల్లింపు ఎక్కడికి పంపారో, ఖాతాలో జమ అయిందో లేదో అధికారి కనుక్కోవాలి' },
  returned_payment: { hi: 'भुगतान लौटने का कारण बताया जाए, बैंक की जानकारी ठीक करके दोबारा भुगतान हो', te: 'చెల్లింపు ఎందుకు తిరిగి వెళ్ళిందో చెప్పి, బ్యాంక్ వివరాలు సరిచేసి మళ్ళీ చెల్లించాలి' },
  partial_payment: { hi: 'कटौती का कारण सबूत के साथ बताया जाए, या बाक़ी पैसा दिया जाए', te: 'తగ్గింపుకు కారణం రుజువుతో చెప్పాలి, లేదా మిగతా డబ్బు చెల్లించాలి' },
  claim_rejected: { hi: 'रिजेक्शन का कारण और उसका हल बताया जाए, या क्लेम फिर से देखा जाए', te: 'తిరస్కరణ కారణం, దాని పరిష్కారం చెప్పాలి, లేదా క్లెయిమ్‌ను మళ్ళీ పరిశీలించాలి' },
};
const STATUS_WORDS = { hi: { settled: 'सेटल', 'settled but returned': 'सेटल होकर वापस', rejected: 'रिजेक्ट' }, te: { settled: 'సెటిల్', 'settled but returned': 'సెటిల్ అయి తిరిగి వెళ్ళింది', rejected: 'రిజెక్ట్' } };

// ---- birth year, heard as digits ("1984"), digit words ("एक नौ आठ चार") or Hindi number words ("उन्नीस सौ चौरासी") ----
const DIGIT_WORDS = {
  शून्य: 0, जीरो: 0, ज़ीरो: 0, एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9,
  సున్నా: 0, ఒకటి: 1, ఒక: 1, రెండు: 2, మూడు: 3, నాలుగు: 4, ఐదు: 5, ఆరు: 6, ఏడు: 7, ఎనిమిది: 8, తొమ్మిది: 9,
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
};
const HI_TENS = { उन्नीस: 19, बीस: 20 };
export function hearYear(text) {
  const t = String(text || '').normalize('NFKC').replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d)).replace(/[౦-౯]/g, d => '౦౧౨౩౪౫౬౭౮౯'.indexOf(d));
  const m = t.match(/\b(19\d{2}|20[0-2]\d)\b/); if (m) return Number(m[1]);
  const words = t.toLowerCase().replace(/[,.।?!]/g, ' ').split(/\s+/).filter(Boolean);
  const digits = words.filter(w => DIGIT_WORDS[w] !== undefined || /^\d$/.test(w)).map(w => (/^\d$/.test(w) ? Number(w) : DIGIT_WORDS[w]));
  if (digits.length === 4) { const y = Number(digits.join('')); if (y >= 1900 && y <= 2029) return y; }
  // "उन्नीस सौ चौरासी": century word + सौ + a 0–99 number word
  const i = words.findIndex(w => HI_TENS[w]); if (i >= 0 && /^(सौ|sau)$/.test(words[i + 1] || '')) {
    const rest = HI_0_99_INDEX[words[i + 2]]; if (rest !== undefined) return HI_TENS[words[i]] * 100 + rest;
  }
  return null;
}
const HI_0_99_INDEX = Object.fromEntries(HI_0_99.map((w, i) => [w, i]));

/**
 * Start filing. member: the fictional registry profile (or null: no profile, so only call-sourced fields).
 * Returns { f, say }. f is plain data (stored between phone turns).
 */
export function startFiling({ member = null, record = {}, summary = {}, lang = 'hi-IN' }) {
  const lg = filingLang(lang), issue = issueOf(record, summary), short = lg === 'te-IN' ? 'te' : 'hi';
  const facts = {
    nameEn: member?.name || null, employerEn: member?.employer || null, bankNameEn: member?.bankName || null,
    name: member ? (member.names?.[short] || member.name) : null, employer: member ? (member.employers?.[short] || member.employer) : null,
    amount: record.amount ?? null, settledDate: record.settledDate ?? null, status: record.status || null,
    statusHi: STATUS_WORDS.hi[String(record.status || '').toLowerCase()] || record.status || '', statusTe: STATUS_WORDS.te[String(record.status || '').toLowerCase()] || record.status || '',
    bankName: member ? (member.bankNames?.[short] || member.bankName) : null, bankLast4: member?.bankLast4 || null,
    issueHi: ISSUE[issue].hi, issueTe: ISSUE[issue].te, actionHi: ACTION[issue].hi, actionTe: ACTION[issue].te,
    amountReceived: Number(summary?.amountReceived) > 0 && summary?.origin === 'pf' ? Number(summary.amountReceived) : null,
  };
  const registry = member ? ['member', 'claim', 'bank'] : [];
  const fromCall = ['problem', ...(facts.amountReceived ? ['received'] : [])];
  const fields = [...registry, ...fromCall].map(key => ({ key, source: registry.includes(key) ? 'registry' : 'call', status: 'pending', correction: null }));
  const f = { phase: member ? 'identity' : 'field', lang: lg, issue, memberId: member?.id || null, birthYear: member?.birthYear || null, facts, fields,
    idx: 0, identity: member ? { matched: null, tries: 0 } : null, unclear: 0, consent: null, outcome: null };
  if (!member) { f.fields = f.fields.filter(x => x.source === 'call'); return { f, say: ask(f) }; }
  return { f, say: T(lg).identity };
}

const cur = f => f.fields[f.idx];
function ask(f) { const x = cur(f); return x ? T(f.lang)[x.key](f.facts) : T(f.lang).consent(f.facts); }
const next = (f, pre = '') => {
  const g = { ...f, idx: f.idx + 1, unclear: 0, phase: f.idx + 1 < f.fields.length ? 'field' : 'consent' };
  return { f: g, say: [pre, ask(g)].filter(Boolean).join(' ') };
};
const setField = (f, patch) => ({ ...f, fields: f.fields.map((x, i) => (i === f.idx ? { ...x, ...patch } : x)) });
const stop = (f, outcome, say) => ({ f: { ...f, phase: 'done', outcome }, done: true, filed: false, say });

/** One reply from the caller. Returns { f, say, done?, filed? }. */
export function filingStep(f, reply) {
  const t = T(f.lang); const said = String(reply || '').trim();
  if (f.phase === 'identity') {
    const y = hearYear(said), tries = f.identity.tries + 1;
    if (y && y === f.birthYear) {
      const g = { ...f, phase: 'field', idx: 0, identity: { matched: true, tries } };
      return { f: g, say: `${t.identityOk} ${ask(g)}` };
    }
    if (tries < 2) return { f: { ...f, identity: { matched: null, tries } }, say: t.identityAgain };
    // No match: nothing from the record is read out. Only what the caller says on this call is filed.
    const g = { ...f, phase: 'field', idx: 0, identity: { matched: false, tries }, fields: f.fields.filter(x => x.source === 'call') };
    return { f: g, say: `${t.identityFail} ${ask(g)}` };
  }
  if (f.phase === 'field' || f.phase === 'consent') {
    const y = hearYesNo(said);
    if (y === 'unclear') {
      if (f.unclear >= 1) return stop(f, 'unclear', t.unclear);
      return { f: { ...f, unclear: f.unclear + 1 }, say: `${t.again} ${ask(f)}` };
    }
    if (f.phase === 'consent') {
      if (y === 'no') return stop({ ...f, consent: false }, 'declined', t.declined);
      return { f: { ...f, phase: 'done', consent: true, outcome: 'filed' }, done: true, filed: true, say: '' };
    }
    const x = cur(f);
    if (y === 'yes') return next(setField(f, { status: 'confirmed' }));
    // "No" to the problem itself: Shesh misunderstood, so nothing is filed (same rule as the earlier read-back).
    if (x.key === 'problem') return stop(setField(f, { status: 'rejected' }), 'meaning_rejected', t.problemWrong);
    return { f: { ...setField(f, { status: 'disputed' }), phase: 'correct', unclear: 0 }, say: t.correctAsk };
  }
  if (f.phase === 'correct') {
    if (!said) {
      if (f.unclear >= 1) return next({ ...f, phase: 'field' }, t.disputed);
      return { f: { ...f, unclear: f.unclear + 1 }, say: t.correctAsk };
    }
    const text = said.slice(0, 160);
    return { f: { ...setField(f, { correction: text }), phase: 'correct_check', unclear: 0 }, say: t.correctCheck(text) };
  }
  if (f.phase === 'correct_check') {
    const y = hearYesNo(said);
    if (y === 'yes') return next(setField({ ...f, phase: 'field' }, { status: 'corrected' }), t.corrected);
    if (y === 'no' || f.unclear >= 1) return next(setField({ ...f, phase: 'field' }, { status: 'disputed', correction: null }), t.disputed);
    return { f: { ...f, unclear: f.unclear + 1 }, say: t.correctCheck(cur(f).correction) };
  }
  return { f, done: true, filed: false, say: '' };
}
export const filedLine = (caseId, lang = 'hi-IN') => T(lang).filed(caseId);
/** The question waiting for an answer: yes/no (keypad 1/2 works) or free speech (identity, correction). */
export const filingWantsYesNo = f => ['field', 'consent', 'correct_check'].includes(f?.phase);

/** The form as the help desk and the officer see it (English labels; values from the registry or the call). */
export function formView(f) {
  const v = f.facts;
  const value = { member: v.nameEn ? `${v.nameEn} · ${v.employerEn}` : '', claim: v.amount ? [rs(v.amount), v.status, dateEn(v.settledDate)].filter(Boolean).join(' · ') : '',
    bank: v.bankNameEn ? `${v.bankNameEn} ····${v.bankLast4}` : '', problem: ISSUE_EN[f.issue] || '', received: v.amountReceived ? `${rs(v.amountReceived)} (PF)` : '' };
  const label = { member: 'Member', claim: 'Claim', bank: 'Bank account', problem: 'Problem', received: 'Amount received' };
  return {
    identity: f.identity ? (f.identity.matched === true ? 'matched' : f.identity.matched === false ? 'not_matched' : 'asking') : 'no_profile',
    fields: f.fields.map(x => ({ key: x.key, label: label[x.key], source: x.source, status: x.status, correction: x.correction, value: value[x.key] })),
    issue: f.issue, action: ACTION_EN[f.issue], consent: f.consent, phase: f.phase, outcome: f.outcome,
  };
}

/** What may be stored in the case ledger: statuses only (the registry has the values; free text never enters the ledger). */
export function formRecord(f) {
  return { memberId: f.memberId, identityMatch: f.identity ? f.identity.matched === true : null,
    fields: Object.fromEntries(f.fields.map(x => [x.key, x.status])) };
}
