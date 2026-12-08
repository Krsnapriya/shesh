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
