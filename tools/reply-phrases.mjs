// Lists every sentence the conversation can say (random walks over a wide vocabulary, from the Breaker's corpus,
// the personas and off-script lines) and reports any without a fixed English or Telugu line in public/reply-i18n-data.js.
//   node tools/reply-phrases.mjs [walks=6000] [--json]     exit code 1 if anything is missing
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const R = new URL('../public/', import.meta.url);
const { templ, sentences, PHRASES, fixedReply } = await import(new URL('reply-i18n.js', R));
const C = await import(new URL('conversation.js', R));
const { SAMPLE_READS } = await import(new URL('fixture.js', R));
const { PERSONAS, personaAnswer } = await import(new URL('personas.js', R));

export const OFF_SCRIPT = [
  'My PF claim says settled but I did not get any money', 'I got a payment yesterday', 'yes', 'no', "I don't know", 'yes make the complaint', 'still waiting for my PF amount',
  'OTP is not coming', 'I forgot my UAN', 'my PF claim was rejected', 'in English please', 'read it out', 'make it short', 'change it', 'repeat', 'forty eight thousand five hundred', 'ten thousand', 'nothing came',
  'मेरा पीएफ का पैसा तीन महीने से अटका है', 'हाँ', 'नहीं', 'पता नहीं', 'सुनाओ', 'दोबारा सुनाओ', 'अंग्रेज़ी में बोलो', 'छोटा करो', 'बदलो', 'पर्चा', 'नॉमिनी कैसे बदलें', 'e-nomination karna hai',
  'पत्नी और दो बेटियाँ', 'माँ और भाई', 'पत्नी', 'बेटी', 'पति', 'माँ', 'पिता', 'बेटा', 'हाँ 18 से कम', 'मैं शादीशुदा हूँ', 'wife and two daughters', 'mother and brother',
  'అవును', 'కాదు', 'తెలియదు', 'నా పీఎఫ్ డబ్బులు ఇంకా రాలేదు', 'పది వేలు', 'వినిపించండి', 'మార్చండి', 'షీట్', 'భార్య, ఇద్దరు కూతుళ్లు',
  'OTP nahi aata', 'UAN nahi pata', 'password bhool gaya', 'UAN activate kaise kare', 'do UAN hai', 'aadhaar link nahi', 'passbook nahi dikh raha', 'madad kahan milegi', 'kaun bharega',
  'pension ka paisa nahi aaya', 'Syndicate Bank', 'State Bank of India', 'Andhra Bank', 'Canara Bank', 'Vijaya Bank', 'HDFC Bank', 'सिंडिकेट बैंक', 'आंध्रा बैंक',
  'Ramesh Kumar Yadav', 'R K Yadav', 'Ramesh Yadav', 'रमेश कुमार यादव', 'Suresh Sharma', 'Lakshmi P', 'Lakshmi Prasanna', 'लक्ष्मी पी',
  'पिताजी की मौत हो गई', 'father died', 'पति की मृत्यु हो गई, PF कैसे मिलेगा', '14470 ne bola payment wapas aa gaya', 'payment wapas aa gaya', 'paisa laut gaya', 'account band ho gaya', 'bank details galat thi', 'khata badal gaya',
  'UTR mil gaya', 'UTR SBIN0012345', 'stop', 'band karo', '48500 aaye', 'poora paisa aa gaya', 'aadha paisa aaya', '10000', 'दस हज़ार', 'kam paisa aaya', 'TDS kata', 'HR ko message', 'helper ko bhejo', 'copy karo', 'RTI', 'reminder',
  'papa ki death ke baad claim settled hua par paisa nahi aaya', 'my father died, the claim is settled but the money did not come', 'మా నాన్న చనిపోయారు, క్లెయిమ్ సెటిల్ అయింది కానీ డబ్బు రాలేదు',
  'ghar mein PF member ki death ho gayi, PF kaise milega', 'a PF member in my family died, how do I get the PF', 'mujhe PF mein nominee jodna hai', 'I want to add a nominee in PF',
  'OTP nahi aata', 'OTP is not coming', 'UAN nahi pata', 'madad kahan milegi', 'haan', 'nahi', 'yes', 'no', 'patni aur do bachche', 'wife and two children', 'haan barabar', 'nahi koi nabalig nahi',
  'aage kya karun', 'what should I do next', 'file kar diya, number EPFIGMS/E/2026/0012345', 'I filed it, number EPFIGMS/E/2026/0012345', 'UTR mila N326261234567890', 'I got the UTR N326261234567890',
  'where can I get help', 'send the link to my helper', 'share', '14470 said the payment came back', 'message HR', 'skip', 'parcha', 'sheet', 'what now', 'rti banao',
];
export function vocabulary() {
  const core = readFileSync(fileURLToPath(new URL('breaker-core.js', R)), 'utf8'); const v = new Set(OFF_SCRIPT);
  for (const m of core.matchAll(/(?:said|other|dropped): \[([^\]]*)\]/g)) for (const s of m[1].matchAll(/'([^']+)'/g)) v.add(s[1]);
  for (const m of core.matchAll(/clean: '([^']+)'/g)) v.add(m[1]);
  for (const p of Object.values(PERSONAS)) for (const a of Object.values(p.answers || {})) if (typeof a === 'string') v.add(a);
  return [...v];
}
/* Every reply sentence template reached in `walks` random conversations (deterministic for a seed). */
export async function reachable(walks = 6000, seed = 7) {
  const V = vocabulary(), seen = new Map();
  const add = txt => { for (const x of sentences(txt)) { if (!/[ऀ-ॿ]/.test(x)) continue; const { key } = templ(x); if (!seen.has(key)) seen.set(key, x); } };
  let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; const pick = a => a[Math.floor(rnd() * a.length)];
  const starts = [null, c => C.startDocument(c, { ...SAMPLE_READS.document, source: 'sample' }), c => C.addStatement(c, SAMPLE_READS.passbook1.transactions),
    c => C.addLedger(c, SAMPLE_READS.epfo.payouts, SAMPLE_READS.passbook2.transactions), c => C.addStatement(c, SAMPLE_READS.passbook2.transactions)];
  for (let w = 0; w < walks; w++) {
    let conv = C.newConversation({ today: '2026-11-20', lang: 'auto' }); const st = starts[w % starts.length];
    if (st) { const o = st(conv); conv = o.conv; add(o.replies.join(' ')); }
    for (let t = 0; t < 18; t++) {
      const said = w % 6 === 0 ? personaAnswer(pick(Object.values(PERSONAS)), conv) : pick(V);
      const o = await C.turn(conv, said, { understand: async () => null });
      conv = o.conv; if (!o.effects?.some(e => e.type === 'read_draft')) add(o.replies.filter(Boolean).join(' '));
    }
  }
  return seen;
}
// Letters (drafts) are read in the language the person chose for the letter, not translated sentence by sentence.
const LETTER = /^विषय:|^कृपया भुगतान आरंभ|^यह राशि अभी तक मेरे बैंक/;
export async function missing(walks, seed) {
  const seen = await reachable(walks, seed); const out = [];
  for (const [key, example] of seen) { if (LETTER.test(key)) continue; for (const l of Object.keys(PHRASES)) if (!fixedReply(example, l)) out.push({ lang: l, key, example }); }
  return { total: seen.size, missing: out };
}
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const walks = Number(process.argv[2]) || 6000;
  const r = await missing(walks, Number(process.argv[3]) || 7);
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 1));
  else { console.log(`${r.total} sentence templates reached in ${walks} walks; ${r.missing.length} translations missing`); for (const m of r.missing) console.log(m.lang, '|', m.key, '|', m.example); }
  process.exit(r.missing.length ? 1 : 0);
}
