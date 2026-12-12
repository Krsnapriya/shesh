// Text for DhVaani. Found by speaking Shesh's lines with DhVaani and recognising them with the SraVaani fine-tune:
// DhVaani does not voice Latin letters ("पता नहीं PF था" came back as "पता नहीं था"; with "पी एफ" it came back right)
// and reads digits as noise (found in shesh-portals). So before the voice model, every Latin letter and digit is
// spelled in the line's own script, and rupee amounts become words. Hindi first goes through Shesh's own toSpoken.
// Telugu/Kannada/English number words are from shesh-portals public/numbers.js (tested there by parsing them back).
import { toSpoken } from '../public/speech-text.js';

const TE_UNITS = ['', 'ఒకటి', 'రెండు', 'మూడు', 'నాలుగు', 'ఐదు', 'ఆరు', 'ఏడు', 'ఎనిమిది', 'తొమ్మిది', 'పది', 'పదకొండు', 'పన్నెండు', 'పదమూడు', 'పద్నాలుగు', 'పదిహేను', 'పదహారు', 'పదిహేడు', 'పద్దెనిమిది', 'పందొమ్మిది'];
const TE_TENS = ['', '', 'ఇరవై', 'ముప్పై', 'నలభై', 'యాభై', 'అరవై', 'డెబ్బై', 'ఎనభై', 'తొంభై'];
const KN_UNITS = ['', 'ಒಂದು', 'ಎರಡು', 'ಮೂರು', 'ನಾಲ್ಕು', 'ಐದು', 'ಆರು', 'ಏಳು', 'ಎಂಟು', 'ಒಂಬತ್ತು', 'ಹತ್ತು', 'ಹನ್ನೊಂದು', 'ಹನ್ನೆರಡು', 'ಹದಿಮೂರು', 'ಹದಿನಾಲ್ಕು', 'ಹದಿನೈದು', 'ಹದಿನಾರು', 'ಹದಿನೇಳು', 'ಹದಿನೆಂಟು', 'ಹತ್ತೊಂಬತ್ತು'];
const KN_TEN_WORD = ['', '', 'ಇಪ್ಪತ್ತು', 'ಮೂವತ್ತು', 'ನಲವತ್ತು', 'ಐವತ್ತು', 'ಅರವತ್ತು', 'ಎಪ್ಪತ್ತು', 'ಎಂಬತ್ತು', 'ತೊಂಬತ್ತು'];
const KN_JOIN = ['', 'ತೊಂದು', 'ತೆರಡು', 'ತಮೂರು', 'ತನಾಲ್ಕು', 'ತೈದು', 'ತಾರು', 'ತೇಳು', 'ತೆಂಟು', 'ತೊಂಬತ್ತು'];
const EN_UNITS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function below100(n, lang) {
  if (lang === 'te-IN') return n < 20 ? TE_UNITS[n] : [TE_TENS[Math.floor(n / 10)], TE_UNITS[n % 10]].filter(Boolean).join(' ');
  if (lang === 'kn-IN') return n < 20 ? KN_UNITS[n] : n % 10 ? KN_TEN_WORD[Math.floor(n / 10)].slice(0, -2) + KN_JOIN[n % 10] : KN_TEN_WORD[n / 10];
  return n < 20 ? EN_UNITS[n] : [EN_TENS[Math.floor(n / 10)], EN_UNITS[n % 10]].filter(Boolean).join(' ');
}
const SCALE = { 'te-IN': ['కోట్ల', 'లక్షల', 'వేల', 'వందల', 'రూపాయలు'], 'kn-IN': ['ಕೋಟಿ', 'ಲಕ್ಷ', 'ಸಾವಿರ', 'ನೂರು', 'ರೂಪಾಯಿ'], 'en-IN': ['crore', 'lakh', 'thousand', 'hundred', 'rupees'] };
export function spokenAmount(value, lang) {
  const n = Math.round(Number(value)); if (!Number.isFinite(n) || n <= 0 || n >= 1e9 || !SCALE[lang]) return null;
  const [cr, lk, th, hu, cur] = SCALE[lang], parts = [], TE_ONE = ['కోటి', 'లక్ష', 'వెయ్యి', 'వంద'];
  [[Math.floor(n / 1e7), cr], [Math.floor(n / 1e5) % 100, lk], [Math.floor(n / 1e3) % 100, th], [Math.floor(n / 100) % 10, hu]]
    .forEach(([g, w], i) => { if (!g) return; if (lang === 'te-IN' && g === 1) parts.push(TE_ONE[i]); else parts.push(below100(g, lang), w); });
  if (n % 100) parts.push(below100(n % 100, lang));
  return parts.join(' ') + ' ' + cur;
}

const LETTERS = {
  'hi-IN': 'ए बी सी डी ई एफ जी एच आई जे के एल एम एन ओ पी क्यू आर एस टी यू वी डब्ल्यू एक्स वाई ज़ेड',
  'te-IN': 'ఏ బీ సీ డీ ఈ ఎఫ్ జీ హెచ్ ఐ జే కే ఎల్ ఎమ్ ఎన్ ఓ పీ క్యూ ఆర్ ఎస్ టీ యూ వీ డబ్ల్యూ ఎక్స్ వై జెడ్',
  'kn-IN': 'ಎ ಬಿ ಸಿ ಡಿ ಇ ಎಫ್ ಜಿ ಎಚ್ ಐ ಜೆ ಕೆ ಎಲ್ ಎಮ್ ಎನ್ ಒ ಪಿ ಕ್ಯೂ ಆರ್ ಎಸ್ ಟಿ ಯು ವಿ ಡಬ್ಲ್ಯು ಎಕ್ಸ್ ವೈ ಜೆಡ್',
};
const ZERO = { 'hi-IN': 'शून्य', 'te-IN': 'సున్నా', 'kn-IN': 'ಸೊನ್ನೆ', 'en-IN': 'zero' };
const HI_DIGITS = ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ'];
const digitWord = (c, lang) => c === '0' ? ZERO[lang] : lang === 'hi-IN' ? HI_DIGITS[+c] : below100(+c, lang);

// English words Shesh says inside Hindi/Telugu lines: merged-bank names (public/diagnose.js), EPFO claim statuses
// (public/meaninglock.js) and Twilio. DhVaani drops Latin words, so they are spelled as people say them.
// [Hindi, Telugu]; Kannada uses the Telugu spelling moved to Kannada letters.
export const SPOKEN_WORDS = Object.freeze({
  twilio: ['ट्विलियो', 'ట్విలియో'], exotel: ['एक्सोटेल', 'ఎక్సోటెల్'], bank: ['बैंक', 'బ్యాంక్'], of: ['ऑफ़', 'ఆఫ్'], and: ['एंड', 'అండ్'], india: ['इंडिया', 'ఇండియా'],
  indian: ['इंडियन', 'ఇండియన్'], union: ['यूनियन', 'యూనియన్'], canara: ['केनरा', 'కెనరా'], punjab: ['पंजाब', 'పంజాబ్'],
  national: ['नेशनल', 'నేషనల్'], baroda: ['बड़ौदा', 'బరోడా'], state: ['स्टेट', 'స్టేట్'], syndicate: ['सिंडिकेट', 'సిండికేట్'],
  andhra: ['आंध्रा', 'ఆంధ్రా'], corporation: ['कॉर्पोरेशन', 'కార్పొరేషన్'], allahabad: ['इलाहाबाद', 'అలహాబాద్'],
  oriental: ['ओरिएंटल', 'ఓరియంటల్'], commerce: ['कॉमर्स', 'కామర్స్'], united: ['यूनाइटेड', 'యునైటెడ్'], dena: ['देना', 'దేనా'],
  vijaya: ['विजया', 'విజయా'], bikaner: ['बीकानेर', 'బికనీర్'], jaipur: ['जयपुर', 'జైపూర్'], hyderabad: ['हैदराबाद', 'హైదరాబాద్'],
  mysore: ['मैसूर', 'మైసూర్'], patiala: ['पटियाला', 'పటియాలా'], travancore: ['त्रावणकोर', 'ట్రావెన్‌కోర్'],
  bharatiya: ['भारतीय', 'భారతీయ'], mahila: ['महिला', 'మహిళా'], lakshmi: ['लक्ष्मी', 'లక్ష్మీ'], vilas: ['विलास', 'విలాస్'],
  settled: ['सेटल्ड', 'సెటిల్డ్'], but: ['बट', 'బట్'], returned: ['रिटर्न्ड', 'రిటర్న్‌డ్'], rejected: ['रिजेक्टेड', 'రిజెక్టెడ్'],
  pending: ['पेंडिंग', 'పెండింగ్'], at: ['ऐट', 'ఎట్'], field: ['फ़ील्ड', 'ఫీల్డ్'], office: ['ऑफ़िस', 'ఆఫీస్'], under: ['अंडर', 'అండర్'],
  process: ['प्रोसेस', 'ప్రాసెస్'], in: ['इन', 'ఇన్'], approved: ['अप्रूव्ड', 'అప్రూవ్డ్'], claim: ['क्लेम', 'క్లెయిమ్'],
  received: ['रिसीव्ड', 'రిసీవ్డ్'],
});
const TE_TO_KN = w => [...w].map(c => { const o = c.codePointAt(0); return o >= 0x0C00 && o < 0x0C80 ? String.fromCodePoint(o + 0x80) : c; }).join('');
const spokenWord = (w, lang) => { const e = SPOKEN_WORDS[w.toLowerCase()]; if (!e) return null; return lang === 'hi-IN' ? e[0] : lang === 'te-IN' ? e[1] : lang === 'kn-IN' ? TE_TO_KN(e[1]) : null; };

export function forVaaniVoice(text, lang) {
  let t = String(text ?? '');
  if (lang === 'en-IN') return t.replace(/(?:₹\s*|\brs\.?\s*)([0-9]{1,3}(?:,[0-9]{2})*,[0-9]{3}|[0-9]+)/gi, (m, d) => spokenAmount(Number(d.replace(/,/g, '')), 'en-IN') ?? m);
  if (lang === 'hi-IN') t = toSpoken(t);
  else t = t.replace(/(?:₹\s*|\brs\.?\s*|\binr\s*)([0-9]{1,3}(?:,[0-9]{2})*,[0-9]{3}|[0-9]+)(?:\.[0-9]+)?/gi, (m, d) => spokenAmount(Number(d.replace(/,/g, '')), lang) ?? m);
  const names = (LETTERS[lang] || LETTERS['hi-IN']).split(' ');
  return t
    .replace(/[A-Za-z]+/g, w => spokenWord(w, lang) ?? (/^[A-Z]{1,6}$/.test(w) || w.length === 1 ? [...w.toUpperCase()].map(c => names[c.charCodeAt(0) - 65]).join(' ') : w))
    .replace(/\d/g, c => ' ' + digitWord(c, lang) + ' ').replace(/ {2,}/g, ' ').replace(/ ([।.,?!])/g, '$1').trim();
}
