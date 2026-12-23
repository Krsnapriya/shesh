/* Phone calls to Indian numbers through a Sarvam voice agent (Sarvam Samvaad), on a number rented from Sarvam.
 *
 * Sarvam runs the call: its own speech recognition, language model and voice. Our server cannot dictate the words it
 * says, so the agent is set up (docs/CALLS.md) to call one HTTPS tool, `shesh_turn`, on every caller turn and say its
 * `say` field word for word. That tool is this file: Shesh's rules decide every reply, exactly as on the web.
 * What this cannot guarantee: that Sarvam's model speaks the text verbatim. Every reply Shesh decided is kept in the
 * call's log (`said`), so a call can be checked afterwards against what the agent actually said (Sarvam's transcript).
 *
 * Keyed by Sarvam's Interaction ID (hashed by the store), kept 2 hours. No phone number reaches this file.
 */
import { timingSafeEqual, createHash } from 'node:crypto';
import { newConversation, turn, sanitize } from '../public/conversation.js';
import { classifyUtterance, PHASES } from '../public/meaninglock.js';
import { gateTranslate, scriptLanguage } from '../public/speech-text.js';
import { READBACK_PHRASES } from '../public/readback-i18n.js';
import * as store from './store.mjs';
import { issueOf } from '../public/resolution.js';
import { caseSheet, sheetText } from '../public/helpsheet.js';

// A call's record (caller's words after consent, Shesh's replies, the draft) is kept CALL_DAYS (default 90) days so the help desk can follow
// up; the start line says so and "मेरा डेटा हटाओ" erases it. A dropped call can be resumed by the same caller for 48 h.
const CALL_DAYS = Number(process.env.CALL_TRANSCRIPT_DAYS || 90);
const TTL = CALL_DAYS * 86400;
const RESUME_SEC = 48 * 3600;
const LIVE_MS = 90 * 1000;
const MAX_TURNS = 60;

export const sarvamAgentInfo = () => ({ configured: configured() });
// Trimmed: a value pasted into a dashboard often keeps the file's trailing newline.
const toolToken = () => String(process.env.SARVAM_TOOL_TOKEN || '').trim();
export const configured = () => toolToken().length >= 24;

// The agent's tool sends `Authorization: Bearer <SARVAM_TOOL_TOKEN>` (stored as a secret in Sarvam's tool settings).
export function authOk(header) {
  const want = Buffer.from('Bearer ' + toolToken());
  const got = Buffer.from(String(header || ''));
  return configured() && got.length === want.length && timingSafeEqual(got, want);
}

// Shesh reads the caller's words itself from the call transcript, so the agent's model cannot reword them on the way
// in. Accepts the transcript as text ("User: … / Agent: …" lines), as a list of {role, content|text}, or `utterance`.
export function lastCallerWords(body = {}) {
  const t = body.transcript ?? body.call_transcript ?? body.callTranscript;
  if (Array.isArray(t)) {
    for (let i = t.length - 1; i >= 0; i--) {
      const m = t[i] || {}; const role = String(m.role || m.speaker || '').toLowerCase();
      if (/user|caller|customer|human/.test(role)) return String(m.content ?? m.text ?? m.message ?? '');
    }
  } else if (typeof t === 'string' && t.trim()) {
    const lines = t.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      const m = lines[i].match(/^(?:\[[^\]]*\]\s*)?(user|caller|customer|human)\s*[:\-]\s*(.*)$/i);
      if (m) return m[2];
      if (/^(?:\[[^\]]*\]\s*)?(agent|bot|assistant|ai)\s*[:\-]/i.test(lines[i])) continue;
    }
  }
  return String(body.utterance ?? body.user_message ?? '');
}

const REL_NAME = { wife: { hi: 'पत्नी', te: 'భార్య' }, husband: { hi: 'पति', te: 'భర్త' }, son: { hi: 'बेटे', te: 'కొడుకు' }, daughter: { hi: 'बेटी', te: 'కూతురు' },
  mother: { hi: 'माँ', te: 'తల్లి' }, father: { hi: 'पिता', te: 'తండ్రి' }, brother: { hi: 'भाई', te: 'సోదరుడు' }, sister: { hi: 'बहन', te: 'సోదరి' } };
const LANG_OF = l => (l === 'en-IN' || l === 'te-IN' ? l : 'hi-IN');
const LINES = {
  consent: {
    'hi-IN': 'नमस्ते, मैं शेष हूँ, PF के अटके पैसे में मदद करती हूँ। यह कॉल Sarvam के ज़रिए है; बातचीत की रिकॉर्डिंग और लिखा हुआ रूप Sarvam भारत में रखता है। अपना UAN, आधार, OTP या बैंक खाता नंबर मत बताइए। क्या आगे बढ़ें? हाँ या नहीं।',
    'en-IN': 'Hello, I am Shesh. I help when PF money is stuck. This call runs through Sarvam, which keeps a recording and a transcript in India. Do not tell me your UAN, Aadhaar, OTP or bank account number. Shall we go on? Yes or no.',
    'te-IN': 'నమస్తే, నేను శేష్. పీఎఫ్ డబ్బులు ఆగిపోతే సహాయం చేస్తాను. ఈ కాల్ Sarvam ద్వారా జరుగుతోంది; రికార్డింగ్, రాతప్రతిని Sarvam భారతదేశంలో ఉంచుతుంది. మీ UAN, ఆధార్, OTP లేదా బ్యాంక్ ఖాతా నంబర్ చెప్పవద్దు. కొనసాగించాలా? అవును లేదా కాదు.',
  },
  start: {
    'hi-IN': `ठीक है। आपकी बात हेल्प डेस्क के लिए ${CALL_DAYS} दिन रखी जाएगी; मिटाने के लिए “मेरा डेटा हटाओ” कहिए। अब अपनी PF की बात अपने शब्दों में बताइए: क्या हुआ है?`,
    'en-IN': `Okay. Shesh keeps what you say for ${CALL_DAYS} days so a help desk can follow up; say “delete my data” to erase it. Now tell me in your own words what happened with your PF.`,
    'te-IN': `సరే. హెల్ప్ డెస్క్ కోసం మీ మాటలు ${CALL_DAYS} రోజులు ఉంచుతాము; తొలగించాలంటే “నా డేటా తొలగించు” అనండి. ఇప్పుడు మీ పీఎఫ్ విషయం ఏమైందో మీ మాటల్లో చెప్పండి.`,
  },
  resume: {
    'hi-IN': 'पिछली कॉल बीच में कट गई थी। वहीं से आगे बढ़ते हैं।',
    'en-IN': 'Your last call was cut off. Let us continue from there.',
    'te-IN': 'మీ గత కాల్ మధ్యలో ఆగిపోయింది. అక్కడి నుంచే కొనసాగిద్దాం.',
  },
  // The phone never takes UAN, Aadhaar or OTP, so a case sent to the desk arrives with identity NOT verified: the officer
  // checks identity when the caller comes or calls with the case number, and the grievance is filed with the member's own
  // UAN and OTP. Telugu lines are not native-reviewed.
  deskAsk: {
    'hi-IN': 'क्या यह केस हेल्प डेस्क को भेज दूँ? फ़ोन पर पहचान नहीं होती, इसलिए अधिकारी केस नंबर से आपकी पहचान जाँचेंगे, और शिकायत आपके अपने UAN और OTP से दर्ज होगी। भेजूँ? हाँ या नहीं।',
    'en-IN': 'Shall I send this case to the help desk? Identity is not checked on the phone, so an officer will verify you with the case number, and the grievance is filed with your own UAN and OTP. Send it? Yes or no.',
    'te-IN': 'ఈ కేసును హెల్ప్ డెస్క్‌కు పంపమంటారా? ఫోన్‌లో గుర్తింపు తనిఖీ జరగదు, కాబట్టి అధికారి కేసు నంబర్‌తో మిమ్మల్ని గుర్తిస్తారు, ఫిర్యాదు మీ స్వంత UAN, OTP తో నమోదవుతుంది. పంపాలా? అవును లేదా కాదు.',
  },
  deskSent: {
    'hi-IN': n => `भेज दिया। हेल्प डेस्क का केस नंबर है ${n}। हेल्प डेस्क या EPFO दफ़्तर में यही नंबर बताइए; वहाँ आपकी पहचान जाँचकर शिकायत दर्ज होगी। केस 90 दिन हेल्प डेस्क के पास रहेगा। और कुछ पूछना हो तो पूछिए, नहीं तो “बंद करो” कहिए।`,
    'en-IN': n => `Sent. Your help-desk case number is ${n}. Give this number at the help desk or EPFO office; they will verify you and file the grievance with you. The case stays with the help desk for 90 days. Ask anything else, or say “stop”.`,
    'te-IN': n => `పంపాను. మీ హెల్ప్ డెస్క్ కేసు నంబర్ ${n}. హెల్ప్ డెస్క్ లేదా EPFO ఆఫీసులో ఈ నంబర్ చెప్పండి; అక్కడ మీ గుర్తింపు చూసి ఫిర్యాదు నమోదు చేస్తారు. కేసు 90 రోజులు హెల్ప్ డెస్క్ దగ్గర ఉంటుంది. ఇంకేమైనా అడగండి, లేదా “ఆపు” అనండి.`,
  },
  deskSentNominee: {
    'hi-IN': n => `भेज दिया। हेल्प डेस्क का केस नंबर है ${n}। यह केस सदस्य के नॉमिनी या आश्रित की ओर से है। हेल्प डेस्क या EPFO दफ़्तर में यही नंबर बताइए, और अपना पहचान पत्र, सदस्य का PF नंबर, नॉमिनेशन या रिश्ते का सबूत, और सदस्य की मृत्यु हुई हो तो मृत्यु प्रमाण पत्र साथ लाइए। केस 90 दिन हेल्प डेस्क के पास रहेगा। और कुछ पूछना हो तो पूछिए, नहीं तो “बंद करो” कहिए।`,
    'en-IN': n => `Sent. Your help-desk case number is ${n}, filed for a nominee or dependant of the member. Give this number at the help desk or EPFO office, and bring your own ID, the member's PF number, proof of nomination or relation, and the death certificate if the member has died. The case stays with the help desk for 90 days. Ask anything else, or say “stop”.`,
    'te-IN': n => `పంపాను. మీ హెల్ప్ డెస్క్ కేసు నంబర్ ${n}, సభ్యుని నామినీ లేదా ఆధారపడిన వారి తరఫున. హెల్ప్ డెస్క్ లేదా EPFO ఆఫీసులో ఈ నంబర్ చెప్పండి; మీ గుర్తింపు కార్డు, సభ్యుని పీఎఫ్ నంబర్, నామినేషన్ లేదా సంబంధం రుజువు, సభ్యుడు చనిపోయి ఉంటే మరణ ధృవీకరణ పత్రం తీసుకురండి. కేసు 90 రోజులు హెల్ప్ డెస్క్ దగ్గర ఉంటుంది. ఇంకేమైనా అడగండి, లేదా “ఆపు” అనండి.`,
  },
  filerAsk: {
    'hi-IN': 'यह शिकायत किसके PF की है: आपके अपने, या आप किसी सदस्य के नॉमिनी या आश्रित, यानी परिवार के रूप में कर रहे हैं? “मेरा अपना” या “नॉमिनी” बोलिए।',
    'en-IN': 'Whose PF is this: your own, or are you filing as a nominee or dependant, that is family, of a member? Say “my own” or “nominee”.',
    'te-IN': 'ఇది ఎవరి పీఎఫ్: మీ స్వంతమా, లేక మీరు ఒక సభ్యుని నామినీ లేదా ఆధారపడిన కుటుంబ సభ్యులుగా ఫిర్యాదు చేస్తున్నారా? “నా స్వంతం” లేదా “నామినీ” అనండి.',
  },
  relationAsk: {
    'hi-IN': 'सदस्य से आपका रिश्ता क्या है? जैसे पत्नी, पति, बेटा, बेटी, माँ या पिता। नाम मत बताइए।',
    'en-IN': 'What is your relation to the member? For example wife, husband, son, daughter, mother or father. Do not say names.',
    'te-IN': 'సభ్యునితో మీ సంబంధం ఏమిటి? ఉదాహరణకు భార్య, భర్త, కొడుకు, కూతురు, తల్లి లేదా తండ్రి. పేర్లు చెప్పవద్దు.',
  },
  // Said when Sarvam sends an empty turn (the caller said nothing): Shesh answers, then repeats the waiting question.
  silence: {
    'hi-IN': 'मुझे आपकी आवाज़ नहीं आई। मैंने पूछा था:',
    'en-IN': 'I could not hear you. I had asked:',
    'te-IN': 'మీ మాట వినిపించలేదు. నేను అడిగింది:',
  },
  silentBye: {
    'hi-IN': 'आपकी आवाज़ नहीं आ रही, इसलिए कॉल रख रही हूँ। इसी नंबर पर 48 घंटे में दोबारा कॉल कीजिए, बात वहीं से आगे बढ़ेगी।',
    'en-IN': 'I cannot hear you, so I will end the call. Call this number again within 48 hours and we will continue from here.',
    'te-IN': 'మీ మాట వినిపించడం లేదు, కాల్ ముగిస్తున్నాను. 48 గంటల్లో ఇదే నంబర్‌కు మళ్ళీ కాల్ చేయండి, ఇక్కడి నుంచే కొనసాగిద్దాం.',
  },
  // Shesh hears text, not voices: a change of speaker is guessed from Hindi first-person verbs (मैं गया / मैं गई).
  speaker: {
    'hi-IN': 'लगता है अब कोई और बोल रहे हैं। जिनके PF की बात हो रही है, कृपया वही बात करें। अगर आप उनके परिवार से हैं, तो बताइए आप उनके क्या लगते हैं। मैंने पूछा था:',
    'en-IN': 'It sounds like someone else is speaking now. Please let the person whose PF this is speak. If you are their family, tell me your relation to them. I had asked:',
    'te-IN': 'ఇప్పుడు వేరే వారు మాట్లాడుతున్నట్లు ఉంది. ఎవరి పీఎఫ్ గురించో వారే మాట్లాడండి. మీరు వారి కుటుంబ సభ్యులైతే, వారికి మీరు ఏమవుతారో చెప్పండి. నేను అడిగింది:',
  },
  helperNoted: {
    'hi-IN': r => `ठीक है, नोट कर लिया कि आप सदस्य की ओर से उनके ${REL_NAME[r]?.hi || 'परिवार'} के रूप में बात कर रहे हैं।`,
    'en-IN': r => `Okay, noted that you are speaking as the member's ${r}.`,
    'te-IN': r => `సరే, మీరు సభ్యుని ${REL_NAME[r]?.te || 'కుటుంబ సభ్యులు'}గా మాట్లాడుతున్నారని నమోదు చేశాను.`,
  },
  deskNo: {
    'hi-IN': 'ठीक है, केस हेल्प डेस्क को नहीं भेजा। और कुछ पूछना हो तो पूछिए, नहीं तो “बंद करो” कहिए।',
    'en-IN': 'Okay, the case was not sent to the help desk. Ask anything else, or say “stop”.',
    'te-IN': 'సరే, కేసు హెల్ప్ డెస్క్‌కు పంపలేదు. ఇంకేమైనా అడగండి, లేదా “ఆపు” అనండి.',
  },
  deleted: {
    'hi-IN': 'ठीक है। इस कॉल की आपकी सारी बातें Shesh से मिटा दी गईं। Sarvam की रिकॉर्डिंग Sarvam के पास रहती है। धन्यवाद।',
    'en-IN': 'Done. Everything you said on this call has been erased from Shesh. Sarvam keeps its own recording. Thank you.',
    'te-IN': 'సరే. ఈ కాల్‌లో మీరు చెప్పినదంతా శేష్ నుంచి తొలగించాము. Sarvam రికార్డింగ్ Sarvam దగ్గరే ఉంటుంది. ధన్యవాదాలు.',
  },
  declined: {
    'hi-IN': 'ठीक है। Shesh ने कुछ नहीं रखा। धन्यवाद।',
    'en-IN': 'Okay. Shesh has kept nothing. Thank you.',
    'te-IN': 'సరే. శేష్ ఏమీ ఉంచలేదు. ధన్యవాదాలు.',
  },
  again: {
    'hi-IN': 'माफ़ कीजिए, साफ नहीं सुना। हाँ या नहीं बोलिए: आगे बढ़ें?',
    'en-IN': 'Sorry, I did not catch that. Please say yes or no: shall we go on?',
    'te-IN': 'క్షమించండి, సరిగ్గా వినలేదు. అవును లేదా కాదు చెప్పండి: కొనసాగించాలా?',
  },
  bye: {
    'hi-IN': 'ठीक है, कॉल बंद करती हूँ। धन्यवाद।',
    'en-IN': 'Okay, I will end the call. Thank you.',
    'te-IN': 'సరే, కాల్ ముగిస్తున్నాను. ధన్యవాదాలు.',
  },
  long: {
    'hi-IN': 'यह कॉल काफ़ी लंबी हो गई। बाकी बात वेबसाइट पर या हेल्प डेस्क से पूरी कीजिए। धन्यवाद।',
    'en-IN': 'This call has gone on long. Please finish on the website or at a help desk. Thank you.',
    'te-IN': 'ఈ కాల్ చాలా సేపు అయింది. మిగతాది వెబ్‌సైట్‌లో లేదా హెల్ప్ డెస్క్‌లో పూర్తి చేయండి. ధన్యవాదాలు.',
  },
};
const STOP = /^(?:bas|band karo|बंद करो|बस|रहने दो|stop|end the call|bye|cut the call|ఆపండి|ఆపు|చాలు)(?=$|[\s।.!,?])/i;   // (\b fails after Indic letters)

// Who is filing, from the caller's own words (no names are kept: only the role and the relation word).
const RELATION_WORDS = [[/पत्नी|बीवी|wife|భార్య/i, 'wife'], [/पति|husband|భర్త/i, 'husband'], [/बेटा|पुत्र|\bson\b|కొడుకు/i, 'son'],
  [/बेटी|पुत्री|daughter|కూతురు/i, 'daughter'], [/माँ|मां|माता|mother|\bmom\b|అమ్మ|తల్లి/i, 'mother'], [/पिता|पापा|father|\bdad\b|నాన్న|తండ్రి/i, 'father'],
  [/भाई|brother|అన్న|తమ్ముడు/i, 'brother'], [/बहन|sister|అక్క|చెల్లి/i, 'sister']];
export const relationOf = t => (RELATION_WORDS.find(([re]) => re.test(t)) || [])[1] || null;
const NOMINEE_RE = /नॉमिनी|नामिनी|nominee|आश्रित|dependa[nt]|परिवार|family|నామినీ|ఆధారపడ|కుటుంబ/i;
const SELF_RE = /अपना|अपने|ख़ुद|खुद|मैं ही|myself|my own|\bown\b|\bself\b|\bmine\b|స్వంత|నాది|నేనే/i;
export function filerOf(t) {
  if (NOMINEE_RE.test(t) || relationOf(t)) return { role: 'nominee_or_dependant', relation: relationOf(t) };
  if (SELF_RE.test(t)) return { role: 'member', relation: null };
  return null;
}
// The speaker's grammatical gender in Hindi first-person sentences ("मैं ... गया/गई", "करता/करती हूँ"); null if none or mixed.
const M_VERB = /^(गया|आया|करता|रहा|सकता|चाहता|था|जाता|देता|लेता|पाया|हुआ|बोलता|सोचता|बैठा|पहुँचा|पहुंचा)$/;
const F_VERB = /^(गई|गयी|आई|आयी|करती|रही|सकती|चाहती|थी|जाती|देती|लेती|पाई|हुई|बोलती|सोचती|बैठी|पहुँची|पहुंची)$/;
export function speakerGender(t) {
  const clauses = String(t || '').split(/[।.,!?;]+/);
  let m = 0, f = 0;
  for (const c of clauses) {
    const w = c.trim().split(/\s+/);
    if (!w.includes('मैं')) continue;   // not "मैंने" (the verb then agrees with the object) and not third-person sentences
    for (const x of w.slice(w.indexOf('मैं') + 1)) { if (M_VERB.test(x)) m++; if (F_VERB.test(x)) f++; }
  }
  return m && !f ? 'm' : f && !m ? 'f' : null;
}
const SILENT = t => !String(t || '').replace(/[\s.,!?।…\-]+/g, '').length || /^\W*(silence|no input|no response|inaudible|noise|\[.*\])\W*$/i.test(t);
const DELETE = /^(?:मेरा डेटा (?:हटाओ|मिटाओ|हटा दो|मिटा दो)|mera data (?:hatao|mitao|hata do)|(?:delete|erase) my data|నా డేటా తొలగించు)/i;
const now = () => new Date().toISOString();
const note = (st, who, text) => { (st.log ||= []).push({ who, text: String(text).slice(0, 600), at: now() }); if (st.log.length > 2 * MAX_TURNS + 10) st.log.shift(); };
const out = (st, say, lang, end = false) => { st.said.push({ say, lang }); if (st.said.length > MAX_TURNS + 5) st.said.shift(); note(st, 'shesh', say); return { say, language: lang, end_call: end }; };
// Sarvam's "User identifier" is already a hash of the caller's number; Shesh hashes it again with its own salt, so the
// stored key cannot be matched to Sarvam's logs without the salt. The number itself never reaches Shesh.
export const callerKey = raw => { const s = String(raw ?? '').trim();
  return s && !/^(unknown|null|undefined|none)$/i.test(s) ? createHash('sha256').update(`sarvam-caller|${process.env.PHONE_SALT || 'shesh-dev-salt-change-me'}|${s}`).digest('hex').slice(0, 32) : ''; };
const callerOf = body => callerKey(body.caller ?? body.user_identifier ?? body.userIdentifier);

async function indexAdd(id) { const ix = (await store.loadAny('sarvam-index', 'calls')) || []; if (!ix.includes(id)) { ix.unshift(id); await store.saveAny('sarvam-index', 'calls', ix.slice(0, 2000), TTL); } }
async function indexDrop(id) { const ix = (await store.loadAny('sarvam-index', 'calls')) || []; if (ix.includes(id)) await store.saveAny('sarvam-index', 'calls', ix.filter(x => x !== id), TTL); }
// The same caller's last call, if it stopped mid-conversation less than 48 h ago and no later call has taken it over.
async function resumable(caller, id) {
  const ptr = caller && await store.loadAny('sarvam-caller', caller);
  if (!ptr || ptr.id === id) return null;
  const p = await store.loadAny('sarvam', ptr.id);
  if (!p || !p.consent || p.ended || p.resumedBy || !p.conv || p.conv.activeCase || !p.said?.length) return null;
  if (Date.now() - Date.parse(p.lastAt || 0) > RESUME_SEC * 1000) return null;
  return { id: ptr.id, st: p };
}

/* One caller turn. Returns { say, language, end_call }: the agent says `say`, in `language`, and hangs up on end_call. */
export async function agentTurn(body = {}, { understand = null, today = new Date().toISOString().slice(0, 10) } = {}) {
  const id = String(body.interaction_id ?? body.interactionId ?? body.call_id ?? '').slice(0, 160);
  if (!id) throw Object.assign(new Error('interaction_id is required'), { status: 400 });
  const heard = sanitize(lastCallerWords(body)).text.trim().slice(0, 600);
  const caller = callerOf(body);
  const st = (await store.loadAny('sarvam', id)) || { consent: false, asked: 0, conv: null, turns: 0, said: [], lang: 'hi-IN', startedAt: now() };
  st.id = id; if (caller && !st.caller) st.caller = caller;
  st.lastAt = now();
  const spokenLang = scriptLanguage(heard);
  if (spokenLang && !st.consent) st.lang = LANG_OF(spokenLang);
  let r;
  if (!st.consent) {
    // Nothing about the caller's problem is read or kept before a clear yes.
    // The agent's greeting is the consent line (docs/CALLS.md), so the first answer may already be the yes or no.
    const k = heard ? classifyUtterance(heard, PHASES.CONSENT).kind : null;
    if (k === 'yes') {
      st.consent = true; st.consentAt = now(); note(st, 'caller', heard);
      const prev = await resumable(st.caller, id);
      if (prev) {
        // Same caller, last call dropped mid-conversation: continue it, starting with the question that was waiting.
        st.conv = prev.st.conv; st.turns = prev.st.turns; st.resumedFrom = prev.id;
        const last = prev.st.said[prev.st.said.length - 1]; const lang = LANG_OF(last.lang || st.conv.replyLang);
        prev.st.resumedBy = id; await store.saveAny('sarvam', prev.id, prev.st, TTL);
        const waiting = prev.st.lastAsk || last.say;
        r = out(st, `${LINES.resume[lang]} ${waiting}`, lang); st.lastAsk = waiting;
      } else {
        st.conv = newConversation({ lang: 'auto', today });
        st.conv.replyLang = st.lang;
        r = ask(st, LINES.start[st.lang], st.lang);
      }
      await indexAdd(id);
    } else if (k === 'no') {
      await store.forgetAny('sarvam', id);
      return { say: LINES.declined[st.lang], language: st.lang, end_call: true };
    } else {
      r = out(st, st.asked ? LINES.again[st.lang] : LINES.consent[st.lang], st.lang); st.asked++;
      if (st.asked > 3) { await store.forgetAny('sarvam', id); return { say: LINES.declined[st.lang], language: st.lang, end_call: true }; }
    }
  } else if (DELETE.test(heard)) {
    await store.forgetAny('sarvam', id); await indexDrop(id);
    if (st.caller) await store.forgetAny('sarvam-caller', st.caller);
    if (st.resumedFrom) { await store.forgetAny('sarvam', st.resumedFrom); await indexDrop(st.resumedFrom); }
    if (st.desk?.caseId) await (await import('./ledger.mjs')).erase(st.desk.caseId);   // the help-desk case goes too
    const lang = LANG_OF(st.conv.replyLang);
    return { say: LINES.deleted[lang], language: lang, end_call: true };
  } else if (STOP.test(heard)) {
    note(st, 'caller', heard); st.ended = 'caller';
    r = out(st, LINES.bye[st.conv.replyLang] || LINES.bye['hi-IN'], LANG_OF(st.conv.replyLang), true);
  } else if (++st.turns > MAX_TURNS) {
    note(st, 'caller', heard); st.ended = 'long';
    r = out(st, LINES.long[LANG_OF(st.conv.replyLang)], LANG_OF(st.conv.replyLang), true);
  } else if (SILENT(heard)) {
    // The caller said nothing: answer anyway, and repeat the question that is waiting. Three in a row: hang up politely;
    // the call stays resumable, so dialling again continues it.
    const lang = LANG_OF(st.conv.replyLang);
    st.silent = (st.silent || 0) + 1; note(st, 'caller', '[silence]');
    if (st.silent >= 3) { st.silent = 0; r = out(st, LINES.silentBye[lang], lang, true); }
    else r = out(st, `${LINES.silence[lang]} ${st.lastAsk || LINES.start[lang]}`, lang);
  } else if (st.speaker?.asked === 'pending') {
    // Answer to "is someone else speaking?": keep a relation if they gave one, then carry on with the waiting question.
    note(st, 'caller', heard); const lang = LANG_OF(st.conv.replyLang); const rel = relationOf(heard);
    st.speaker = { ...st.speaker, asked: 'done', helper: rel };
    if (rel) r = out(st, `${LINES.helperNoted[lang](rel)} ${st.lastAsk || ''}`.trim(), lang);
    else { const o = await turn(st.conv, heard, { understand }); st.conv = o.conv;
      const g = await gateTranslate(o.replies.filter(Boolean).join(' ').trim() || 'कृपया फिर से बोलिए।', st.conv.replyLang || 'hi-IN', async () => { throw new Error('no live translation on calls'); }, READBACK_PHRASES);
      r = out(st, g.text, g.lang); st.lastAsk = g.text; }
  } else if (speakerChanged(st, heard)) {
    note(st, 'caller', heard); note(st, 'shesh-check', 'Possible change of speaker (Hindi verb gender flipped); asked for the member to speak');
    const lang = LANG_OF(st.conv.replyLang);
    r = out(st, `${LINES.speaker[lang]} ${st.lastAsk || ''}`.trim(), lang);
  } else if (st.desk?.state === 'asked' && ['yes', 'no'].includes(classifyUtterance(heard, PHASES.CONSENT).kind)) {
    note(st, 'caller', heard);
    const lang = LANG_OF(st.conv.replyLang);
    if (classifyUtterance(heard, PHASES.CONSENT).kind === 'yes') {
      // A family claim already says who is filing; otherwise ask whose PF it is.
      if (st.conv.familyClaim) { st.desk = { state: 'relation', filer: { role: 'nominee_or_dependant', relation: null } }; r = ask(st, LINES.relationAsk[lang], lang); }
      else { st.desk = { state: 'filer', tries: 0 }; r = ask(st, LINES.filerAsk[lang], lang); }
    } else { st.desk = { state: 'declined', at: now() }; r = ask(st, LINES.deskNo[lang], lang); }
  } else if (st.desk?.state === 'filer') {
    note(st, 'caller', heard);
    const lang = LANG_OF(st.conv.replyLang); const f = filerOf(heard);
    if (f?.role === 'nominee_or_dependant' && !f.relation) { st.desk = { state: 'relation', filer: f }; r = ask(st, LINES.relationAsk[lang], lang); }
    else if (f || ++st.desk.tries >= 2) r = await sendToDesk(st, f || { role: 'not_stated', relation: null }, lang);
    else r = ask(st, LINES.filerAsk[lang], lang);
  } else if (st.desk?.state === 'relation') {
    note(st, 'caller', heard);
    const lang = LANG_OF(st.conv.replyLang);
    r = await sendToDesk(st, { role: 'nominee_or_dependant', relation: relationOf(heard) || 'other' }, lang);
  } else {
    note(st, 'caller', heard);
    if (st.desk?.state === 'asked') st.desk.state = 'skipped';   // they talked about something else: do not ask again
    const o = await turn(st.conv, heard, { understand });
    st.conv = o.conv;
    const hindi = o.replies.filter(Boolean).join(' ').trim() || 'कृपया फिर से बोलिए।';
    // English and Telugu from the checked fixed lines; anything without one is said in Hindi (no live translation).
    const g = await gateTranslate(hindi, st.conv.replyLang || 'hi-IN', async () => { throw new Error('no live translation on calls'); }, READBACK_PHRASES);
    // The first time a case is ready, offer to send it to the help desk (who verifies identity and files with the member).
    // Only after the bank and name checks, when the case number has been read out: never in the middle of a question.
    const ask = st.conv.activeCase && !st.desk && !st.conv.diag?.step ? ' ' + LINES.deskAsk[LANG_OF(g.lang)] : '';
    if (ask) st.desk = { state: 'asked' };
    r = out(st, g.text + ask, g.lang); st.lastAsk = g.text + ask;
  }
  if (heard && !SILENT(heard)) st.silent = 0;
  await store.saveAny('sarvam', id, st, TTL);
  if (st.consent && st.caller) await store.saveAny('sarvam-caller', st.caller, { id, at: st.lastAt }, RESUME_SEC);
  return r;
}

// Asks at most once per call, and only after the same gender was heard in two earlier turns.
function speakerChanged(st, heard) {
  const g = speakerGender(heard); if (!g) return false;
  const sp = st.speaker ||= { g: null, n: 0, asked: null };
  if (sp.asked) return false;
  if (!sp.g || sp.g === g) { sp.g = g; sp.n++; return false; }
  if (sp.n < 2) { sp.g = g; sp.n = 1; return false; }
  sp.asked = 'pending'; sp.from = sp.g; sp.to = g; return true;
}
// A reply that is itself the waiting question (repeated after a silence).
function ask(st, text, lang) { const r = out(st, text, lang); st.lastAsk = text; return r; }
async function sendToDesk(st, filer, lang) {
  const C = await import('./cases.mjs'); const sum = st.conv.activeCase.summary || {};
  const made = await C.createFromHandoff({ issue: issueOf({}, sum), lang, record: null, summary: sum, filer, call: st.id || null,
    origin: `Sarvam phone call: identity NOT verified (no UAN, Aadhaar or OTP is taken on the phone)${filer.role === 'nominee_or_dependant' ? '; filed by a nominee or dependant' : ''}` });
  st.desk = { state: 'sent', caseId: made.id, filer, at: now() };
  const n = made.id.replaceAll('-', ' ');
  return ask(st, filer.role === 'nominee_or_dependant' ? LINES.deskSentNominee[lang](n) : LINES.deskSent[lang](n), lang);
}

/* Phone calls for the help desk (officer console → Phone calls). Real callers' words: needs PHONE_CALLS_PIN (8+). */
export function phoneCallsPinOk(pin) {
  const want = String(process.env.PHONE_CALLS_PIN || '');
  if (want.length < 8) return false;
  const h = v => createHash('sha256').update(String(v ?? '')).digest();
  return timingSafeEqual(h(pin), h(want));
}
export function callStatus(st, at = Date.now()) {
  if (st.ended === 'caller') return { key: 'ended', label: 'Ended by the caller' };
  if (st.ended === 'long') return { key: 'ended', label: 'Ended: the call ran too long' };
  if (st.resumedBy) return { key: 'resumed', label: 'Dropped, then continued in a later call' };
  if (at - Date.parse(st.lastAt || 0) < LIVE_MS) return { key: 'live', label: 'Live now' };
  if (st.desk?.state === 'sent') return { key: 'case', label: 'Sent to the help desk: verify identity, then file with the caller' };
  if (st.conv?.activeCase) return { key: 'case', label: 'Case ready (not sent to the help desk)' };
  return { key: 'dropped', label: 'Dropped mid-conversation: the caller can call again within 48 h and continue' };
}
function sheetOf(c) { try { return sheetText(caseSheet(c)); } catch { return null; } }
/* The call a help-desk case came from: recording link, request draft, helper sheet and transcript (null once the call has expired). */
export async function callForCase(callId) {
  if (!callId) return null;
  const all = await recentCalls(); return all.find(c => c.interactionId === callId) || null;
}
export async function recentCalls() {
  const ix = (await store.loadAny('sarvam-index', 'calls')) || [];
  const rows = await Promise.all(ix.map(async id => [id, await store.loadAny('sarvam', id)]));
  return rows.filter(([, st]) => st && st.consent).map(([id, st]) => ({
    id: id.length > 18 ? '…' + id.slice(-12) : id,
    started: st.startedAt || st.consentAt, last: st.lastAt, status: callStatus(st),
    language: LANG_OF(st.conv?.replyLang || st.lang), turns: st.turns || 0,
    caseId: st.conv?.activeCase?.id || null, deskCaseId: st.desk?.caseId || null, deskState: st.desk?.state || null, filer: st.desk?.filer || null, speakerChange: st.speaker?.asked ? { helper: st.speaker.helper || null } : null, nextStep: st.conv?.activeCase?.ladder?.[0]?.hi || null,
    draft: st.conv?.session?.draft || null,
    waitingFor: st.said?.length ? st.said[st.said.length - 1].say : null,
    resumedFrom: st.resumedFrom ? '…' + st.resumedFrom.slice(-12) : null, resumedBy: st.resumedBy ? '…' + st.resumedBy.slice(-12) : null,
    log: st.log || [],
    // Sarvam holds the recording; Shesh never receives audio. The full interaction ID finds it in Sarvam's call logs.
    interactionId: id,
    // Sarvam's own call-log page (recording + per-line audio). Opens only for someone signed in to the Sarvam account.
    recordingUrl: process.env.SARVAM_CALL_LOG_BASE && /^https:\/\/indus\.sarvam\.ai\//.test(process.env.SARVAM_CALL_LOG_BASE) ? process.env.SARVAM_CALL_LOG_BASE.replace(/\/+$/, '') + '/' + id.split('/').map(encodeURIComponent).join('/') : null,
    // The document the help desk works from: the same helper sheet the web flow downloads.
    sheet: st.conv?.activeCase ? sheetOf(st.conv.activeCase) : null,
  }));
}

/* What Shesh decided on a call, for comparing with Sarvam's own transcript of what the agent said. */
export async function callLog(id) {
  const st = await store.loadAny('sarvam', String(id || ''));
  return st ? { consent: st.consent, turns: st.turns, said: st.said } : null;
}

/* Transcripts the team uploads (exported from Sarvam's call logs, or older calls). Team-only, sealed, 90 days. */
const IMPORT_TTL = CALL_DAYS * 86400;
export async function importTranscript({ title, text, by }) {
  const t = String(text || '').replace(/\r\n/g, '\n').trim();
  if (t.length < 10) return { status: 400, body: { error: 'The file is empty.' } };
  if (t.length > 300000) return { status: 413, body: { error: 'Too long (300,000 characters max per file).' } };
  const id = 'imp-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  // Long digit runs (OTP, UAN, account, phone) never get stored.
  const clean = t.replace(/(?<!\d)\d{6,18}(?!\d)/g, '[number removed]');
  await store.saveAny('call-import', id, { id, title: String(title || 'Uploaded transcript').slice(0, 120), text: clean, by: String(by || 'team').slice(0, 60), at: new Date().toISOString() }, IMPORT_TTL);
  const ix = (await store.loadAny('call-import-index', 'all')) || []; ix.unshift(id); await store.saveAny('call-import-index', 'all', ix.slice(0, 2000), IMPORT_TTL);
  return { status: 200, body: { ok: true, id } };
}
export async function importedTranscripts() {
  const ix = (await store.loadAny('call-import-index', 'all')) || [];
  return (await Promise.all(ix.map(id => store.loadAny('call-import', id)))).filter(Boolean);
}
export async function forgetImported(id) {
  await store.forgetAny('call-import', String(id));
  const ix = (await store.loadAny('call-import-index', 'all')) || []; await store.saveAny('call-import-index', 'all', ix.filter(x => x !== id), IMPORT_TTL);
}

/* Pull every call transcript from Sarvam's analytics API into the team archive. Uses SARVAM_ANALYTICS_KEY or
   SARVAM_API_KEY and the org/workspace/app ids in SARVAM_CALL_LOG_BASE. The caller's full number is never stored:
   only Sarvam's masked form. Already-imported calls are skipped. */
export async function syncFromSarvam({ since = '2026-11-01T00:00:00+05:30', maxPages = 10, by = 'sync' } = {}) {
  const m = /\/org\/([^/]+)\/workspace\/([^/]+)\/app\/([^/]+)/.exec(String(process.env.SARVAM_CALL_LOG_BASE || ''));
  const keys = [['SARVAM_ANALYTICS_KEY', process.env.SARVAM_ANALYTICS_KEY], ['SARVAM_API_KEY', process.env.SARVAM_API_KEY]].filter(([, v]) => v && v.trim()).map(([n, v]) => [n, v.trim()]);
  let [keyName, key] = keys[0] || [];
  if (!m || !key) return { status: 501, body: { error: `Missing on the server: ${!key ? 'SARVAM_API_KEY ' : ''}${!m ? 'SARVAM_CALL_LOG_BASE (the call-log URL with /org/…/workspace/…/app/…)' : ''}`.trim() } };
  const base = `https://apps.sarvam.ai/api/analytics/v1/${m[1]}/${m[2]}/${m[3]}/interactions`;
  const end = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 19) + '+05:30';
  const ix = (await store.loadAny('call-import-index', 'all')) || [];
  let offset = 0, added = 0, seen = 0, skipped = 0, total = null;
  for (let page = 0; page < maxPages; page++) {
    const q = new URLSearchParams({ start_datetime: since, end_datetime: end, limit: '200', offset: String(offset), include_transcript: 'true', sort_by: 'start_datetime', sort_order: 'asc' });
    let r; const tried = [];
    for (const [n, k] of keys.filter(([n]) => !tried.length || true)) {
      r = await fetch(`${base}?${q}`, { headers: { 'X-API-Key': k, 'api-subscription-key': k }, signal: AbortSignal.timeout(25000) }).catch(e => ({ ok: false, status: 502 }));
      tried.push(`${n}: HTTP ${r.status}`); if (r.ok) { keyName = n; break; } if (r.status !== 401 && r.status !== 403) break;
    }
    keys.sort(([a]) => a === keyName ? -1 : 1);
    if (!r.ok) return { status: 502, body: { error: `Sarvam refused (${tried.join(', ')})${r.status === 401 || r.status === 403 ? ' (the key is not accepted for analytics; an analytics/workspace key may be needed as SARVAM_ANALYTICS_KEY)' : ''}`, added, seen } };
    const j = await r.json(); total = j.total ?? total;
    for (const it of j.items || []) {
      seen++;
      const id = 'sarvam-' + String(it.interaction_id).replace(/[^\w-]+/g, '_');
      if (ix.includes(id)) { skipped++; continue; }
      const tr = it.original_transcript || [], en = it.translate_transcript || [];
      const lines = tr.map((t, i) => `${t.role === 'agent' ? 'SHESH (agent)' : 'CALLER'}: ${t.text}${en[i]?.text && en[i].text !== t.text ? `\n    [en] ${en[i].text}` : ''}`);
      const head = [`Sarvam interaction ${it.interaction_id}`, `Start: ${it.start_datetime || '?'} UTC · Duration: ${Math.round(it.duration_in_seconds || 0)} s · Language: ${it.language_name || '?'}`,
        `Direction: ${it.channel_direction || '?'} · Caller: ${it.user_contact_masked || 'hidden'} · Ended by: ${it.ended_by || '?'}${it.is_debug_call ? ' · DEBUG CALL' : ''}`, ''];
      const text = (head.join('\n') + (lines.length ? lines.join('\n') : '(no transcript: the call did not connect or nothing was said)')).replace(/(?<!\d)\d{6,18}(?!\d)/g, '[number removed]');
      await store.saveAny('call-import', id, { id, title: `Sarvam call ${String(it.start_datetime || '').slice(0, 16).replace('T', ' ')} · ${it.language_name || ''} · ${Math.round(it.duration_in_seconds || 0)} s`,
        text, by, at: new Date().toISOString(), source: 'sarvam', started: it.start_datetime || null }, IMPORT_TTL);
      ix.unshift(id); added++;
    }
    if (!j.next_page_uri || !(j.items || []).length) break;
    offset += (j.items || []).length;
  }
  await store.saveAny('call-import-index', 'all', ix.slice(0, 5000), IMPORT_TTL);
  return { status: 200, body: { ok: true, added, skipped, seen, total } };
}
