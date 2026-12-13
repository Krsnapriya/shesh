/* Five FICTIONAL callers for the phone-call demo. Nobody here is a real person; the claim records are made up.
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
  suresh: Object.freeze({
    id: 'suresh', lang: 'hi-IN', voice: 'aayan_hi_conversational',
    label: 'Suresh (fictional) · security guard, facility company, Hindi',
    who: 'Contract security guard in Pune. His PF came, but less than the claim: TDS was cut because his PAN was not linked. He thinks money is missing.',
    group: 'Contract and gig workers',
    record: Object.freeze({ amount: 75000, status: 'Settled', settledDate: '2026-11-20', grievanceStatus: 'Pending', claimId: 'DEMO-PF-03', fictional: true }),
    // What he says on the call: PF did arrive, but ₹67,500 of ₹75,000 (the rest is TDS).
    summary: Object.freeze({ claimAmount: 75000, amountReceived: 67500, origin: 'pf', paymentObserved: true }),
    member: Object.freeze({ id: 'suresh', name: 'Suresh Patil', names: { hi: 'सुरेश पाटिल' }, birthYear: 1979,
      employer: 'Shield Facility Services', employers: { hi: 'शील्ड फ़ैसिलिटी सर्विसेज़' }, bankName: 'Bank of Maharashtra', bankNames: { hi: 'बैंक ऑफ़ महाराष्ट्र' }, bankLast4: '7782',
      uanMasked: 'XXXXXXXX1094', mobileMasked: '+91 7XXXX XX318', establishment: 'Shield Facility Services (fictional), Pune', fictional: true }),
    filing: Object.freeze({ birthYear: 'एक नौ सात नौ', correct: null }),
    answers: Object.freeze({
      confirmRecord: 'हाँ, सही है', story: 'PF का पैसा आया पर पूरा नहीं आया, कम आया है', yes: 'हाँ', no: 'नहीं',
      source: 'हाँ, PF का पैसा आया था', amount: 'सड़सठ हज़ार पाँच सौ', draft: 'हाँ, बना दो',
      bank: 'बैंक ऑफ़ महाराष्ट्र', nameBank: 'सुरेश पाटिल', nameEpfo: 'सुरेश पाटिल', bye: 'ठीक है, धन्यवाद',
    }),
  }),
  savitri: Object.freeze({
    id: 'savitri', lang: 'hi-IN', voice: 'aayan_hi_conversational',
    label: 'Savitri (fictional) · widow filing as nominee, Hindi',
    who: 'Her husband, a mill fitter, died in September. She is the nominee. The death claim shows Settled, but nothing reached her account.',
    group: 'Families and nominees',
    record: Object.freeze({ amount: 132400, status: 'Settled', settledDate: '2026-11-25', grievanceStatus: 'Pending', claimId: 'DEMO-PF-04', fictional: true, family: true }),
    member: Object.freeze({ id: 'savitri', name: 'Mahesh Sharma (late), nominee Savitri Sharma', names: { hi: 'स्वर्गीय महेश शर्मा, नॉमिनी सावित्री शर्मा' }, birthYear: 1972,
      employer: 'Kanpur Steel Works', employers: { hi: 'कानपुर स्टील वर्क्स' }, bankName: 'Punjab National Bank', bankNames: { hi: 'पंजाब नेशनल बैंक' }, bankLast4: '5126',
      uanMasked: 'XXXXXXXX6617', mobileMasked: '+91 9XXXX XX255', establishment: 'Kanpur Steel Works (fictional), Kanpur', fictional: true }),
    filing: Object.freeze({ birthYear: 'एक नौ सात दो', correct: null }),
    answers: Object.freeze({
      confirmRecord: 'हाँ, सही है', story: 'मेरे पति गुज़र गए, मैं नॉमिनी हूँ, क्लेम सेटल दिखता है पर पैसा मेरे खाते में नहीं आया', yes: 'हाँ', no: 'नहीं',
      source: 'नहीं, कोई पेमेंट नहीं आया', amount: 'पता नहीं', draft: 'हाँ, बना दो',
      bank: 'पंजाब नेशनल बैंक', nameBank: 'सावित्री शर्मा', nameEpfo: 'सावित्री शर्मा', bye: 'ठीक है, धन्यवाद',
    }),
  }),
  venkat: Object.freeze({
    id: 'venkat', lang: 'te-IN', voice: 'tarun_te_narration',
    label: 'Venkat (fictional) · delivery rider, Telugu',
    who: 'Delivery rider in Vijayawada. His PF was credited in full on 26 November, but he read it as salary and thinks the PF never came.',
    group: 'Contract and gig workers',
    record: Object.freeze({ amount: 41800, status: 'Settled', settledDate: '2026-11-24', grievanceStatus: 'Pending', claimId: 'DEMO-PF-05', fictional: true }),
    member: Object.freeze({ id: 'venkat', name: 'Venkat Rao K.', names: { te: 'వెంకట్ రావు కె' }, birthYear: 1995,
      employer: 'QuickDrop Logistics', employers: { te: 'క్విక్‌డ్రాప్ లాజిస్టిక్స్' }, bankName: 'State Bank of India', bankNames: { te: 'స్టేట్ బ్యాంక్ ఆఫ్ ఇండియా' }, bankLast4: '9051',
      uanMasked: 'XXXXXXXX2286', mobileMasked: '+91 6XXXX XX740', establishment: 'QuickDrop Logistics (fictional), Vijayawada', fictional: true }),
    filing: Object.freeze({ birthYear: 'ఒకటి తొమ్మిది తొమ్మిది ఐదు', correct: null }),
    answers: Object.freeze({
      confirmRecord: 'అవును, సరిగ్గా ఉంది', story: 'పీఎఫ్ డబ్బులు రాలేదు', yes: 'అవును', no: 'లేదు',
      source: 'ఒక పేమెంట్ వచ్చింది, జీతం అనుకున్నాను', amount: 'నలభై ఒక్క వేల ఎనిమిది వందలు', draft: 'అవును, మెసేజ్ తయారు చేయండి',
      bank: 'స్టేట్ బ్యాంక్ ఆఫ్ ఇండియా', nameBank: 'వెంకట్ రావు కె', nameEpfo: 'వెంకట్ రావు కె', bye: 'సరే, ధన్యవాదాలు',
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
