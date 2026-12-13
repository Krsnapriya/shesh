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

// A call's record (caller's words after consent, Shesh's replies, the draft) is kept 7 days so a help desk can follow
// up; the start line says so and "मेरा डेटा हटाओ" erases it. A dropped call can be resumed by the same caller for 48 h.
const TTL = 7 * 86400;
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

const LANG_OF = l => (l === 'en-IN' || l === 'te-IN' ? l : 'hi-IN');
const LINES = {
  consent: {
    'hi-IN': 'नमस्ते, मैं शेष हूँ, PF के अटके पैसे में मदद करती हूँ। यह कॉल Sarvam के ज़रिए है; बातचीत की रिकॉर्डिंग और लिखा हुआ रूप Sarvam भारत में रखता है। अपना UAN, आधार, OTP या बैंक खाता नंबर मत बताइए। क्या आगे बढ़ें? हाँ या नहीं।',
    'en-IN': 'Hello, I am Shesh. I help when PF money is stuck. This call runs through Sarvam, which keeps a recording and a transcript in India. Do not tell me your UAN, Aadhaar, OTP or bank account number. Shall we go on? Yes or no.',
    'te-IN': 'నమస్తే, నేను శేష్. పీఎఫ్ డబ్బులు ఆగిపోతే సహాయం చేస్తాను. ఈ కాల్ Sarvam ద్వారా జరుగుతోంది; రికార్డింగ్, రాతప్రతిని Sarvam భారతదేశంలో ఉంచుతుంది. మీ UAN, ఆధార్, OTP లేదా బ్యాంక్ ఖాతా నంబర్ చెప్పవద్దు. కొనసాగించాలా? అవును లేదా కాదు.',
  },
  start: {
    'hi-IN': 'ठीक है। आपकी बात हेल्प डेस्क के लिए 7 दिन रखी जाएगी; मिटाने के लिए “मेरा डेटा हटाओ” कहिए। अब अपनी PF की बात अपने शब्दों में बताइए: क्या हुआ है?',
    'en-IN': 'Okay. Shesh keeps what you say for 7 days so a help desk can follow up; say “delete my data” to erase it. Now tell me in your own words what happened with your PF.',
    'te-IN': 'సరే. హెల్ప్ డెస్క్ కోసం మీ మాటలు 7 రోజులు ఉంచుతాము; తొలగించాలంటే “నా డేటా తొలగించు” అనండి. ఇప్పుడు మీ పీఎఫ్ విషయం ఏమైందో మీ మాటల్లో చెప్పండి.',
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
    'hi-IN': n => `भेज दिया। हेल्प डेस्क का केस नंबर है ${n}। हेल्प डेस्क या EPFO दफ़्तर में यही नंबर बताइए; वहाँ आपकी पहचान जाँचकर शिकायत दर्ज होगी। और कुछ पूछना हो तो पूछिए, नहीं तो “बंद करो” कहिए।`,
    'en-IN': n => `Sent. Your help-desk case number is ${n}. Give this number at the help desk or EPFO office; they will verify you and file the grievance with you. Ask anything else, or say “stop”.`,
    'te-IN': n => `పంపాను. మీ హెల్ప్ డెస్క్ కేసు నంబర్ ${n}. హెల్ప్ డెస్క్ లేదా EPFO ఆఫీసులో ఈ నంబర్ చెప్పండి; అక్కడ మీ గుర్తింపు చూసి ఫిర్యాదు నమోదు చేస్తారు. ఇంకేమైనా అడగండి, లేదా “ఆపు” అనండి.`,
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

const DELETE = /^(?:मेरा डेटा (?:हटाओ|मिटाओ|हटा दो|मिटा दो)|mera data (?:hatao|mitao|hata do)|(?:delete|erase) my data|నా డేటా తొలగించు)/i;
const now = () => new Date().toISOString();
const note = (st, who, text) => { (st.log ||= []).push({ who, text: String(text).slice(0, 600), at: now() }); if (st.log.length > 2 * MAX_TURNS + 10) st.log.shift(); };
const out = (st, say, lang, end = false) => { st.said.push({ say, lang }); if (st.said.length > MAX_TURNS + 5) st.said.shift(); note(st, 'shesh', say); return { say, language: lang, end_call: end }; };
// Sarvam's "User identifier" is already a hash of the caller's number; Shesh hashes it again with its own salt, so the
// stored key cannot be matched to Sarvam's logs without the salt. The number itself never reaches Shesh.
export const callerKey = raw => { const s = String(raw ?? '').trim();
  return s && !/^(unknown|null|undefined|none)$/i.test(s) ? createHash('sha256').update(`sarvam-caller|${process.env.PHONE_SALT || 'shesh-dev-salt-change-me'}|${s}`).digest('hex').slice(0, 32) : ''; };
const callerOf = body => callerKey(body.caller ?? body.user_identifier ?? body.userIdentifier);

async function indexAdd(id) { const ix = (await store.loadAny('sarvam-index', 'calls')) || []; if (!ix.includes(id)) { ix.unshift(id); await store.saveAny('sarvam-index', 'calls', ix.slice(0, 100), TTL); } }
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
  if (caller && !st.caller) st.caller = caller;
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
        r = out(st, `${LINES.resume[lang]} ${last.say}`, lang);
      } else {
        st.conv = newConversation({ lang: 'auto', today });
        st.conv.replyLang = st.lang;
        r = out(st, LINES.start[st.lang], st.lang);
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
    const lang = LANG_OF(st.conv.replyLang);
    return { say: LINES.deleted[lang], language: lang, end_call: true };
  } else if (STOP.test(heard)) {
    note(st, 'caller', heard); st.ended = 'caller';
    r = out(st, LINES.bye[st.conv.replyLang] || LINES.bye['hi-IN'], LANG_OF(st.conv.replyLang), true);
  } else if (++st.turns > MAX_TURNS) {
    note(st, 'caller', heard); st.ended = 'long';
    r = out(st, LINES.long[LANG_OF(st.conv.replyLang)], LANG_OF(st.conv.replyLang), true);
  } else if (st.desk?.state === 'asked' && ['yes', 'no'].includes(classifyUtterance(heard, PHASES.CONSENT).kind)) {
    note(st, 'caller', heard);
    const lang = LANG_OF(st.conv.replyLang);
    if (classifyUtterance(heard, PHASES.CONSENT).kind === 'yes') {
      const C = await import('./cases.mjs'); const sum = st.conv.activeCase.summary || {};
      const made = await C.createFromHandoff({ issue: issueOf({}, sum), lang, record: null, summary: sum,
        origin: 'Sarvam phone call: identity NOT verified (no UAN, Aadhaar or OTP is taken on the phone)' });
      st.desk = { state: 'sent', caseId: made.id, at: now() };
      r = out(st, LINES.deskSent[lang](made.id.replaceAll('-', ' ')), lang);
    } else { st.desk = { state: 'declined', at: now() }; r = out(st, LINES.deskNo[lang], lang); }
  } else {
    note(st, 'caller', heard);
    if (st.desk?.state === 'asked') st.desk.state = 'skipped';   // they talked about something else: do not ask again
    const o = await turn(st.conv, heard, { understand });
    st.conv = o.conv;
    const hindi = o.replies.filter(Boolean).join(' ').trim() || 'कृपया फिर से बोलिए।';
    // English and Telugu from the checked fixed lines; anything without one is said in Hindi (no live translation).
    const g = await gateTranslate(hindi, st.conv.replyLang || 'hi-IN', async () => { throw new Error('no live translation on calls'); }, READBACK_PHRASES);
    // The first time a case is ready, offer to send it to the help desk (who verifies identity and files with the member).
    const ask = st.conv.activeCase && !st.desk ? ' ' + LINES.deskAsk[LANG_OF(g.lang)] : '';
    if (ask) st.desk = { state: 'asked' };
    r = out(st, g.text + ask, g.lang);
  }
  await store.saveAny('sarvam', id, st, TTL);
  if (st.consent && st.caller) await store.saveAny('sarvam-caller', st.caller, { id, at: st.lastAt }, RESUME_SEC);
  return r;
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
export async function recentCalls() {
  const ix = (await store.loadAny('sarvam-index', 'calls')) || [];
  const rows = await Promise.all(ix.map(async id => [id, await store.loadAny('sarvam', id)]));
  return rows.filter(([, st]) => st && st.consent).map(([id, st]) => ({
    id: id.length > 18 ? '…' + id.slice(-12) : id,
    started: st.startedAt || st.consentAt, last: st.lastAt, status: callStatus(st),
    language: LANG_OF(st.conv?.replyLang || st.lang), turns: st.turns || 0,
    caseId: st.conv?.activeCase?.id || null, deskCaseId: st.desk?.caseId || null, deskState: st.desk?.state || null, nextStep: st.conv?.activeCase?.ladder?.[0]?.hi || null,
    draft: st.conv?.session?.draft || null,
    waitingFor: st.said?.length ? st.said[st.said.length - 1].say : null,
    resumedFrom: st.resumedFrom ? '…' + st.resumedFrom.slice(-12) : null, resumedBy: st.resumedBy ? '…' + st.resumedBy.slice(-12) : null,
    log: st.log || [],
  }));
}

/* What Shesh decided on a call, for comparing with Sarvam's own transcript of what the agent said. */
export async function callLog(id) {
  const st = await store.loadAny('sarvam', String(id || ''));
  return st ? { consent: st.consent, turns: st.turns, said: st.said } : null;
}
