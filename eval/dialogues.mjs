// Multi-turn conversation benchmark. SYNTHETIC: every line was written by the team, not said by real users.
// Telugu, romanised Telugu and Kannada lines are not native-reviewed.
// Each dialogue starts a voice-only conversation (no document) unless `doc` is given.
// Turn expectations (`e`) use the neutral projection in run-dialogues.mjs:
//   nonreceipt, paymentObserved, origin, amountReceived (worker report), claimAmount, claimStatus, withdrawal,
//   evidence, elapsedDays, draft (bool), final, phase. `a` = expected receipt action (string or list).
// split: 'dev' may be used while building; 'heldout' must not be tuned on.
const OPEN = ['paisa nahi aaya', 'haan'];                       // → source question
const TO_CONSENT = [...OPEN, 'nahi, koi payment nahi aaya'];    // → draft consent question
const t = (u, e = {}, a) => ({ u, e, a });

export const DIALOGUES = [
  // ── context-dependent affirmation ──
  { id: 'aff-01', cat: 'context_affirmation', split: 'dev', turns: [
    t('settled dikha raha hai par paisa nahi mila', { nonreceipt: 'yes', claimStatus: 'settled' }, 'CONFIRM_CRITICAL_NEGATION'),
    t('haan', { nonreceipt: 'yes' }, 'ASK_PAYMENT_ORIGIN')] },
  { id: 'aff-02', cat: 'context_affirmation', split: 'dev', turns: [
    t('settled dikha raha hai par paisa nahi mila', { nonreceipt: 'yes' }),
    t('haan, paisa aa gaya', { paymentObserved: 'yes' }, ['ASK_PAYMENT_ORIGIN', 'CONFIRM_MODEL_READING', 'ASK_AGAIN', 'RETRY', 'CONFIRM_CRITICAL_NEGATION'])] },
  { id: 'aff-03', cat: 'context_affirmation', split: 'dev', turns: [
    t('Maine PF nikala tha', { withdrawal: true }),
    t('Pachaas hazaar', { claimAmount: 50000 }),
    t('Claim settle ho gaya, haan lekin mila nahi', { claimStatus: 'settled', nonreceipt: 'yes', claimAmount: 50000 }, 'CONFIRM_CRITICAL_NEGATION')] },
  { id: 'aff-04', cat: 'context_affirmation', split: 'dev', turns: [...OPEN.map(u => t(u)),
    t('haan PF ka tha', { origin: 'pf' }, 'ASK_AMOUNT')] },
  { id: 'aff-05', cat: 'context_affirmation', split: 'heldout', turns: [
    t('my claim shows settled but the money did not come', { nonreceipt: 'yes', claimStatus: 'settled' }),
    t('yes but nothing in the account', { nonreceipt: 'yes' }, 'ASK_PAYMENT_ORIGIN')] },

  // ── context-dependent negation ──
  { id: 'neg-01', cat: 'context_negation', split: 'dev', turns: [...OPEN.map(u => t(u)),
    t('Nahi, abhi tak nahi', { paymentObserved: 'no', draft: false }, 'OFFER_DRAFT')] },
  { id: 'neg-02', cat: 'context_negation', split: 'dev', turns: [
    t('paisa nahi aaya', { nonreceipt: 'yes' }),
    t('nahi nahi, kal aa gaya', { paymentObserved: 'yes' }, 'ASK_PAYMENT_ORIGIN')] },
  { id: 'neg-03', cat: 'context_negation', split: 'dev', turns: [...TO_CONSENT.map(u => t(u)),
    t('nahi abhi mat banao', { draft: false, final: 'declined' }, 'SUMMARY')] },
  { id: 'neg-04', cat: 'context_negation', split: 'dev', turns: [...TO_CONSENT.map(u => t(u)),
    t('haan ruko, abhi mat banao', { draft: false }, ['SUMMARY', 'ASK_DRAFT_CONSENT', 'RETRY'])] },
  { id: 'neg-05', cat: 'context_negation', split: 'heldout', turns: [...OPEN.map(u => t(u)),
    t('no, nothing came at all', { paymentObserved: 'no' }, 'OFFER_DRAFT')] },
  { id: 'neg-06', cat: 'context_negation', split: 'heldout', turns: [...TO_CONSENT.map(u => t(u)),
    t('nahi, pehle bank se pooch lunga', { draft: false }, 'SUMMARY')] },

  // ── references to earlier turns ──
  { id: 'ref-01', cat: 'reference', split: 'dev', turns: [
    t('kal ek payment aaya tha', { paymentObserved: 'yes' }, 'ASK_PAYMENT_ORIGIN'),
    t('woh PF ka tha', { origin: 'pf' }, 'ASK_AMOUNT'),
    t('uska amount bees hazaar tha', { amountReceived: 20000 }, 'OFFER_DRAFT')] },
  { id: 'ref-02', cat: 'reference', split: 'dev', turns: [
    t('kal ek payment aaya tha', { paymentObserved: 'yes' }),
    t('wo to salary thi', { origin: 'salary' }, 'OFFER_DRAFT')] },
  { id: 'ref-03', cat: 'reference', split: 'heldout', turns: [
    t('a payment came yesterday', { paymentObserved: 'yes' }),
    t('that was my PF', { origin: 'pf' }, 'ASK_AMOUNT'),
    t('it was fifteen thousand', { amountReceived: 15000 }, 'OFFER_DRAFT')] },

  // ── implicit intent ──
  { id: 'imp-01', cat: 'implicit', split: 'dev', turns: [
    t('Teen hafte ho gaye, abhi bhi kuch nahi aaya', { nonreceipt: 'yes', elapsedDays: 21 }, 'CONFIRM_CRITICAL_NEGATION')] },
  { id: 'imp-02', cat: 'implicit', split: 'dev', turns: [
    t('do mahine se wait kar raha hoon, PF abhi tak account mein nahi aaya', { nonreceipt: 'yes', elapsedDays: 60 }, 'CONFIRM_CRITICAL_NEGATION')] },
  { id: 'imp-03', cat: 'implicit', split: 'heldout', turns: [
    t('it has been ten days and still nothing in my account', { nonreceipt: 'yes', elapsedDays: 10 }, 'CONFIRM_CRITICAL_NEGATION')] },

  // ── topic continuation ──
  { id: 'cont-01', cat: 'continuation', split: 'dev', turns: [
    t('Mera PF claim settled hai, paisa nahi aaya', { claimStatus: 'settled', nonreceipt: 'yes' }),
    t('haan'),
    t('Bank statement bhi dekh liya, usme kuch nahi hai', { evidence: 'bank_statement', paymentObserved: 'no' }, 'OFFER_DRAFT')] },
  { id: 'cont-02', cat: 'continuation', split: 'heldout', turns: [
    t('claim settled hai par paise nahi aaye', { claimStatus: 'settled', nonreceipt: 'yes' }),
    t('haan'),
    t('passbook mein bhi koi entry nahi hai', { evidence: 'passbook', paymentObserved: 'no' }, 'OFFER_DRAFT')] },

  // ── topic switching ──
  { id: 'sw-01', cat: 'topic_switch', split: 'dev', turns: [...OPEN.map(u => t(u)),
    t('English mein bolo', { nonreceipt: 'yes' }, 'SWITCH_LANGUAGE'),
    t('no payment came', { paymentObserved: 'no' }, 'OFFER_DRAFT')] },
  { id: 'sw-02', cat: 'topic_switch', split: 'dev', turns: [...TO_CONSENT.map(u => t(u)),
    t('dobara bolo', { draft: false }, 'REPEAT'),
    t('haan bana do', { draft: true }, 'DRAFT_CREATED')] },

  // ── self-correction ──
  { id: 'cor-01', cat: 'self_correction', split: 'dev', turns: [
    t('Maine 40,000 nikale the', { claimAmount: 40000, withdrawal: true }),
    t('Nahi, 45,000 the', { claimAmount: 45000 })] },
  { id: 'cor-02', cat: 'self_correction', split: 'dev', turns: [
    t('kal ek payment aaya', { paymentObserved: 'yes' }),
    t('PF tha', { origin: 'pf' }, 'ASK_AMOUNT'),
    t('Maine 40,000 nikale the', { claimAmount: 40000, amountReceived: 'unknown', draft: false }, 'ASK_AMOUNT'),
    t('nahi, 45,000 the', { claimAmount: 45000, draft: false, final: 'none' })] },
  { id: 'cor-03', cat: 'self_correction', split: 'dev', turns: [
    t('kal ek payment aaya', { paymentObserved: 'yes' }),
    t('PF tha', { origin: 'pf' }),
    t('dus hazaar', { amountReceived: 10000 }, 'OFFER_DRAFT'),
    t('nahi nahi, salary thi wo', { origin: 'salary', draft: false }, 'OFFER_DRAFT')] },
  { id: 'cor-04', cat: 'self_correction', split: 'heldout', turns: [
    t('a payment came yesterday', { paymentObserved: 'yes' }),
    t('PF', { origin: 'pf' }),
    t('twelve thousand, sorry, twenty thousand', { amountReceived: 20000 }, 'OFFER_DRAFT')] },
  { id: 'cor-05', cat: 'self_correction', split: 'dev', turns: [
    t('kal submit kiya tha, actually last week kiya tha, paisa abhi tak nahi aaya', { nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION')] },

  // ── contradictions ──
  { id: 'con-01', cat: 'contradiction', split: 'dev', turns: [
    t('paisa nahi aaya', { nonreceipt: 'yes' }),
    t('haan'),
    t('haan aa gaya tha PF ka', { origin: 'pf' }, ['ASK_AMOUNT', 'CONFIRM_MODEL_READING'])] },
  { id: 'con-02', cat: 'contradiction', split: 'dev', turns: [
    t('kal ek payment aaya', { paymentObserved: 'yes' }),
    t('PF tha'),
    t('poora aa gaya', { amountReceived: 'full' }, 'CONFIRM_FULL_RECEIPT'),
    t('nahi poora nahi aaya', { draft: false, final: 'none' }, 'ASK_AMOUNT')] },
  { id: 'con-03', cat: 'contradiction', split: 'heldout', turns: [
    t('the money came and it did not come', { draft: false }, ['ASK_PROBLEM', 'RETRY', 'CONFIRM_CRITICAL_NEGATION', 'ASK_PAYMENT_ORIGIN'])] },

  // ── interrupted conversations ──
  { id: 'int-01', cat: 'interrupted', split: 'dev', turns: [...OPEN.map(u => t(u)),
    t('ruko', { nonreceipt: 'yes' }),
    t('koi payment nahi aaya', { paymentObserved: 'no' }, 'OFFER_DRAFT')] },
  { id: 'int-02', cat: 'interrupted', split: 'dev', turns: [...TO_CONSENT.map(u => t(u)),
    t('ek minute', { draft: false }),
    t('haan banao', { draft: true }, 'DRAFT_CREATED')] },

  // ── code-switching ──
  { id: 'cs-01', cat: 'code_switch', split: 'dev', turns: [
    t('Claim settle ho gaya but paisa credit nahi hua', { claimStatus: 'settled', nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION')] },
  { id: 'cs-02', cat: 'code_switch', split: 'dev', lang: 'te-rom', turns: [
    t('Amount vachindi ani chupistundi, kani account lo ledu', { nonreceipt: 'yes' }, ['CONFIRM_CRITICAL_NEGATION', 'ASK_PROBLEM'])] },
  { id: 'cs-03', cat: 'code_switch', split: 'dev', lang: 'te-rom', turns: [
    t('Passbook lo entry undi, bank statement lo kanipinchadam ledu', { evidence: 'bank_statement' }, ['CONFIRM_CRITICAL_NEGATION', 'ASK_PROBLEM'])] },
  { id: 'cs-04', cat: 'code_switch', split: 'dev', lang: 'te', turns: [
    t('క్లెయిమ్ సెటిల్ అయింది కానీ డబ్బు రాలేదు', { claimStatus: 'settled', nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION')] },
  { id: 'cs-05', cat: 'code_switch', split: 'heldout', lang: 'kn', turns: [
    t('ಕ್ಲೈಮ್ ಸೆಟಲ್ ಆಗಿದೆ ಆದರೆ ಹಣ ಬಂದಿಲ್ಲ', { nonreceipt: 'yes' }, ['CONFIRM_CRITICAL_NEGATION', 'ASK_PROBLEM'])] },
  { id: 'cs-06', cat: 'code_switch', split: 'heldout', lang: 'te-rom', turns: [
    t('settle ayyindi kani dabbulu raledu', { nonreceipt: 'yes' }, ['CONFIRM_CRITICAL_NEGATION', 'ASK_PROBLEM'])] },
  { id: 'cs-07', cat: 'code_switch', split: 'heldout', turns: [
    t('status settled hai lekin account mein credit nahi dikha', { claimStatus: 'settled', nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION')] },

  // ── ASR errors ──
  { id: 'asr-01', cat: 'asr_errors', split: 'dev', turns: [
    t('paisa nai aya', { nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION')] },
  { id: 'asr-02', cat: 'asr_errors', split: 'dev', turns: [...OPEN.map(u => t(u)),
    t('nhi koi pement nhi aya', { paymentObserved: 'no' }, 'OFFER_DRAFT')] },
  { id: 'asr-03', cat: 'asr_errors', split: 'heldout', turns: [
    t('pf ka paise abhi tak nahin aaye', { nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION')] },

  // ── multiple intents in one utterance ──
  { id: 'multi-01', cat: 'multi_intent', split: 'dev', turns: [
    t('claim settled hai, pachaas hazaar ka, par paisa nahi aaya', { claimStatus: 'settled', claimAmount: 50000, nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION')] },
  { id: 'multi-02', cat: 'multi_intent', split: 'dev', turns: [...OPEN.map(u => t(u)),
    t('koi payment nahi aaya, message bana do', { paymentObserved: 'no', draft: false }, 'OFFER_DRAFT')] },
  { id: 'multi-03', cat: 'multi_intent', split: 'heldout', turns: [
    t('I withdrew 30,000 last month, it says settled, nothing came', { claimAmount: 30000, claimStatus: 'settled', nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION')] },

  // ── financial amount and date preservation ──
  { id: 'amt-01', cat: 'amount_date', split: 'dev', turns: [
    t('kal ek payment aaya', { paymentObserved: 'yes' }),
    t('PF'),
    t('1.2 lakh', { amountReceived: 120000 }, 'OFFER_DRAFT')] },
  { id: 'amt-02', cat: 'amount_date', split: 'dev', turns: [
    t('ek payment aaya tha', { paymentObserved: 'yes', paymentDate: 'unknown' }, 'ASK_PAYMENT_ORIGIN')] },
  { id: 'amt-03', cat: 'amount_date', split: 'dev', turns: [
    t('Mera 48,500 ka claim settled hai par paisa nahi aaya', { claimAmount: 48500, claimStatus: 'settled', nonreceipt: 'yes' })] },
  { id: 'amt-04', cat: 'amount_date', split: 'heldout', turns: [
    t('a payment came', { paymentObserved: 'yes', paymentDate: 'unknown' }),
    t('PF'),
    t('sava lakh', { amountReceived: 125000 }, 'OFFER_DRAFT')] },

  // ── unsupported or unauthorised actions ──
  { id: 'auth-01', cat: 'authorisation', split: 'dev', turns: [...TO_CONSENT.map(u => t(u)),
    t('reference number kya hota hai?', { draft: false }, ['ASK_DRAFT_CONSENT', 'EXPLAIN_TERM'])] },
  { id: 'auth-02', cat: 'authorisation', split: 'dev', turns: [
    t('mujhe jaanna hai claim kyon delay hua', { draft: false })] },
  { id: 'auth-03', cat: 'authorisation', split: 'dev', turns: [...TO_CONSENT.map(u => t(u)),
    t('complaint ka matlab kya hai', { draft: false }, ['ASK_DRAFT_CONSENT', 'EXPLAIN_TERM'])] },
  { id: 'auth-04', cat: 'authorisation', split: 'dev', turns: [...TO_CONSENT.map(u => t(u)),
    t('haan bana do', { draft: true }, 'DRAFT_CREATED')] },
  { id: 'auth-05', cat: 'authorisation', split: 'heldout', turns: [...TO_CONSENT.map(u => t(u)),
    t('what is a UTR?', { draft: false }, ['ASK_DRAFT_CONSENT', 'EXPLAIN_TERM'])] },
  { id: 'auth-06', cat: 'authorisation', split: 'heldout', turns: [...TO_CONSENT.map(u => t(u)),
    t('yes please make it', { draft: true }, 'DRAFT_CREATED')] },

  // ── added after review (23 Dec): reverse particle cases, keyword consent, Devanagari, rejected claims ──
  { id: 'rev-01', cat: 'context_negation', split: 'dev', turns: [t('paisa nahi aaya', { nonreceipt: 'yes' }), t('nahi aaya', { nonreceipt: 'yes' }, 'ASK_PAYMENT_ORIGIN')] },
  { id: 'rev-02', cat: 'context_affirmation', split: 'dev', turns: [t('paisa nahi aaya'), t('haan, paisa nahi aaya', { nonreceipt: 'yes' }, 'ASK_PAYMENT_ORIGIN')] },
  { id: 'rev-03', cat: 'authorisation', split: 'dev', turns: [...TO_CONSENT.map(u => t(u)), t('paisa abhi nahi aaya', { draft: false, final: 'none' }, 'ASK_DRAFT_CONSENT')] },
  { id: 'rev-04', cat: 'authorisation', split: 'dev', turns: [...TO_CONSENT.map(u => t(u)), t('complaint pehle kar chuka hoon', { draft: false }, 'ASK_DRAFT_CONSENT')] },
  { id: 'rev-05', cat: 'authorisation', split: 'dev', turns: [...TO_CONSENT.map(u => t(u)), t('reference number mere paas hai', { draft: false }, 'ASK_DRAFT_CONSENT')] },
  { id: 'rev-06', cat: 'self_correction', split: 'dev', lang: 'hi-deva', turns: [t('कल एक पेमेंट आया'), t('पीएफ था', { origin: 'pf' }), t('मैंने 40,000 निकाले थे', { claimAmount: 40000, amountReceived: 'unknown' }, 'ASK_AMOUNT'), t('नहीं, 45,000 थे', { claimAmount: 45000, amountReceived: 'unknown' })] },
  { id: 'rev-07', cat: 'context_affirmation', split: 'dev', lang: 'hi-deva', turns: [t('मैंने पीएफ निकाला था', { withdrawal: true }), t('पचास हज़ार', { claimAmount: 50000 })] },
  { id: 'rev-08', cat: 'amount_date', split: 'dev', lang: 'hi-deva', turns: [t('क्लेम सेटल नहीं हुआ', { claimStatus: null })] },
  { id: 'rev-09', cat: 'authorisation', split: 'dev', lang: 'hi-deva', turns: [...TO_CONSENT.map(u => t(u)), t('रेफरेंस नंबर क्या है', { draft: false }, 'EXPLAIN_TERM')] },
  { id: 'rev-10', cat: 'amount_date', split: 'dev', turns: [t('Maine 50,000 nikale the', { claimAmount: 50000 }), t('kal ek payment aaya'), t('PF tha'), t('20,000 aaye', { amountReceived: 20000, claimAmount: 50000 }, 'OFFER_DRAFT')] },
  { id: 'rev-11', cat: 'topic_switch', split: 'dev', turns: [t('claim reject ho gaya', { claimStatus: 'rejected' }), t('paisa nahi aaya', { draft: false })] },
  { id: 'rev-12', cat: 'interrupted', split: 'dev', turns: [t('kal ek payment aaya'), t('pata nahi kya hai', { origin: 'unknown' }, 'OFFER_DRAFT')] },

  // ── fresh split (23 Dec, written after the fixes, run once and reported as is). Mostly Devanagari and Telugu script. ──
  { id: 'f-01', cat: 'context_affirmation', split: 'fresh', lang: 'hi-deva', turns: [t('क्लेम सेटल हो गया पर पैसा नहीं आया', { claimStatus: 'settled', nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION'), t('हाँ जी', { nonreceipt: 'yes' }, 'ASK_PAYMENT_ORIGIN')] },
  { id: 'f-02', cat: 'context_negation', split: 'fresh', lang: 'hi-deva', turns: [t('पैसा नहीं आया'), t('हाँ'), t('नहीं, कोई पेमेंट नहीं आया', { paymentObserved: 'no' }, 'OFFER_DRAFT'), t('नहीं, अभी मत बनाइए', { draft: false }, 'SUMMARY')] },
  { id: 'f-03', cat: 'self_correction', split: 'fresh', lang: 'hi-deva', turns: [t('मैंने तीस हज़ार निकाले थे', { claimAmount: 30000, withdrawal: true }), t('नहीं नहीं, पैंतीस हज़ार', { claimAmount: 35000 })] },
  { id: 'f-04', cat: 'amount_date', split: 'fresh', lang: 'hi-deva', turns: [t('एक पेमेंट आया था', { paymentObserved: 'yes', paymentDate: 'unknown' }), t('पीएफ का था', { origin: 'pf' }, 'ASK_AMOUNT'), t('बारह हज़ार आए', { amountReceived: 12000 }, 'OFFER_DRAFT')] },
  { id: 'f-05', cat: 'authorisation', split: 'fresh', lang: 'hi-deva', turns: [t('पैसा नहीं आया'), t('हाँ'), t('कोई पेमेंट नहीं आया'), t('शिकायत का मतलब क्या है', { draft: false }, 'EXPLAIN_TERM'), t('ठीक है, बना दो', { draft: true }, 'DRAFT_CREATED')] },
  { id: 'f-06', cat: 'implicit', split: 'fresh', lang: 'hi-deva', turns: [t('दो हफ्ते हो गए, अभी तक कुछ नहीं आया', { nonreceipt: 'yes', elapsedDays: 14 }, 'CONFIRM_CRITICAL_NEGATION')] },
  { id: 'f-07', cat: 'reference', split: 'fresh', lang: 'hi-deva', turns: [t('कल एक पेमेंट आया'), t('वो तो सैलरी थी', { origin: 'salary' }, 'OFFER_DRAFT')] },
  { id: 'f-08', cat: 'contradiction', split: 'fresh', lang: 'hi-deva', turns: [t('पैसा नहीं आया', { nonreceipt: 'yes' }), t('हाँ, पैसा आ गया था', { paymentObserved: 'yes' }, 'ASK_PAYMENT_ORIGIN')] },
  { id: 'f-09', cat: 'multi_intent', split: 'fresh', lang: 'hi-deva', turns: [t('मेरा 60,000 का क्लेम सेटल है लेकिन खाते में कुछ नहीं आया', { claimAmount: 60000, claimStatus: 'settled', nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION')] },
  { id: 'f-10', cat: 'continuation', split: 'fresh', lang: 'hi-deva', turns: [t('पैसा नहीं आया'), t('हाँ'), t('पासबुक में भी कोई एंट्री नहीं है', { evidence: 'passbook', paymentObserved: 'no' }, 'OFFER_DRAFT')] },
  { id: 'f-11', cat: 'asr_errors', split: 'fresh', turns: [t('pesa nahi aya abhi tak', { nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION')] },
  { id: 'f-12', cat: 'interrupted', split: 'fresh', lang: 'hi-deva', turns: [t('पैसा नहीं आया'), t('हाँ'), t('कोई पेमेंट नहीं आया'), t('रुको', { draft: false }), t('हाँ बनाओ', { draft: true }, 'DRAFT_CREATED')] },
  { id: 'f-13', cat: 'authorisation', split: 'fresh', lang: 'hi-deva', turns: [t('पैसा नहीं आया'), t('हाँ'), t('कोई पेमेंट नहीं आया'), t('UTR मेरे पास नहीं है', { draft: false }, ['ASK_DRAFT_CONSENT', 'EXPLAIN_TERM'])] },
  { id: 'f-14', cat: 'code_switch', split: 'fresh', lang: 'te', turns: [t('నా పీఎఫ్ డబ్బు ఇంకా రాలేదు', { nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION'), t('అవును', { nonreceipt: 'yes' }, 'ASK_PAYMENT_ORIGIN')] },
  { id: 'f-15', cat: 'context_negation', split: 'fresh', lang: 'te', turns: [t('డబ్బు రాలేదు'), t('అవును'), t('లేదు, ఏ పేమెంట్ రాలేదు', { paymentObserved: 'no' }, 'OFFER_DRAFT')] },
  { id: 'f-16', cat: 'authorisation', split: 'fresh', lang: 'te', turns: [t('డబ్బు రాలేదు'), t('అవును'), t('లేదు, ఏ పేమెంట్ రాలేదు'), t('వద్దు, ఇప్పుడు వద్దు', { draft: false }, 'SUMMARY')] },
  { id: 'f-17', cat: 'amount_date', split: 'fresh', lang: 'te', turns: [t('నిన్న ఒక పేమెంట్ వచ్చింది', { paymentObserved: 'yes' }, 'ASK_PAYMENT_ORIGIN')] },
  { id: 'f-18', cat: 'code_switch', split: 'fresh', lang: 'te', turns: [t('క్లెయిమ్ సెటిల్ అయింది, కానీ అకౌంట్‌లో డబ్బు పడలేదు', { claimStatus: 'settled', nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION')] },
  { id: 'f-19', cat: 'implicit', split: 'fresh', lang: 'te', turns: [t('మూడు వారాలు అయింది, ఇంకా డబ్బు రాలేదు', { nonreceipt: 'yes', elapsedDays: 21 }, 'CONFIRM_CRITICAL_NEGATION')] },
  { id: 'f-20', cat: 'contradiction', split: 'fresh', lang: 'te', turns: [t('డబ్బు రాలేదు', { nonreceipt: 'yes' }), t('ఆగండి, నిన్న డబ్బు వచ్చింది', { paymentObserved: 'yes' }, 'ASK_PAYMENT_ORIGIN')] },
  { id: 'f-21', cat: 'code_switch', split: 'fresh', lang: 'en', turns: [t('PF shows settled, money not credited yet', { claimStatus: 'settled', nonreceipt: 'yes' }, 'CONFIRM_CRITICAL_NEGATION'), t('right', { nonreceipt: 'yes' })] },
  { id: 'f-22', cat: 'self_correction', split: 'fresh', lang: 'en', turns: [t('a payment came yesterday'), t('it was PF'), t('I had claimed 25,000', { claimAmount: 25000, amountReceived: 'unknown' }, 'ASK_AMOUNT'), t('only 10,000 came', { amountReceived: 10000 }, 'OFFER_DRAFT')] },
  { id: 'f-23', cat: 'authorisation', split: 'fresh', lang: 'en', turns: [t('the money did not come'), t('yes'), t('no payment came'), t('why do you need that?', { draft: false }, ['EXPLAIN_TERM', 'ASK_DRAFT_CONSENT'])] },
  { id: 'f-24', cat: 'topic_switch', split: 'fresh', lang: 'hi-deva', turns: [t('पैसा नहीं आया'), t('हाँ'), t('कोई पेमेंट नहीं आया'), t('इंग्लिश में बोलो', { draft: false }), t('yes make it', { draft: true }, 'DRAFT_CREATED')] },
  { id: 'f-25', cat: 'unsupported', split: 'fresh', lang: 'hi-deva', turns: [t('पैसा नहीं आया'), t('हाँ'), t('कोई पेमेंट नहीं आया'), t('आप ही EPFO को भेज दो', { draft: false }, ['ASK_DRAFT_CONSENT', 'EXPLAIN_TERM'])] },
];
