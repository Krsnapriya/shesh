/* Two FICTIONAL callers for the phone-call demo. Nobody here is a real person; the claim records are made up.
 * Used by the no-phone simulator (call.html) and by the real-call console, which reads the persona's record to the
 * person who picks up. The answers follow Shesh's state (phase, pending question, diagnosis step), not its wording,
 * so a persona answers whatever Shesh asks, in whatever order it asks. */
export const PERSONAS = Object.freeze({
  ramesh: Object.freeze({
    id: 'ramesh', lang: 'hi-IN', voice: 'aayan_hi_conversational',
    label: 'Ramesh (fictional) · loom operator, textile mill, Hindi',
    who: 'Factory worker on a company payroll. Left the mill in October, withdrew his PF. EPFO says Settled; he saw a credit but does not know whose.',
    group: 'Factory and manufacturing workers',
    record: Object.freeze({ amount: 48500, status: 'Settled', settledDate: '2026-11-10', grievanceStatus: 'Disposed', disposedDate: '2026-11-12', claimId: 'DEMO-PF-01', fictional: true }),
    // Demo member registry entry (fictional). No real UAN, account or phone number exists for this person.
    member: Object.freeze({ id: 'ramesh', name: 'Ramesh Kumar Yadav', names: { hi: 'रमेश कुमार यादव' }, birthYear: 1984,
      employer: 'Acme Textiles', employers: { hi: 'एक्मे टेक्सटाइल्स' }, bankName: 'Syndicate Bank', bankNames: { hi: 'सिंडिकेट बैंक' }, bankLast4: '4410',
      uanMasked: 'XXXXXXXX4821', mobileMasked: '+91 9XXXX XX412', establishment: 'Acme Textiles (fictional), Bhiwandi', fictional: true }),
    // During filing: the birth year, and one scripted correction (the mill was renamed), so the demo shows a correction.
    filing: Object.freeze({ birthYear: 'उन्नीस सौ चौरासी', correct: Object.freeze({ key: 'member', no: 'नहीं, कंपनी का नाम बदल गया है', text: 'कंपनी का नया नाम श्री गणेश टेक्सटाइल्स है' }) }),
    answers: Object.freeze({
      confirmRecord: 'हाँ, सही है', story: 'शिकायत बंद हो गई, पर मेरे पैसे अभी तक नहीं आए', yes: 'हाँ', no: 'नहीं',
      source: 'कल एक पेमेंट आया था, पर पता नहीं PF था या सैलरी', amount: 'अठारह हज़ार दो सौ', draft: 'हाँ, बना दो',
      bank: 'सिंडिकेट बैंक', nameBank: 'आर के यादव', nameEpfo: 'रमेश कुमार यादव', bye: 'ठीक है, धन्यवाद',
    }),
  }),
  lakshmi: Object.freeze({
    id: 'lakshmi', lang: 'te-IN', voice: 'tarun_te_narration',
    label: 'Lakshmi (fictional) · staff nurse, private hospital, Telugu',
    who: 'Nurse on a private hospital payroll in Hyderabad. Her claim says "Settled But Returned"; the account was joint with her father at a bank that later merged.',
    group: 'Healthcare and education staff',
    record: Object.freeze({ amount: 62300, status: 'Settled But Returned', settledDate: '2026-11-18', grievanceStatus: 'Pending', claimId: 'DEMO-PF-02', fictional: true }),
    member: Object.freeze({ id: 'lakshmi', name: 'Lakshmi P.', names: { te: 'లక్ష్మి పి' }, birthYear: 1991,
      employer: 'Demo Care Hospital', employers: { te: 'డెమో కేర్ హాస్పిటల్' }, bankName: 'Andhra Bank', bankNames: { te: 'ఆంధ్రా బ్యాంక్' }, bankLast4: '3307',
      uanMasked: 'XXXXXXXX5530', mobileMasked: '+91 8XXXX XX907', establishment: 'Demo Care Hospital (fictional), Hyderabad', fictional: true }),
    filing: Object.freeze({ birthYear: 'ఒకటి తొమ్మిది తొమ్మిది ఒకటి', correct: null }),
    answers: Object.freeze({
      confirmRecord: 'అవును, సరిగ్గా ఉంది', story: 'డబ్బులు ఇంకా రాలేదు', yes: 'అవును', no: 'లేదు',
      source: 'లేదు, ఏ పేమెంట్ రాలేదు', amount: 'తెలియదు', draft: 'అవును, మెసేజ్ తయారు చేయండి',
      bank: 'ఆంధ్రా బ్యాంక్, నాన్నతో జాయింట్ ఖాతా', nameBank: 'లక్ష్మి పి', nameEpfo: 'తెలియదు', bye: 'సరే, ధన్యవాదాలు',
    }),
  }),
});

// What this persona says next, from Shesh's state. null = the call is done (Shesh has nothing left to ask).
export function personaAnswer(persona, conv) {
  const a = persona.answers; const s = conv.session || {};
  if (conv.pendingScope) return a.no;                       // both stories are "settled, money not received"
  if (conv.pendingEvidence || conv.pendingConflict || conv.pendingCaseAction) return a.yes;
  const step = conv.diag?.step;
  if (step === 'bank') return a.bank;
  if (step === 'name_bank') return a.nameBank;
  if (step === 'name_epfo') return a.nameEpfo;
  switch (s.phase) {
    case 'evidence': return a.confirmRecord;
    case 'welcome': case 'problem': return a.story;
    case 'problem_confirm': case 'full_confirm': return a.yes;
    case 'source': return a.source;
    case 'amount': return a.amount;
    case 'consent': return a.draft;
  }
  return conv.activeCase ? null : a.story;
}

// A call is finished when the case is open and no question is waiting.
export const callDone = conv => !!conv.activeCase && !conv.diag?.step && !conv.pendingScope && !conv.pendingEvidence && !conv.pendingConflict && !conv.pendingCaseAction && !conv.nom;

// The demo member registry: the fictional profiles above, as the help desk and the officer see them.
export const MEMBERS = Object.freeze(Object.fromEntries(Object.values(PERSONAS).map(p => [p.id, Object.freeze({ ...p.member, lang: p.lang, record: p.record, label: p.label, group: p.group })])));

// What this persona says while Shesh fills the complaint form (public/filing.js).
export function personaFilingAnswer(persona, f) {
  const a = persona.answers, plan = persona.filing || {};
  if (f.phase === 'identity') return plan.birthYear || a.no;
  const c = plan.correct; const x = f.fields?.[f.idx];
  if (f.phase === 'field' && c && x?.key === c.key && x.status === 'pending') return c.no;
  if (f.phase === 'correct') return c?.text || a.no;
  return a.yes;   // field, correct_check, consent
}
