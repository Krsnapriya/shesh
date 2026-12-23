/* Contextual interpretation: the facts a person volunteers, read in the context of what Shesh just asked.
 * Pure and dependency-light. It never decides an action: MeaningLock (meaninglock.js) and the phase planner do.
 * Every fact keeps its source ('user_reported' here; a document's fields stay on state.document and are never overwritten),
 * the turn it was said in, and its history when corrected. Nothing is inferred: an amount, a date or a status is
 * recorded only when the person said it. Telugu, romanised Telugu and Kannada patterns are not native-reviewed.
 */
const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[।!?.:;]+/g, ' ').replace(/\s+/g, ' ').trim();

// Claim status words. Only a few statuses change what Shesh does; anything else is not recorded.
const STATUS = [
  ['rejected', /\breject(?:ed|\s*ho\s*gaya|\s*hua)?\b|रिजेक्ट|अस्वीकार|రిజెక్ట్|ತಿರಸ್ಕ|ರಿಜೆಕ್ಟ್/i],
  ['returned', /\breturn(?:ed)?\b|wapas\s*aa?\s*gaya|वापस\s*आ\s*गया|లౌట్|రిటర్న్/i],
  ['settled', /\bsettle(?:d|ment)?\b|\bsettle\s*ho\s*gaya\b|सेटल|सेटेल|సెటిల్|ಸೆಟಲ್|ಸೆಟಲ್ಡ್|settle\s*ayy?indi/i],
  ['pending', /\bpending\b|\bunder\s*process\b|\bin\s*process\b|पेंडिंग|पेन्डिंग|పెండింగ్|ಬಾಕಿ/i],
];
// "Maine PF nikala tha", "I withdrew", "claim kiya", "apply kiya": the person made a withdrawal claim.
const WITHDRAWAL = /\bnikal(?:a|e|i|wa|wana)\b|निकाल|\bwithdr[ae]w|\bwithdrawal\b|\bclaim\s*(?:kiya|kia|daala|dala|dala\s*tha|submit|lagaya|filed|made|put)\b|\bapply\s*(?:kiya|kia)\b|\bapplied\b|क्लेम\s*(?:किया|डाला|लगाया)|అప్లై\s*చేశా|విత్‌?డ్రా/i;
// Words that make a figure the CLAIM amount rather than the amount received.
const CLAIM_CUE = /\bnikal(?:a|e|i)\b|निकाल|\bwithdr[ae]w|\bclaim(?:ed)?\b|क्लेम|\bapply\b|\bapplied\b|\bka\s*claim\b|\bsettle(?:d|ment)?\b|सेटल|క్లెయిమ్/i;
const RECEIVED_CUE = /\baa?ye\b|\baaya\b|\baayi\b|aa\s*gay|\bmil(?:a|e|i)\b|mil\s*gay|\breceived\b|\bgot\b|\bcame\b|\bcredit(?:ed)?\b|आए|आये|आया|मिल|వచ్చ|ಬಂತು|ಬಂದಿದೆ/i;
const EVIDENCE = [
  ['bank_statement', /bank\s*statement|statement|बैंक\s*स्टेटमेंट|स्टेटमेंट|స్టేట్‌?మెంట్|ಸ್ಟೇಟ್ಮೆಂಟ್/i],
  ['passbook', /passbook|पासबुक|పాస్‌?బుక్|ಪಾಸ್‌?ಬುಕ್/i],
  ['bank_sms', /\bsms\b|bank\s*(?:ka\s*)?message|बैंक\s*(?:का\s*)?मैसेज|ఎస్ఎంఎస్/i],
];
const NUM_WORD = { ek: 1, one: 1, a: 1, an: 1, do: 2, two: 2, teen: 3, tin: 3, three: 3, char: 4, chaar: 4, four: 4, paanch: 5, panch: 5, five: 5, chhe: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8, nau: 9, nine: 9, das: 10, dus: 10, ten: 10, pandrah: 15, fifteen: 15, bees: 20, twenty: 20, 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाँच': 5, 'पांच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'दस': 10, 'ఒక': 1, 'ఒకటి': 1, 'రెండు': 2, 'మూడు': 3, 'నాలుగు': 4, 'ఐదు': 5, 'పది': 10, 'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಹತ್ತು': 10 };
const UNIT_DAYS = [[/^(?:din|dino|days?|दिन|రోజులు|రోజు|ದಿನ)/i, 1], [/^(?:hafte|hafta|haftey|weeks?|हफ्ते|हफ़्ते|हफ्ता|వారాలు|వారం|ವಾರ)/i, 7], [/^(?:mahine|mahina|months?|महीने|महीना|నెలలు|నెల|ತಿಂಗಳ)/i, 30]];
// "teen hafte ho gaye", "two months", "10 din se": how long the person has waited.
export function elapsedDays(raw) {
  const w = norm(raw).split(' ');
  for (let i = 0; i < w.length - 1; i++) {
    const n = /^\d{1,3}$/.test(w[i]) ? Number(w[i]) : NUM_WORD[w[i]];
    if (!n) continue;
    const u = UNIT_DAYS.find(([rx]) => rx.test(w[i + 1]));
    if (u) return n * u[1];
  }
  return null;
}
export function claimStatusSaid(raw) {
  const t = norm(raw);
  for (const [k, rx] of STATUS) if (rx.test(t)) {
    // "not settled" / "settle nahi hua": a negated status is not recorded.
    if (new RegExp(`(?:not|nahi|nahin|नहीं)\\s+(?:\\S+\\s+){0,1}(?:${rx.source})|(?:${rx.source})\\s+(?:ho\\s+)?(?:nahi|nahin|नहीं)\\s*(?:hua|hai|हुआ|है)|(?:${rx.source})\\s*(?:కాలేదు|ಆಗಿಲ್ಲ)`, 'i').test(t)) return null;
    return k;
  }
  return null;
}
export const withdrawalSaid = raw => WITHDRAWAL.test(norm(raw));
export const evidenceSaid = raw => { const t = norm(raw); const hit = EVIDENCE.find(([, rx]) => rx.test(t)); return hit ? hit[0] : null; };
export const claimCue = raw => CLAIM_CUE.test(norm(raw));
export const receivedCue = raw => RECEIVED_CUE.test(norm(raw));
// Only when the corrected thing is clearly the last fact recorded: "nahi, 45,000 the" right after a claim amount.
export const correctionLead = raw => /^(?:nahi|nahin|nhi|no|नहीं|नही|sorry|i\s*mean|matlab|actually|ruko|wait|కాదు|ಇಲ್ಲ)(?=[\s,]|$)/i.test(norm(raw));

// Record (or correct) one fact. History is kept; a document field is never overwritten.
export function setFact(state, slot, value, turn, how = 'said') {
  state.facts ||= {};
  const old = state.facts[slot];
  if (old && old.value === value) return false;
  state.facts[slot] = { value, source: 'user_reported', turn, how, history: old ? [...(old.history || []), { value: old.value, turn: old.turn }] : [] };
  if (old && how !== 'correction') state.facts[slot].contradicts = old.value; // a change without a correction word is flagged
  state.lastSlot = slot;
  return true;
}
