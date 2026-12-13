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
import { timingSafeEqual } from 'node:crypto';
import { newConversation, turn, sanitize } from '../public/conversation.js';
import { classifyUtterance, PHASES } from '../public/meaninglock.js';
import { gateTranslate, scriptLanguage } from '../public/speech-text.js';
import { READBACK_PHRASES } from '../public/readback-i18n.js';
import * as store from './store.mjs';

const TTL = 2 * 3600;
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

const LANG_OF = l => (l === 'en-IN' || l === 'te-IN' ? l : 'hi-IN');
const LINES = {
  consent: {
    'hi-IN': 'नमस्ते, मैं शेष हूँ, PF के अटके पैसे में मदद करती हूँ। यह कॉल Sarvam के ज़रिए है; बातचीत की रिकॉर्डिंग और लिखा हुआ रूप Sarvam भारत में रखता है। अपना UAN, आधार, OTP या बैंक खाता नंबर मत बताइए। क्या आगे बढ़ें? हाँ या नहीं।',
    'en-IN': 'Hello, I am Shesh. I help when PF money is stuck. This call runs through Sarvam, which keeps a recording and a transcript in India. Do not tell me your UAN, Aadhaar, OTP or bank account number. Shall we go on? Yes or no.',
    'te-IN': 'నమస్తే, నేను శేష్. పీఎఫ్ డబ్బులు ఆగిపోతే సహాయం చేస్తాను. ఈ కాల్ Sarvam ద్వారా జరుగుతోంది; రికార్డింగ్, రాతప్రతిని Sarvam భారతదేశంలో ఉంచుతుంది. మీ UAN, ఆధార్, OTP లేదా బ్యాంక్ ఖాతా నంబర్ చెప్పవద్దు. కొనసాగించాలా? అవును లేదా కాదు.',
  },
  start: {
    'hi-IN': 'ठीक है। अपनी PF की बात अपने शब्दों में बताइए: क्या हुआ है?',
    'en-IN': 'Okay. Tell me in your own words what happened with your PF.',
    'te-IN': 'సరే. మీ పీఎఫ్ విషయం ఏమైందో మీ మాటల్లో చెప్పండి.',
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

const out = (st, say, lang, end = false) => { st.said.push({ say, lang }); if (st.said.length > MAX_TURNS + 5) st.said.shift(); return { say, language: lang, end_call: end }; };

/* One caller turn. Returns { say, language, end_call }: the agent says `say`, in `language`, and hangs up on end_call. */
export async function agentTurn(body = {}, { understand = null, today = new Date().toISOString().slice(0, 10) } = {}) {
  const id = String(body.interaction_id ?? body.interactionId ?? body.call_id ?? '').slice(0, 160);
  if (!id) throw Object.assign(new Error('interaction_id is required'), { status: 400 });
  const heard = sanitize(lastCallerWords(body)).text.trim().slice(0, 600);
  const st = (await store.loadAny('sarvam', id)) || { consent: false, asked: 0, conv: null, turns: 0, said: [], lang: 'hi-IN' };
  const spokenLang = scriptLanguage(heard);
  if (spokenLang && !st.consent) st.lang = LANG_OF(spokenLang);
  let r;
  if (!st.consent) {
    // Nothing about the caller's problem is read or kept before a clear yes.
    // The agent's greeting is the consent line (docs/CALLS.md), so the first answer may already be the yes or no.
    const k = heard ? classifyUtterance(heard, PHASES.CONSENT).kind : null;
    if (k === 'yes') {
      st.consent = true; st.consentAt = new Date().toISOString();
      st.conv = newConversation({ lang: 'auto', today });
      st.conv.replyLang = st.lang;
      r = out(st, LINES.start[st.lang], st.lang);
    } else if (k === 'no') {
      await store.forgetAny('sarvam', id);
      return { say: LINES.declined[st.lang], language: st.lang, end_call: true };
    } else {
      r = out(st, st.asked ? LINES.again[st.lang] : LINES.consent[st.lang], st.lang); st.asked++;
      if (st.asked > 3) { await store.forgetAny('sarvam', id); return { say: LINES.declined[st.lang], language: st.lang, end_call: true }; }
    }
  } else if (STOP.test(heard)) {
    r = out(st, LINES.bye[st.conv.replyLang] || LINES.bye['hi-IN'], LANG_OF(st.conv.replyLang), true);
  } else if (++st.turns > MAX_TURNS) {
    r = out(st, LINES.long[LANG_OF(st.conv.replyLang)], LANG_OF(st.conv.replyLang), true);
  } else {
    const o = await turn(st.conv, heard, { understand });
    st.conv = o.conv;
    const hindi = o.replies.filter(Boolean).join(' ').trim() || 'कृपया फिर से बोलिए।';
    // English and Telugu from the checked fixed lines; anything without one is said in Hindi (no live translation).
    const g = await gateTranslate(hindi, st.conv.replyLang || 'hi-IN', async () => { throw new Error('no live translation on calls'); }, READBACK_PHRASES);
    r = out(st, g.text, g.lang);
  }
  await store.saveAny('sarvam', id, st, TTL);
  return r;
}

/* What Shesh decided on a call, for comparing with Sarvam's own transcript of what the agent said. */
export async function callLog(id) {
  const st = await store.loadAny('sarvam', String(id || ''));
  return st ? { consent: st.consent, turns: st.turns, said: st.said } : null;
}
