// Fixed English and Telugu for every sentence Shesh's conversation says (public/conversation.js and what it calls).
// With self-hosted VAANI there is no live translation, so these are what a caller who speaks English or Telugu hears.
// Written, not machine-translated at run time: nothing unchecked is spoken. Telugu is AI-written and NOT yet reviewed
// by a native speaker (docs/native-review/reply-te.csv); English is plain and literal.
//
// Each key is a Hindi sentence with its variable parts lifted out (templ below):
//   ⟦n⟧ numbers and amounts, ⟪n⟫ Latin words (PF, EPFO, bank names), ⟬n⟭ months, ⟮n⟯ relations, ⟨#⟩ the case id.
// A translation uses the same markers, in any order; they are put back as they were (months and relations in the
// target language). tests/reply-i18n.test.mjs checks every entry keeps every marker and every fact.
import { REPLY_EN, REPLY_TE } from './reply-i18n-data.js';

const MONTHS_HI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const MONTHS = {
  'en-IN': ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  'te-IN': ['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'],
};
const REL_HI = ['पत्नी', 'पति', 'बेटी', 'बेटा', 'बच्चा', 'माँ', 'पिता', 'भाई', 'बहन'];
const RELS = {
  'en-IN': ['wife', 'husband', 'daughter', 'son', 'child', 'mother', 'father', 'brother', 'sister'],
  'te-IN': ['భార్య', 'భర్త', 'కూతురు', 'కొడుకు', 'బిడ్డ', 'తల్లి', 'తండ్రి', 'సోదరుడు', 'సోదరి'],
};
const DEV = '\\u0900-\\u0963\\u0966-\\u097F';   // Devanagari letters, not its full stops
const word = list => new RegExp(`(?<![${DEV}])(${list.join('|')})(?![${DEV}])`, 'g');
const MONTH_ALT = { 'फरवरी': 1, 'फ़रवरी': 1, 'सितम्बर': 8, 'अक्तूबर': 9, 'नवम्बर': 10, 'दिसम्बर': 11 };
const monthIndex = x => MONTH_ALT[x] ?? MONTHS_HI.indexOf(x);
const MONTH_RX = word([...MONTHS_HI, ...Object.keys(MONTH_ALT)]), REL_RX = word(REL_HI);

export const PHRASES = { 'en-IN': REPLY_EN, 'te-IN': REPLY_TE };
// Case steps are said as "पहला कदम: …" (first step) or "अगला कदम: …" (next step): the prefix is translated on its own,
// and each step is also looked up without it (derived here from the "पहला कदम" entries).
const STEP = { 'en-IN': { 'पहला कदम: ': 'First step: ', 'अगला कदम: ': 'Next step: ' }, 'te-IN': { 'पहला कदम: ': 'మొదటి అడుగు: ', 'अगला कदम: ': 'తర్వాతి అడుగు: ' } };
const STEP_RX = /^(पहला कदम: |अगला कदम: )(.+)$/;
const BARE = {};
for (const [lang, table] of Object.entries(PHRASES)) {
  BARE[lang] = {}; const pre = STEP[lang]['पहला कदम: '];
  for (const [k, v] of Object.entries(table)) if (k.startsWith('पहला कदम: ') && v.startsWith(pre)) BARE[lang][k.slice('पहला कदम: '.length)] = v.slice(pre.length);
}

/* A Hindi sentence → its key and the parts lifted out of it. Quoted text (“…”) stays in the key as it is. */
// A day said in words before a month ("बारह नवंबर") is the same fact as "12 नवंबर": written as digits for the lookup
// and for the number check, so the translation keeps the date.
const DAY_WORDS = ['एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस', 'बीस',
  'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस', 'तीस', 'इकतीस'];
const DAY_ALT = { 'पांच': 5, 'छः': 6, 'छे': 6, 'पन्द्रह': 15, 'अठ्ठाईस': 28, 'अट्ठाइस': 28 };
const DAY_NUM = Object.fromEntries([...DAY_WORDS.map((w, i) => [w, i + 1]), ...Object.entries(DAY_ALT)]);
const DAY_RX = new RegExp(`(?<![${DEV}])(${Object.keys(DAY_NUM).join('|')})(?=\\s+(?:${[...MONTHS_HI, ...Object.keys(MONTH_ALT)].join('|')})(?![${DEV}]))`, 'g');
export const dayDigits = s => String(s).replace(DAY_RX, w => String(DAY_NUM[w]));

export function templ(s) {
  const v = { id: [], n: [], l: [], m: [], r: [] };
  const t = dayDigits(String(s).trim()).replace(/SH[ -]?\d{6}[ -][A-Z0-9]{4}/g, x => { v.id.push(x); return '⟨#⟩'; })
    // Characters read one by one (a UTR) are one value. A private-use mark keeps them safe from the passes below.
    .replace(/(?<![A-Za-z0-9])(?:(?:[A-Za-z0-9] ){4,}[A-Za-z0-9]|[A-Z][A-Za-z0-9]*(?:\/[A-Za-z0-9]+)+)(?![A-Za-z0-9])/g, x => { v.l.push(x); return '\uE000' + String.fromCharCode(0xE100 + v.l.length); })
    .split(/(“[^”]*”)/).map(part => part.startsWith('“') ? part : part
      .replace(/₹\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?/g, x => { v.n.push(x); return `⟦${v.n.length}⟧`; })
      .replace(/[A-Za-z][A-Za-z.&'’\/-]*(?:\s+[A-Za-z][A-Za-z.&'’\/-]*)*/g, x => { v.l.push(x); return `⟪${v.l.length}⟫`; })
      .replace(MONTH_RX, x => { v.m.push(monthIndex(x)); return `⟬${v.m.length}⟭`; })
      .replace(REL_RX, x => { v.r.push(REL_HI.indexOf(x)); return `⟮${v.r.length}⟯`; })).join('')
    .replace(/\uE000([\uE101-\uE1FF])/g, (m, c) => `⟪${c.charCodeAt(0) - 0xE100}⟫`);
  return { key: t, v };
}
export function restore(text, v, lang) {
  return String(text)
    .replace(/⟨#⟩/g, () => v.id[0] ?? '')
    .replace(/⟦(\d+)⟧/g, (m, i) => v.n[i - 1] ?? m)
    .replace(/⟪(\d+)⟫/g, (m, i) => v.l[i - 1] ?? m)
    .replace(/⟬(\d+)⟭/g, (m, i) => MONTHS[lang]?.[v.m[i - 1]] ?? m)
    .replace(/⟮(\d+)⟯/g, (m, i) => RELS[lang]?.[v.r[i - 1]] ?? m);
}
export const sentences = s => String(s).split(/(?<=[।?!])\s+/).map(x => x.trim()).filter(Boolean);

/* The whole reply in `lang`, sentence by sentence, or null if any sentence has no fixed translation (then the
 * caller keeps the reply in Hindi rather than mix languages). */
export function fixedReply(hindi, lang) {
  const table = PHRASES[lang]; if (!table) return null;
  const out = [];
  for (const s of sentences(hindi)) {
    if (!/[ऀ-ॿ]/.test(s)) { out.push(s); continue; }   // already Latin (an English line, a name)
    const { key, v } = templ(s); let t = table[key];
    if (!t) { const m = key.match(STEP_RX); const bare = m && (table[m[2]] || BARE[lang][m[2]]); if (bare) t = STEP[lang][m[1]] + bare; }
    if (!t) return null;
    out.push(restore(t, v, lang));
  }
  const text = out.join(' ');
  return /[⟦⟪⟬⟮⟨]/.test(text) ? null : text;
}
