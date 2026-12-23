/* From a real stumble to a permanent safeguard.
 * 1. A team member marks a reviewer finding "real problem" or "false alarm" (verdicts are stored, never published).
 * 2. For a real problem, suggestDraft() proposes a MADE-UP conversation of the same shape: each caller line is replaced
 *    by a team-written line that Shesh's rules read the same way, so no caller's words are reused. The team member
 *    rewrites the line where Shesh stumbled and sets what Shesh SHOULD do on each turn.
 * 3. checkDraft() refuses a draft that copies the caller (any 4 words in a row, or a whole line of 3+ words) or holds
 *    long numbers. replay() shows what Shesh does with the draft today.
 * 4. Approved drafts are pulled into eval/regressions.json (tools/pull-regressions.mjs), where the deploy gate runs them
 *    strictly: once fixed, any change that breaks one again is not deployed.
 */
import { createHash } from 'node:crypto';
import * as C from '../public/conversation.js';
import * as M from '../public/meaninglock.js';

export const ACTIONS = ['ASK_AGAIN', 'ASK_AMOUNT', 'ASK_DRAFT_CONSENT', 'ASK_PAYMENT_ORIGIN', 'ASK_PROBLEM', 'CONFIRM_CRITICAL_NEGATION', 'CONFIRM_FULL_RECEIPT',
  'CONFIRM_MODEL_READING', 'DRAFT_CREATED', 'EXPLAIN_TERM', 'OFFER_DRAFT', 'REPEAT', 'RETRY', 'SUMMARY', 'SWITCH_LANGUAGE'];
export const CATS = ['context_affirmation', 'context_negation', 'reference', 'implicit', 'continuation', 'topic_switch', 'self_correction', 'contradiction',
  'interrupted', 'code_switch', 'asr_errors', 'multi_intent', 'amount_date', 'authorisation', 'unsupported'];
export const findingId = f => createHash('sha256').update(`${f.source}|${f.id}|${f.kind}`).digest('hex').slice(0, 16);

const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[।!?.,:;"“”'’()]+/g, ' ').replace(/\s+/g, ' ').trim();
const lang = s => /[\u0c00-\u0c7f]/.test(s) ? 'te' : /[\u0900-\u097f]/.test(s) ? 'deva' : /\b(the|money|not|yes|no|came|my|is)\b/i.test(s) ? 'en' : 'hi';

// Team-written lines by how Shesh's rules read them. Fictional; amounts are round and made up.
const BANK = {
  nonreceipt: { hi: 'claim settle dikh raha hai par khate mein kuch nahi aaya', deva: 'क्लेम सेटल दिख रहा है पर खाते में कुछ नहीं आया', te: 'క్లెయిమ్ సెటిల్ అయింది కానీ ఖాతాలో ఏమీ రాలేదు', en: 'it says settled but nothing reached my account' },
  yes: { hi: 'haan ji', deva: 'हाँ जी', te: 'అవును', en: 'yes' },
  no: { hi: 'nahi ji', deva: 'नहीं जी', te: 'లేదు', en: 'no' },
  payment_observed: { hi: 'ek payment aaya tha', deva: 'एक पेमेंट आया था', te: 'ఒక పేమెంట్ వచ్చింది', en: 'some payment did come' },
  pf: { hi: 'woh PF ka hi tha', deva: 'वो पीएफ का ही था', te: 'అది పీఎఫ్ దే', en: 'it was the PF money' },
  salary: { hi: 'woh to tankhwah thi', deva: 'वो तो तनख्वाह थी', te: 'అది జీతం', en: 'that was my salary' },
  amount: { hi: 'athaarah hazaar aaye', deva: 'अठारह हज़ार आए', te: 'పద్దెనిమిది వేలు వచ్చాయి', en: 'eighteen thousand came' },
  claim_amount: { hi: 'maine chaalis hazaar ka claim kiya tha', deva: 'मैंने चालीस हज़ार का क्लेम किया था', te: 'నేను నలభై వేలకు క్లెయిమ్ చేశాను', en: 'I had claimed forty thousand' },
  question: { hi: 'iska matlab kya hota hai', deva: 'इसका मतलब क्या होता है', te: 'దీని అర్థం ఏమిటి', en: 'what does that mean' },
  draft_request: { hi: 'theek hai, bana dijiye', deva: 'ठीक है, बना दीजिए', te: 'సరే, తయారు చేయండి', en: 'okay, please make it' },
  stop: { hi: 'bas, rehne dijiye', deva: 'बस, रहने दीजिए', te: 'చాలు, వదిలేయండి', en: 'stop here please' },
};
const bankFor = (kind, l) => (BANK[kind] || BANK[{ ambiguous_no: 'no', nonreceipt_unconfirmed: 'nonreceipt', correct_nonreceipt: 'nonreceipt', correct_origin: 'pf', statement: 'yes' }[kind]] || null)?.[l] || '';

export function project(conv) {
  const s = conv.session, w = s.worker || {}, f = s.facts || {}, val = x => (x && typeof x === 'object' && 'value' in x ? x.value : x);
  return { phase: s.phase, nonreceipt: w.nonreceipt, paymentObserved: w.paymentObserved, origin: w.origin, amountReceived: w.amountReceived,
    claimAmount: val(f.claimAmount) ?? null, draft: !!s.draft, final: s.final };
}
/** What Shesh does with these caller lines today (rules only, same path as /api/turn). */
export async function replay(lines, today = '2026-12-23') {
  let conv = C.newConversation({ lang: 'hi', today }); const out = [];
  for (const u of lines) {
    const before = conv.session.phase;
    const o = await C.turn(conv, u); conv = o.conv;
    out.push({ u, phaseBefore: before, action: o.effects.filter(e => e.type === 'state').map(e => e.receipt.action).pop() || null, reply: o.replies.join(' ').slice(0, 300), facts: project(conv) });
  }
  return out;
}

/** A made-up draft of the same shape. `turns`: [{who, text?, action?, phase?}] from the reviewer; `at`: the finding's turn. */
export async function suggestDraft(turns = [], at = -1) {
  const callerIdx = turns.map((t, i) => (t.who === 'caller' ? i : -1)).filter(i => i >= 0);
  const lastBefore = callerIdx.filter(i => i <= Math.max(at, 0)).pop() ?? callerIdx.at(-1);
  const lines = []; let conv = C.newConversation({ lang: 'hi' });
  for (const i of callerIdx) {
    const said = turns[i].text || '', next = turns.slice(i + 1).find(t => t.who === 'shesh');
    let kind = null;
    if (said) { kind = M.classifyUtterance(said, conv.session.phase, conv.session).kind; conv = (await C.turn(conv, said)).conv; }
    lines.push({ text: said ? bankFor(kind, lang(said)) : '', readAs: kind, stumble: i === lastBefore, sheshThen: next?.action || null });
    if (i === lastBefore) break;
  }
  return lines;
}

const grams = (s, n = 4) => { const w = norm(s).split(' ').filter(Boolean); const g = []; for (let i = 0; i + n <= w.length; i++) g.push(w.slice(i, i + n).join(' ')); return g; };
/** Refuses drafts that reuse the caller's words or carry identifiers. `original`: the caller's lines (never stored with the test). */
export function checkDraft(draft, original = []) {
  const errs = [];
  const turns = Array.isArray(draft?.turns) ? draft.turns : [];
  if (!turns.length || turns.length > 10) errs.push('A test needs 1 to 10 caller lines.');
  if (draft && !CATS.includes(draft.cat)) errs.push('Pick a category.');
  const orig = original.map(norm).filter(Boolean), origGrams = new Set(original.flatMap(s => grams(s)));
  turns.forEach((t, i) => {
    const u = String(t?.u || '').trim();
    if (!u || u.length > 200) errs.push(`Line ${i + 1}: write 1 to 200 characters.`);
    if (/\d{6,}|\d[\d\s-]{9,}\d/.test(u)) errs.push(`Line ${i + 1}: no long numbers (phone, UAN, account). Use round made-up amounts.`);
    if (grams(u).some(g => origGrams.has(g)) || (norm(u).split(' ').length >= 3 && orig.includes(norm(u)))) errs.push(`Line ${i + 1}: this repeats the caller's words. Write a made-up line that means the same.`);
    if (t?.a != null && !(Array.isArray(t.a) ? t.a : [t.a]).every(a => ACTIONS.includes(a))) errs.push(`Line ${i + 1}: unknown action.`);
  });
  if (!turns.some(t => t?.a || t?.noDraft)) errs.push('Set what Shesh should do on at least one line.');
  return errs;
}
/** The stored test: synthetic words + expectations only. */
export const toTest = (draft, by, fid) => ({ id: 'r-' + createHash('sha256').update(JSON.stringify(draft.turns) + fid).digest('hex').slice(0, 8), cat: draft.cat, split: 'regression', strict: true,
  from: { kind: draft.kind || null, fid }, by, at: new Date().toISOString(),
  turns: draft.turns.map(t => ({ u: String(t.u).trim(), e: t.noDraft ? { draft: false } : {}, ...(t.a ? { a: t.a } : {}) })) });
