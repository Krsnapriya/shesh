import { fixedReply, dayDigits } from './reply-i18n.js';
// Turns on-screen text into text that sounds natural when spoken.
// Display text keeps symbols (₹48,500, “Settled”, UTR); speech gets words a person would actually say.

export const HI_0_99 = ['शून्य','एक','दो','तीन','चार','पाँच','छह','सात','आठ','नौ','दस','ग्यारह','बारह','तेरह','चौदह','पंद्रह','सोलह','सत्रह','अठारह','उन्नीस','बीस','इक्कीस','बाईस','तेईस','चौबीस','पच्चीस','छब्बीस','सत्ताईस','अट्ठाईस','उनतीस','तीस','इकतीस','बत्तीस','तैंतीस','चौंतीस','पैंतीस','छत्तीस','सैंतीस','अड़तीस','उनतालीस','चालीस','इकतालीस','बयालीस','तैंतालीस','चौवालीस','पैंतालीस','छियालीस','सैंतालीस','अड़तालीस','उनचास','पचास','इक्यावन','बावन','तिरपन','चौवन','पचपन','छप्पन','सत्तावन','अट्ठावन','उनसठ','साठ','इकसठ','बासठ','तिरसठ','चौंसठ','पैंसठ','छियासठ','सड़सठ','अड़सठ','उनहत्तर','सत्तर','इकहत्तर','बहत्तर','तिहत्तर','चौहत्तर','पचहत्तर','छिहत्तर','सतहत्तर','अठहत्तर','उन्यासी','अस्सी','इक्यासी','बयासी','तिरासी','चौरासी','पचासी','छियासी','सत्तासी','अट्ठासी','नवासी','नब्बे','इक्यानवे','बानवे','तिरानवे','चौरानवे','पचानवे','छियानवे','सत्तानवे','अट्ठानवे','निन्यानवे'];

export function hindiNumber(n){
  n = Math.floor(Number(n));
  if(!Number.isFinite(n) || n < 0) return String(n);
  if(n < 100) return HI_0_99[n];
  const parts = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  const hundred = Math.floor(n / 100); n %= 100;
  if(crore) parts.push(hindiNumber(crore), 'करोड़');
  if(lakh) parts.push(HI_0_99[lakh], 'लाख');
  if(thousand) parts.push(HI_0_99[thousand], 'हज़ार');
  if(hundred) parts.push(HI_0_99[hundred], 'सौ');
  if(n) parts.push(HI_0_99[n]);
  return parts.join(' ');
}

const ACRONYMS_HI = [
  [/\bEPFiGMS\b/g, 'ई पी एफ आई जी एम एस'],
  [/\bEPFO\b/g, 'ई पी एफ ओ'],
  [/\bUTR\b/g, 'यू टी आर'],
  [/\bOTP\b/g, 'ओ टी पी'],
  [/\bUAN\b/g, 'यू ए एन'],
  [/\bPF\b/g, 'पी एफ'],
  [/\bSMS\b/g, 'एस एम एस'],
  [/\bSettled\b/gi, 'सेटल्ड'],
  [/\bDisposed\b/gi, 'डिस्पोज़्ड'],
  [/\bclaim\b/gi, 'क्लेम'],
  [/\bUNKNOWN\b/g, 'अज्ञात'],
  [/\bstatus\b/gi, 'स्टेटस'],
];
const ACRONYMS_EN = [
  [/\bEPFiGMS\b/g, 'E P F i G M S'],
  [/\bEPFO\b/g, 'E P F O'],
  [/\bUTR\b/g, 'U T R'],
  [/\bOTP\b/g, 'O T P'],
  [/\bUAN\b/g, 'U A N'],
];

export function isMostlyEnglish(text){
  const dev = (text.match(/[ऀ-ॿ]/g) || []).length;
  const lat = (text.match(/[A-Za-z]/g) || []).length;
  return lat > 0 && dev < lat * 0.15;
}

export function toSpoken(text){
  let s = String(text || '');
  const english = isMostlyEnglish(s);
  // Amounts: ₹48,500 / Rs. 48500 / 48,500 रुपये
  s = s.replace(/(?:₹|Rs\.?\s*|INR\s*)\s?([\d,]+)(?:\.\d+)?/gi, (_, num) => {
    const n = Number(num.replace(/,/g, ''));
    return english ? `${n.toLocaleString('en-IN')} rupees` : `${hindiNumber(n)} रुपये`;
  });
  if(!english){
    // Hindi dates: drop the year from spoken dates ("10 नवंबर 2026" -> "दस नवंबर") and say numbers as words.
    s = s.replace(/(\d{1,2})\s+(जनवरी|फ़रवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर)(\s+20\d\d)?/g,
      (_, d, m) => `${hindiNumber(d)} ${m}`);
    s = s.replace(/\b\d{1,3}(?:,\d{2,3})+\b|\b\d{1,7}\b/g, m => {
      const n = Number(m.replace(/,/g, ''));
      return m.length >= 9 ? m.split('').join(' ') : hindiNumber(n);
    });
    for(const [re, rep] of ACRONYMS_HI) s = s.replace(re, rep);
  } else {
    for(const [re, rep] of ACRONYMS_EN) s = s.replace(re, rep);
  }
  return s
    .replace(/[“”"‘’'`*_#>|]/g, '')
    .replace(/\s*[\/·•]\s*/g, ', ')
    .replace(/\s*[–—]\s*/g, ', ')
    .replace(/\(([^)]*)\)/g, ', $1,')
    .replace(/([^\n।.?!:])\s*\n{2,}/g, english ? '$1. ' : '$1। ')
    .replace(/:\s*\n+/g, english ? '. ' : '। ')
    .replace(/\n+/g, ' ')
    .replace(/\s*,\s*(,\s*)+/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,।?.!])/g, '$1')
    .replace(/,+([।.?!])/g, '$1')
    .trim();
}

// Split into sentence-sized chunks so speech engines do not stall or cut off mid-paragraph.
export function speechChunks(text, max = 220){
  const sentences = String(text).match(/[^।?!.]+[।?!.]?/g) || [];
  const out = [];
  let cur = '';
  for(const raw of sentences){
    const t = raw.trim();
    if(!t) continue;
    if((cur + ' ' + t).trim().length > max && cur){ out.push(cur); cur = t; }
    else cur = (cur ? cur + ' ' : '') + t;
  }
  if(cur) out.push(cur);
  return out.length ? out : [String(text)];
}


// ---------- Output gate: facts in what Shesh SAYS must match facts in its evidence ----------
// Facts = every number (amounts, dates, IDs) in the source sentence, in any digit script, commas ignored.
const INDIC_DIGIT_BLOCKS = [0x0966, 0x09E6, 0x0A66, 0x0AE6, 0x0B66, 0x0BE6, 0x0C66, 0x0CE6, 0x0D66];
export function asciiDigits(s) {
  return String(s || '').replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯]/g,
    ch => { const cp = ch.codePointAt(0); const b = INDIC_DIGIT_BLOCKS.find(x => cp >= x && cp <= x + 9); return String(cp - b); });
}
export function extractFacts(s) { return (asciiDigits(s).match(/\d[\d,]*(?:\.\d+)?/g) || []).map(x => x.replace(/,/g, '').replace(/\.0+$/, '')).sort(); }
export function sameFacts(a, b) { return JSON.stringify(extractFacts(a)) === JSON.stringify(extractFacts(b)); }
// Lock facts before translation so the translator can't touch them: "₹48,500 … 10 नवंबर" → "⟦1⟧ … ⟦2⟧ नवंबर".
export function protectFacts(s) { const vals = []; const text = String(s).replace(/₹\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?/g, m => { vals.push(m); return `⟦${vals.length}⟧`; }); return { text, vals }; }
export function restoreFacts(s, vals) { return String(s).replace(/⟦\s*(\d+)\s*⟧/g, (m, i) => vals[Number(i) - 1] ?? m); }

// Output gate as a pure function, so every channel (web, WhatsApp, phone) speaks only fact-checked translations.
// translate: async (text, target) => translated text. phrases: checked read-back phrases keyed by locked Hindi.
export async function gateTranslate(hindi, target, translate, phrases = {}) {
  if (!target || target === 'hi-IN') return { text: hindi, lang: 'hi-IN', checked: true };
  { const { text: locked, vals } = protectFacts(hindi); const fixed = phrases[target]?.[locked]; if (fixed) return { text: restoreFacts(fixed, vals), lang: target, checked: true, reviewed: true }; }
  // Every sentence the conversation says has a fixed English and Telugu line (public/reply-i18n.js): used first, so
  // no live translation is needed (VAANI has none) and nothing unchecked is spoken.
  { const fixed = fixedReply(hindi, target); if (fixed && sameFacts(fixed, dayDigits(hindi))) return { text: fixed, lang: target, checked: true, reviewed: true, fixed: true }; }
  try {
    const t1 = await translate(hindi, target);
    if (t1 && sameFacts(t1, hindi)) return { text: t1, lang: target, checked: true };
    const { text: locked, vals } = protectFacts(hindi);
    const t2 = restoreFacts(await translate(locked, target) || '', vals);
    if (t2 && !/⟦/.test(t2) && sameFacts(t2, hindi)) return { text: t2, lang: target, checked: true, retried: true };
  } catch { /* fall through to verified Hindi */ }
  return { text: hindi, lang: 'hi-IN', checked: false, fellBack: true };
}

/* The language a transcript is written in, by its letters: Telugu, Kannada, Devanagari (Hindi), or Latin that reads
 * as English (romanised Hindi like "paisa nahi aaya" stays Hindi). null when unclear. */
export function scriptLanguage(text) {
  const t = String(text || ''); const n = re => (t.match(re) || []).length;
  const te = n(/[\u0C00-\u0C7F]/g), kn = n(/[\u0C80-\u0CFF]/g), hi = n(/[\u0900-\u097F]/g), la = n(/[A-Za-z]/g);
  const top = Math.max(te, kn, hi, la); if (!top) return null;
  if (top === te) return 'te-IN'; if (top === kn) return 'kn-IN'; if (top === hi) return 'hi-IN';
  const words = t.toLowerCase().match(/[a-z']+/g) || [];
  const hinglish = words.filter(w => /^(nahi|nahin|nhi|hai|hain|tha|thi|aaya|aaye|aayi|paisa|paise|mera|meri|mere|ka|ki|ke|ko|kya|haan|ji|abhi|tak|kal|bhi|par|aur|gaya|gayi|hua|kuch|pata|bolo|karo|kar|raha|rahi)$/.test(w)).length;
  return hinglish * 4 >= words.length ? 'hi-IN' : 'en-IN';
}
