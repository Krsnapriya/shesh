/* ResolutionLock: a grievance is "resolved" only when every part of the outcome is known to be true.
 *
 * A case is never stored as a status field. It is folded from an append-only list of events (channels/ledger.mjs),
 * so the status can always be explained from what happened, and nobody can set "resolved" by hand.
 *
 * Six predicates, each three-valued (true / false / null = unknown), combined with Kleene AND:
 *   I  identity verified           only an OFFICER event can make it true. Shesh never verifies identity.
 *   M  citizen's meaning confirmed the citizen confirmed Shesh's read-back of the problem (MeaningLock)
 *   A  consent recorded            the citizen said yes to the case being sent for review
 *   G  authority resolution        an officer returned a resolution that ADDRESSES the original issue (see FITS)
 *   V  independent evidence        evidence of the outcome from a source other than the citizen's word
 *   U  citizen confirms outcome    only a CALLBACK event can make it true, after a read-back
 * R = I ∧ M ∧ A ∧ G ∧ V ∧ U. Any false → false; otherwise any unknown → unknown; only all-true → true.
 *
 * Pure: no I/O, runs in the browser and in Node. */

export const ACTORS = Object.freeze(['citizen', 'shesh', 'officer', 'callback']);

// Which actor may record which event. The officer console cannot write what only the citizen can say, and vice versa.
export const EVENT_RULES = Object.freeze({
  intake:              { actors: ['shesh'] },            // problem as understood, from the call
  form_confirmed:      { actors: ['shesh'] },            // voice-filled complaint form: each field's status (public/filing.js); never values
  meaning_confirmed:   { actors: ['shesh'] },            // citizen said yes to the read-back of the problem
  consent:             { actors: ['shesh'] },            // citizen agreed the case can go for review
  submitted:           { actors: ['shesh'] },
  evidence:            { actors: ['shesh', 'officer'] }, // a fact with a source: document / officer / citizen
  identity_verified:   { actors: ['officer'] },
  accepted:            { actors: ['officer'] },
  info_requested:      { actors: ['officer'] },
  action_recorded:     { actors: ['officer'] },
  resolution_returned: { actors: ['officer'] },
  callback_result:     { actors: ['callback'] },
  note:                { actors: ['shesh', 'officer'] },
});

// Does the authority's resolution address the problem the citizen raised? A closed grievance is not a fixed problem.
export const FITS = Object.freeze({
  settled_not_received: ['payment_reprocessed', 'payment_traced_credited'],
  returned_payment:     ['payment_reprocessed', 'bank_details_corrected_and_paid'],
  partial_payment:      ['balance_paid', 'deduction_explained_with_proof'],
  claim_rejected:       ['claim_reconsidered_and_paid', 'rejection_reason_given_with_fix'],
  unknown_credit:       ['payment_traced_credited', 'source_identified'],
});
export const RESOLUTION_KINDS = Object.freeze([...new Set(Object.values(FITS).flat()), 'closed_without_action', 'documents_requested']);

// Evidence of the outcome counts for V only if it does not rest on the citizen's word alone.
export const INDEPENDENT_SOURCES = Object.freeze(['document', 'officer']);

export const and3 = (...xs) => xs.some(x => x === false) ? false : xs.every(x => x === true) ? true : null;

/* Fold events into a case. Throws on an event that breaks the rules: the ledger refuses it before it is stored. */
export function foldCase(events) {
  const c = {
    id: null, issue: null, lang: null, summary: null, record: null, milestones: {}, evidence: [], actions: [],
    identity: { value: null, by: null }, meaning: null, consent: null, form: null,
    resolution: null, callback: null, disputes: 0, lastEvent: null,
  };
  for (const e of events) {
    check(c, e);
    c.lastEvent = e.type;
    const at = e.at, d = e.data || {};
    switch (e.type) {
      case 'intake': Object.assign(c, { id: d.caseId, issue: d.issue, lang: d.lang, summary: d.summary || null, record: d.record || null }); break;
      case 'form_confirmed': c.form = { memberId: d.memberId || null, identityMatch: d.identityMatch ?? null, fields: d.fields || {} }; break;
      case 'meaning_confirmed': c.meaning = d.confirmed === true; break;
      case 'consent': c.consent = d.given === true; break;
      case 'submitted': c.milestones.submitted ??= at; break;
      case 'accepted': c.milestones.acknowledged ??= at; break;
      case 'identity_verified': c.identity = { value: d.verified === true, by: 'officer', method: d.method || null }; break;
      case 'info_requested': c.actions.push({ at, kind: 'info_requested', text: d.text || '' }); break;
      case 'action_recorded': c.milestones.investigated ??= at; c.actions.push({ at, kind: d.kind, text: d.text || '' }); break;
      case 'evidence': c.evidence.push({ at, kind: d.kind, value: d.value, source: d.source, by: e.actor }); break;
      case 'resolution_returned':
        c.resolution = { at, kind: d.kind, text: d.text || '', ref: d.ref || null, fits: (FITS[c.issue] || []).includes(d.kind) };
        c.milestones.authorityResolved = at; delete c.milestones.citizenConfirmed; c.callback = null; break;
      case 'callback_result':
        c.callback = { at, outcome: d.outcome, confirmedByReadback: d.confirmedByReadback === true };
        if (d.outcome === 'received' && d.confirmedByReadback === true) c.milestones.citizenConfirmed = at;
        if (d.outcome === 'not_received' && d.confirmedByReadback === true) { c.disputes++; c.resolution = { ...c.resolution, disputed: true }; delete c.milestones.authorityResolved; }
        break;
    }
  }
  return c;
}

function check(c, e) {
  const rule = EVENT_RULES[e.type];
  if (!rule) throw new Error(`Unknown event type: ${e.type}`);
  if (!rule.actors.includes(e.actor)) throw new Error(`${e.actor} may not record ${e.type}`);
  if (e.type !== 'intake' && !c.id) throw new Error('The first event must be the intake');
  if (e.type === 'intake' && c.id) throw new Error('A case has one intake');
  const d = e.data || {};
  if (e.type === 'submitted' && !(c.meaning === true && c.consent === true)) throw new Error('Cannot submit before the citizen confirmed the problem and consented');
  if (['accepted', 'identity_verified', 'info_requested', 'action_recorded', 'resolution_returned'].includes(e.type) && !c.milestones.submitted) throw new Error('The case has not been submitted');
  if (['action_recorded', 'resolution_returned'].includes(e.type) && !c.milestones.acknowledged) throw new Error('Accept the case before acting on it');
  if (e.type === 'resolution_returned' && !RESOLUTION_KINDS.includes(d.kind)) throw new Error(`Unknown resolution kind: ${d.kind}`);
  if (e.type === 'callback_result') {
    if (!c.milestones.authorityResolved) throw new Error('No resolution to call back about');
    if (!['received', 'not_received', 'unclear'].includes(d.outcome)) throw new Error('Callback outcome must be received, not_received or unclear');
  }
  if (e.type === 'form_confirmed') {
    if (c.milestones.submitted) throw new Error('The form is filled before the case is filed');
    const ok = ['confirmed', 'corrected', 'disputed', 'pending', 'rejected'];
    if (!d.fields || typeof d.fields !== 'object' || Object.values(d.fields).some(v => !ok.includes(v))) throw new Error('Form fields carry a status only');
  }
  if (e.type === 'evidence' && !['document', 'officer', 'citizen'].includes(d.source)) throw new Error('Evidence needs a source: document, officer or citizen');
  if (e.type === 'evidence' && e.actor === 'shesh' && d.source === 'officer') throw new Error('Shesh cannot record officer evidence');
}

/* The six predicates and R for a folded case. */
export function predicates(c) {
  // Money can arrive before the authority answers, so any credit seen after submission counts.
  const outcomeEvidence = c.evidence.filter(x => x.kind === 'credit_seen' && c.milestones.submitted && x.at >= c.milestones.submitted);
  const independent = outcomeEvidence.filter(x => INDEPENDENT_SOURCES.includes(x.source));
  const I = c.identity.value;                                   // null until an officer records it
  const M = c.meaning;                                          // null if never asked
  const A = c.consent;
  const G = !c.resolution ? null : c.resolution.disputed ? false : c.resolution.fits;
  const V = independent.some(x => x.value === true) ? true : independent.some(x => x.value === false) ? false : null;
  const U = !c.callback ? null : !c.callback.confirmedByReadback ? null : c.callback.outcome === 'received' ? true : c.callback.outcome === 'not_received' ? false : null;
  return { I, M, A, G, V, U, R: and3(I, M, A, G, V, U) };
}

/* Six milestones are six different facts, not one status. The headline is derived, never stored. */
export function headline(c) {
  const p = predicates(c), m = c.milestones;
  if (p.R === true) return { id: 'verified_closed', text: 'Resolved and verified' };
  if (c.resolution?.disputed) return { id: 'disputed', text: 'Citizen says the problem is not fixed: back with the authority' };
  if (m.citizenConfirmed && p.V !== true) return { id: 'citizen_confirmed', text: 'Citizen confirms; not independently verified' };
  if (m.authorityResolved && c.resolution && !c.resolution.fits) return { id: 'resolution_mismatch', text: 'Authority closed it, but the resolution does not address the problem' };
  if (m.authorityResolved) return { id: 'authority_resolved', text: 'Authority reports a resolution; waiting for the citizen' };
  if (m.investigated) return { id: 'investigating', text: 'Authority is acting on it' };
  if (m.acknowledged) return { id: 'acknowledged', text: 'Accepted by the authority' };
  if (m.submitted) return { id: 'submitted', text: 'Sent for review' };
  return { id: 'intake', text: 'Being understood' };
}

/* Why the case is not closed, in plain words, one line per predicate that is not true. */
export function missing(c) {
  const p = predicates(c), out = [];
  const say = (k, v, whenFalse, whenUnknown) => { if (v === false) out.push({ k, text: whenFalse }); else if (v !== true) out.push({ k, text: whenUnknown }); };
  say('I', p.I, 'Identity could not be verified', 'Identity not verified by the authority (Shesh never verifies identity)');
  say('M', p.M, 'Citizen did not confirm the problem as understood', 'Problem not yet confirmed by the citizen');
  say('A', p.A, 'Citizen did not consent', 'Consent not recorded');
  say('G', p.G, c.resolution?.disputed ? 'Citizen says the resolution did not fix it' : 'Resolution does not address the original problem', 'No resolution from the authority yet');
  say('V', p.V, 'Independent evidence shows the outcome did not happen', 'No independent evidence of the outcome (document or officer trace)');
  say('U', p.U, 'Citizen says the problem is not fixed', 'Citizen has not confirmed the outcome');
  return out;
}

/* --- Callback: what the citizen says when Shesh calls back. Conservative: a denial wins; unclear never closes. --- */
const NOT_RECEIVED = /(नहीं|नही|\bnahi|\bnahin|अभी तक|abhi tak|రాలేదు|లేదు|ఇంకా|ಬಂದಿಲ್ಲ|ಇಲ್ಲ|\bnot\b|\bno\b|didn'?t|haven'?t)/i;  // any denial wins: safe direction
const RECEIVED = /(आ गए|आ गया|आ गई|आए|मिल गए|मिल गया|मिले|aa gaye|aa gaya|mil gaye|mil gaya|వచ్చాయి|వచ్చింది|వచ్చేశాయి|ಬಂದಿದೆ|ಬಂತು|received|came|got it|credited)/i;
const END = '(?=$|[\\s,.!?।])';  // \b does not work after Indic letters in JavaScript
const YES = new RegExp(`^(जी हाँ|हाँ जी|हाँ|हां|हा|जी|haan|ha|han|ji|सही है|सही|sahi|అవునండి|అవును|సరే|ಹೌದು|ಸರಿ|yes|correct)${END}`, 'i');
const NO = new RegExp(`^(नहीं|नही|ना|nahi|nahin|na|లేదు|కాదు|ಇಲ್ಲ|no|wrong|galat|गलत)${END}`, 'i');
const DONT_KNOW = /(पता नहीं|पता नही|pata nahi|pata nahin|मालूम नहीं|maloom nahi|తెలియదు|తెలీదు|ಗೊತ್ತಿಲ್ಲ|don'?t know|not sure)/i;
const ANY_NO = /(नहीं|नही|\bnahi|\bnahin|లేదు|కాదు|ಇಲ್ಲ|\bno\b|\bnot\b)/i;
export function hearOutcome(text) {
  const t = String(text || '').trim();
  if (!t || DONT_KNOW.test(t)) return 'unclear';
  if (NOT_RECEIVED.test(t)) return 'not_received';
  if (RECEIVED.test(t)) return 'received';
  return 'unclear';
}
export function hearYesNo(text) {
  const t = String(text || '').trim();
  if (YES.test(t) && ANY_NO.test(t)) return 'unclear';   // "हाँ नहीं": mixed, never a yes
  if (NO.test(t)) return 'no';
  if (YES.test(t)) return 'yes';
  return 'unclear';
}

// Callback lines. They name the case, never an amount: the number alone is not proof of who answers.
export const CALLBACK_LINES = Object.freeze({
  'hi-IN': {
    // The case characters are a sentence of their own: every other sentence is fixed and can be voiced in advance.
    open: id => `नमस्ते, मैं शेष हूँ, आपकी PF शिकायत के बारे में कॉल कर रही हूँ। शिकायत के आखिरी अक्षर: ${spellId(id)}। अधिकारी ने बताया है कि इस पर कार्रवाई हुई है। क्या आपके खाते में पैसे आ गए हैं?`,
    readback: { received: 'आपने कहा पैसे आ गए हैं। सही है? हाँ या नहीं बोलिए।', not_received: 'आपने कहा पैसे अभी तक नहीं आए। सही है? हाँ या नहीं बोलिए।' },
    again: 'माफ़ कीजिए, समझ नहीं पाई। क्या पैसे आ गए हैं? हाँ आ गए, या नहीं आए, बोलिए। या फ़ोन पर पैसे आ गए हों तो 1 दबाइए, नहीं आए हों तो 2।',
    closed: 'धन्यवाद। आपकी पुष्टि दर्ज कर ली गई है।',
    reopened: 'मैंने दर्ज किया कि पैसे नहीं आए। आपकी शिकायत फिर से अधिकारी के पास भेजी जा रही है। यह बंद नहीं होगी।',
    human: 'मैं ठीक से समझ नहीं पाई, इसलिए कुछ दर्ज नहीं किया। एक व्यक्ति आपसे संपर्क करेगा।',
    intro: 'नमस्ते, मैं शेष हूँ, आपकी PF शिकायत के बारे में कॉल कर रही हूँ। यह एक डेमो कॉल है। आपकी आवाज़ समझने के लिए Twilio और आवाज़ सेवा तक जाती है, और समझते ही रिकॉर्डिंग मिटा दी जाती है। आगे बढ़ना हो तो 1 दबाइए। नहीं तो फ़ोन रख दीजिए।',
  },
  'te-IN': {
    open: id => `నమస్కారం, నేను శేష్. మీ పీఎఫ్ ఫిర్యాదు గురించి కాల్ చేస్తున్నాను. ఫిర్యాదు చివరి అక్షరాలు: ${spellId(id)}. దీనిపై చర్య తీసుకున్నట్లు అధికారి చెప్పారు. మీ ఖాతాలోకి డబ్బులు వచ్చాయా?`,
    readback: { received: 'డబ్బులు వచ్చాయని మీరు చెప్పారు. ఇది సరైనదేనా? అవును లేదా కాదు అని చెప్పండి.', not_received: 'డబ్బులు ఇంకా రాలేదని మీరు చెప్పారు. ఇది సరైనదేనా? అవును లేదా కాదు అని చెప్పండి.' },
    again: 'క్షమించండి, అర్థం కాలేదు. డబ్బులు వచ్చాయా? వచ్చాయి, లేదా రాలేదు అని చెప్పండి. లేదా డబ్బులు వచ్చి ఉంటే 1, రాకపోతే 2 నొక్కండి.',
    closed: 'ధన్యవాదాలు. మీ నిర్ధారణ నమోదు చేశాను.',
    reopened: 'డబ్బులు రాలేదని నమోదు చేశాను. మీ ఫిర్యాదు మళ్ళీ అధికారికి వెళ్తోంది. దీన్ని మూసివేయరు.',
    human: 'నాకు సరిగ్గా అర్థం కాలేదు, అందుకే ఏమీ నమోదు చేయలేదు. ఒక వ్యక్తి మిమ్మల్ని సంప్రదిస్తారు.',
    intro: 'నమస్కారం, నేను శేష్, మీ పీఎఫ్ ఫిర్యాదు గురించి కాల్ చేస్తున్నాను. ఇది డెమో కాల్. మీ మాటలు అర్థం చేసుకోవడానికి మీ గొంతు Twilio కు, వాయిస్ సేవకు వెళ్తుంది. అర్థం అయిన వెంటనే రికార్డింగ్ తొలగిస్తాము. కొనసాగాలంటే 1 నొక్కండి. లేకపోతే ఫోన్ పెట్టేయండి.',
  },
});
// Case ids are read out letter by letter so a speech engine does not turn them into a number.
export function spellId(id) { return String(id || '').replace(/[^A-Z0-9]/gi, '').slice(-4).split('').join(' '); }

/* One callback, as a small state machine over the citizen's replies. Returns the event to append (or none) and
 * what Shesh says. Two unclear answers → nothing recorded, handed to a person. A "yes" is only accepted after a
 * read-back of the outcome, because a misheard "nahi" must never close a case. */
export function callbackStep(cb, reply) {
  const L = CALLBACK_LINES[cb.lang] || CALLBACK_LINES['hi-IN'];
  if (cb.phase === 'ask') {
    const o = hearOutcome(reply);
    if (o === 'unclear') {
      if (cb.unclear >= 1) return { cb: { ...cb, phase: 'done' }, say: L.human, event: { type: 'callback_result', data: { outcome: 'unclear', confirmedByReadback: false } } };
      return { cb: { ...cb, unclear: cb.unclear + 1 }, say: L.again };
    }
    return { cb: { ...cb, phase: 'confirm', heard: o }, say: L.readback[o] };
  }
  if (cb.phase === 'confirm') {
    const y = hearYesNo(reply);
    if (y === 'yes') return { cb: { ...cb, phase: 'done' }, say: cb.heard === 'received' ? L.closed : L.reopened, event: { type: 'callback_result', data: { outcome: cb.heard, confirmedByReadback: true } } };
    // "no" or unclear: the read-back was wrong or not heard. Ask the outcome again, once.
    if (cb.unclear >= 1) return { cb: { ...cb, phase: 'done' }, say: L.human, event: { type: 'callback_result', data: { outcome: 'unclear', confirmedByReadback: false } } };
    return { cb: { ...cb, phase: 'ask', unclear: cb.unclear + 1, heard: null }, say: L.again };
  }
  return { cb, say: '' };
}
/* Keypad fallback on a phone call: 1 / 2 stand for yes / no (or, at the callback's first question, received / not
 * received). Mapped to words the same hearing functions already understand, so the rules stay in one place. */
export function keypadReply(digit, state) {
  const d = String(digit || '').trim();
  if (d !== '1' && d !== '2') return '';
  if (state?.phase === 'ask') return d === '1' ? 'received' : 'not received';
  return d === '1' ? 'yes' : 'no';
}
export function startCallback(caseId, lang) {
  const L = CALLBACK_LINES[lang] || CALLBACK_LINES['hi-IN'];
  return { cb: { caseId, lang: CALLBACK_LINES[lang] ? lang : 'hi-IN', phase: 'ask', unclear: 0, heard: null }, say: L.open(caseId) };
}

/* --- Handoff at the end of the intake call: read the problem back (M), ask for consent (A), then submit. ---
 * Pressing 1 at the start was consent to the CALL; sending a case to an officer needs its own yes. Lines are Hindi;
 * the call translates them for other languages through the same number-gated path as every other line. */
export function issueOf(record = {}, summary = {}) {
  if (/returned/i.test(record.status || '')) return 'returned_payment';
  if (/rejected/i.test(record.status || '')) return 'claim_rejected';
  const claim = Number(summary.claimAmount ?? record.amount), got = Number(summary.amountReceived);
  if (got > 0 && claim > 0 && got < claim && summary.origin === 'pf') return 'partial_payment';
  return 'settled_not_received';
}
// Fixed lines, never machine-translated: these are the questions that decide whether a case is opened.
// Telugu written for this build; native review pending (listed in docs/RESOLUTION.md).
const HANDOFF_LINES = {
  'hi-IN': {
    issue: { settled_not_received: 'आपका PF क्लेम सेटल दिखता है, पर पैसे आपके खाते में नहीं आए', returned_payment: 'आपका PF भुगतान बैंक से वापस लौट गया, और पैसे आपको नहीं मिले',
      partial_payment: 'आपको PF का पूरा पैसा नहीं, सिर्फ़ कुछ हिस्सा मिला', claim_rejected: 'आपका PF क्लेम रिजेक्ट हो गया' },
    readback: x => `मैंने यह समझा: ${x}। सही है? हाँ या नहीं बोलिए।`, readbackAgain: x => `${x}, यह सही है? हाँ या नहीं बोलिए, या फ़ोन पर हाँ के लिए 1, नहीं के लिए 2 दबाइए।`,
    consent: 'क्या आप चाहते हैं कि यह केस जाँच के लिए अधिकारी के पास भेजा जाए? हाँ या नहीं बोलिए।',
    consentAgain: 'क्या यह केस अधिकारी के पास जाँच के लिए भेजूँ? हाँ या नहीं बोलिए, या हाँ के लिए 1, नहीं के लिए 2 दबाइए।',
    wrong: 'ठीक है, मैंने कुछ नहीं भेजा। हेल्प डेस्क आपकी बात फिर से समझेगा।', declined: 'ठीक है, कुछ नहीं भेजा। आपकी बात हेल्प डेस्क की स्क्रीन पर है।',
    unclear: 'मैं ठीक से समझ नहीं पाई, इसलिए कुछ नहीं भेजा। हेल्प डेस्क आपसे बात करेगा।',
    submitted: id => `आपका केस अधिकारी के पास भेज दिया है। केस नंबर के आखिरी अक्षर हैं: ${spellId(id)}। जवाब आने पर हेल्प डेस्क आपको बताएगा। धन्यवाद।`,
  },
  'te-IN': {
    issue: { settled_not_received: 'మీ పీఎఫ్ క్లెయిమ్ సెటిల్ అయినట్లు చూపిస్తోంది, కానీ డబ్బులు మీ ఖాతాలోకి రాలేదు', returned_payment: 'మీ పీఎఫ్ చెల్లింపు బ్యాంక్ నుండి తిరిగి వెళ్ళిపోయింది, డబ్బులు మీకు అందలేదు',
      partial_payment: 'మీకు పీఎఫ్ డబ్బులు పూర్తిగా కాదు, కొంత మాత్రమే అందాయి', claim_rejected: 'మీ పీఎఫ్ క్లెయిమ్ రిజెక్ట్ అయింది' },
    readback: x => `నాకు అర్థమైంది ఏమిటంటే, ${x}. ఇది సరైనదేనా? అవును లేదా కాదు అని చెప్పండి.`, readbackAgain: x => `${x}, ఇది సరైనదేనా? అవును లేదా కాదు అని చెప్పండి, లేదా అవును అయితే 1, కాదు అయితే 2 నొక్కండి.`,
    consent: 'ఈ కేసును పరిశీలన కోసం అధికారికి పంపమంటారా? అవును లేదా కాదు అని చెప్పండి.',
    consentAgain: 'ఈ కేసును అధికారికి పంపనా? అవును లేదా కాదు అని చెప్పండి, లేదా అవును అయితే 1, కాదు అయితే 2 నొక్కండి.',
    wrong: 'సరే, నేను ఏమీ పంపలేదు. హెల్ప్ డెస్క్ మీ సమస్యను మళ్ళీ అడిగి తెలుసుకుంటుంది.', declined: 'సరే, ఏమీ పంపలేదు. మీ వివరాలు హెల్ప్ డెస్క్ స్క్రీన్‌పై ఉన్నాయి.',
    unclear: 'నాకు సరిగ్గా అర్థం కాలేదు, అందుకే ఏమీ పంపలేదు. హెల్ప్ డెస్క్ మీతో మాట్లాడుతుంది.',
    submitted: id => `మీ కేసును అధికారికి పంపాను. కేసు నంబర్ చివరి అక్షరాలు: ${spellId(id)}. సమాధానం వచ్చాక హెల్ప్ డెస్క్ మీకు చెబుతుంది. ధన్యవాదాలు.`,
  },
};
const HL = lang => HANDOFF_LINES[lang] || HANDOFF_LINES['hi-IN'];
export const handoffLang = lang => HANDOFF_LINES[lang] ? lang : 'hi-IN';
export const ISSUE_EN = Object.freeze({
  settled_not_received: 'Claim shows Settled; money not received', returned_payment: 'Payment returned by the bank; money not received',
  partial_payment: 'Only part of the PF amount received', claim_rejected: 'Claim rejected', unknown_credit: 'A credit of unknown source',
});
export function startHandoff({ record, summary, lang }) {
  const issue = issueOf(record, summary), L = HL(lang);
  return { h: { phase: 'meaning', issue, lang: handoffLang(lang), unclear: 0, meaning: null, consent: null }, say: L.readback(L.issue[issue]) };
}
export function handoffStep(h, reply) {
  const y = hearYesNo(reply), L = HL(h.lang);
  if (y === 'unclear') {
    if (h.unclear >= 1) return { h: { ...h, phase: 'done' }, done: true, submitted: false, say: L.unclear };
    return { h: { ...h, unclear: h.unclear + 1 }, say: h.phase === 'meaning' ? L.readbackAgain(L.issue[h.issue]) : L.consentAgain };
  }
  if (h.phase === 'meaning') {
    if (y === 'no') return { h: { ...h, phase: 'done', meaning: false }, done: true, submitted: false, say: L.wrong };
    return { h: { ...h, phase: 'consent', meaning: true, unclear: 0 }, say: L.consent };
  }
  if (h.phase === 'consent') {
    if (y === 'no') return { h: { ...h, phase: 'done', consent: false }, done: true, submitted: false, say: L.declined };
    return { h: { ...h, phase: 'done', consent: true }, done: true, submitted: true, say: '' };
  }
  return { h, done: true, submitted: false, say: '' };
}
export const submittedLine = (caseId, lang = 'hi-IN') => HL(lang).submitted(caseId);

/* --- IdentityResolve: guidance only. Asks yes/no questions, never a UAN, Aadhaar, OTP or password, and never marks
 * identity as verified (only an officer event can). Returns where the citizen should go next, in plain words. --- */
export const IDENTITY_QUESTIONS = Object.freeze([
  { k: 'knowsUan', hi: 'क्या आपको अपना UAN नंबर पता है? सिर्फ़ हाँ या नहीं बोलिए, नंबर मत बोलिए।' },
  { k: 'mobileLinked', hi: 'क्या आपका अभी वाला मोबाइल नंबर PF खाते से जुड़ा है? हाँ या नहीं।' },
  { k: 'employerReachable', hi: 'क्या आपकी पुरानी कंपनी अभी भी चल रही है और उनसे बात हो सकती है? हाँ या नहीं।' },
]);
export function identityGuide(ans = {}) {
  const steps = [];
  if (ans.knowsUan === false && ans.mobileLinked !== false) steps.push({ to: 'epfo_member_portal', en: "Use 'Know Your UAN' on the EPFO member portal with the mobile number linked to PF.", hi: 'EPFO मेंबर पोर्टल पर "Know Your UAN" से, PF से जुड़े मोबाइल नंबर के साथ UAN पता कीजिए।' });
  if (ans.mobileLinked === false) steps.push(ans.employerReachable === false
    ? { to: 'epfo_office', en: 'Mobile not linked and employer closed: visit the EPFO facilitation counter with ID; an officer updates the record.', hi: 'मोबाइल जुड़ा नहीं और कंपनी बंद है: पहचान पत्र लेकर EPFO सुविधा काउंटर जाइए, अधिकारी रिकॉर्ड ठीक करेंगे।' }
    : { to: 'employer', en: 'Mobile not linked: ask the employer HR to confirm the UAN and help update KYC.', hi: 'मोबाइल जुड़ा नहीं है: कंपनी के HR से UAN पक्का कराइए और KYC ठीक कराइए।' });
  if (!steps.length && ans.knowsUan === true) steps.push({ to: 'none', en: 'Citizen knows the UAN; the officer verifies identity directly. Shesh does not ask for it.', hi: 'ठीक है। पहचान की जाँच अधिकारी करेंगे; मुझे नंबर बताने की ज़रूरत नहीं है।' });
  if (!steps.length) steps.push({ to: 'help_desk', en: 'Answers unclear: the help desk talks to the citizen.', hi: 'हेल्प डेस्क आपसे बात करेगा।' });
  return { steps, verifiesIdentity: false, collects: [] };
}

/* The demo grievance portal (simulated, NOT EPFO): its status is read off the same case events, so the portal and
 * ResolutionLock can never disagree. The last stage is Shesh's own: a portal "closed" is not the citizen's yes. */
export function portalStages(c) {
  const m = c.milestones || {};
  const info = (c.actions || []).find(a => a.kind === 'info_requested');
  const stages = [
    { key: 'registered', label: 'Registered on the demo portal', at: m.submitted || null },
    { key: 'examination', label: 'Under examination (officer accepted)', at: m.acknowledged || null },
    ...(info ? [{ key: 'info', label: 'More information asked from the member', at: info.at }] : []),
    { key: 'action', label: 'Action taken report', at: m.investigated || null },
    { key: 'closed', label: 'Reply sent, grievance closed on the portal', at: m.authorityResolved || null },
    { key: 'confirmed', label: 'Member confirmed on Shesh’s callback', at: m.citizenConfirmed || null },
  ];
  const reopened = c.disputes > 0 && !m.authorityResolved;
  const current = reopened ? { key: 'reopened', label: 'Reopened: the member said the money still has not come' } : [...stages].reverse().find(s => s.at) || null;
  return { stages, current, reopened };
}
