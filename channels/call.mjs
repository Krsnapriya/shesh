// Phone-call channel: a help desk enters a phone number, Shesh calls it and asks its questions by voice.
// Same decision path as the web app and WhatsApp (public/conversation.js), so the Breaker's results apply here too.
//
// Safety, before anything else:
// - Only a help desk can start a call: CALL_PIN is required, and the number must be on CALL_ALLOWED_NUMBERS.
//   A public "enter any number" box would let anyone make this site ring anyone.
// - A daily cap (CALL_DAILY_LIMIT, default 20) bounds the cost.
// - The caller hears who is calling, that it is a fictional demo, and who processes the audio, and must press 1.
// - Each answer is recorded by Twilio, fetched once for transcription and then DELETED from Twilio.
// - Shesh never stores the phone number: it is used once, in the request that places the call (Twilio's own call log keeps it).
// - Twilio webhooks must carry a valid X-Twilio-Signature (real mode).
//
// Env: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM (a non-Indian number: calls into India from +91 numbers fail),
//      CALL_PIN, CALL_ALLOWED_NUMBERS (comma-separated, E.164), CALL_DAILY_LIMIT, PUBLIC_ORIGIN.
//      CALL_MOCK=1 (or no Twilio account) runs a fake Twilio for tests and the simulator.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { newConversation, startDocument, turn, sanitize } from '../public/conversation.js';
import { PERSONAS, callDone } from '../public/personas.js';
import { caseSheet, enominationSheet, deathClaimSheet, loginSheet, sheetText } from '../public/helpsheet.js';
import { buildLadder } from '../public/casefile.js';
import { gateTranslate, toSpoken, speechChunks } from '../public/speech-text.js';
import { READBACK_PHRASES } from '../public/readback-i18n.js';
import * as store from './store.mjs';
import { startCallback, callbackStep, callbackReady, keypadReply, CALLBACK_LINES, foldCase } from '../public/resolution.js';
import * as ledger from './ledger.mjs';
// Handoff lines are fixed per language (public/resolution.js): spoken as written, never machine-translated.
async function sayFixed(st, text, lang, services, hindi) { st.log.push({ who: 'shesh', text, lang, fixed: true }); return voice(text, lang, services, hindi || text); }
import { createFromHandoff } from './cases.mjs';
import { startFiling, filingStep, filingWantsYesNo, filedLine, formView, formRecord, grievanceNo } from '../public/filing.js';

const SID = process.env.TWILIO_ACCOUNT_SID || '';
const TOKEN = process.env.TWILIO_AUTH_TOKEN || '';
const MOCK = process.env.CALL_MOCK === '1' || !SID;
const ORIGIN = (process.env.PUBLIC_ORIGIN || 'https://shesh-alpha.vercel.app').replace(/\/$/, '');
const SIGN_KEY = createHash('sha256').update('shesh-call-audio|' + (process.env.SESSION_KEY || process.env.CALL_PIN || 'dev')).digest();
const CALL_TTL = 3600;            // a call's state (transcript, case) lives one hour, then expires
const MAX_TURNS = 24;
export const outbox = [];         // fake Twilio only: calls placed and recordings deleted
// Exotel streams the caller's audio instead of recording it (channels/exotel.mjs): each answer is kept here, in memory,
// for its one transcription, then dropped, like a Twilio recording is fetched once and deleted.
export const localRecordings = new Map();
export function localRecording(bytes) {
  const k = randomBytes(9).toString('base64url'); localRecordings.set(k, bytes);
  setTimeout(() => localRecordings.delete(k), 120000).unref?.();
  return { RecordingUrl: 'local://' + k, RecordingSid: 'LOCAL' + k };
}
const carrierName = st => st?.carrier === 'exotel' ? 'Exotel' : 'Twilio';   // named in the consent line the caller hears

const allowed = () => String(process.env.CALL_ALLOWED_NUMBERS || '').split(',').map(s => normalizeNumber(s)).filter(Boolean);
export function normalizeNumber(raw) {
  const d = String(raw || '').replace(/[^\d+]/g, '');
  if (/^[6-9]\d{9}$/.test(d)) return '+91' + d;
  if (/^0[6-9]\d{9}$/.test(d)) return '+91' + d.slice(1);
  if (/^91[6-9]\d{9}$/.test(d)) return '+' + d;
  if (/^\+\d{8,15}$/.test(d)) return d;
  return '';
}
const mask = n => n ? n.slice(0, 3) + '•••••' + n.slice(-2) : '';
export function pinOk(pin) {
  // 'demo' only when no carrier at all is set up (tests, the simulator); a real Exotel-only server needs CALL_PIN.
  const want = process.env.CALL_PIN || (MOCK && (process.env.CALL_MOCK === '1' || !process.env.EXOTEL_ACCOUNT_SID) ? 'demo' : '');
  if (!want) return false;
  const a = createHash('sha256').update(String(pin || '')).digest(), b = createHash('sha256').update(want).digest();
  return timingSafeEqual(a, b);
}

export const callInfo = () => ({ mock: MOCK, personas: Object.values(PERSONAS).map(p => ({ id: p.id, label: p.label, who: p.who, group: p.group, lang: p.lang })),
  allowlist: allowed().length, pinSet: !!process.env.CALL_PIN, store: store.storeKind });
export function readiness() {
  const missing = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM', 'CALL_PIN', 'CALL_ALLOWED_NUMBERS', 'PUBLIC_ORIGIN'].filter(k => !process.env[k]);
  // A short PIN can be guessed through the start route; 8+ characters.
  if (process.env.CALL_PIN && process.env.CALL_PIN.length < 8) missing.push('CALL_PIN (at least 8 characters)');
  const s = store.productionReady(); return { ok: !missing.length && s.ok, missing: [...missing, ...(s.missing || [])] };
}

// ---------- Twilio REST (or the fake) ----------
const auth = () => 'Basic ' + Buffer.from(`${SID}:${TOKEN}`).toString('base64');
async function twilio(path, init = {}) {
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${SID}${path}`, { ...init, headers: { Authorization: auth(), ...(init.headers || {}) } });
  if (!r.ok && r.status !== 204) throw Object.assign(new Error(`Twilio ${r.status}: ${(await r.text()).slice(0, 160)}`), { status: 502 });
  return r.status === 204 ? null : r.json();
}
async function fetchRecording(url) {
  if (String(url).startsWith('local://')) { const b = localRecordings.get(String(url).slice(8)); if (!b) throw Object.assign(new Error('Recording expired'), { status: 410 }); return { bytes: b, mime: 'audio/wav' }; }
  if (MOCK) { const said = decodeURIComponent(String(url).replace(/^mock:\/\//, '')); return { bytes: Buffer.from('MOCK:' + said), mime: 'audio/wav' }; }
  if (!/^https:\/\/api\.twilio\.com\//.test(url)) throw Object.assign(new Error('Unexpected recording host'), { status: 400 });
  // A recording can take a moment to become available after <Record> ends: retry briefly on 404.
  let r; for (let i = 0; i < 4; i++) { r = await fetch(url + '.wav', { headers: { Authorization: auth() } }); if (r.status !== 404) break; await new Promise(ok => setTimeout(ok, 400)); }
  if (!r.ok) throw Object.assign(new Error(`Recording ${r.status}`), { status: 502 });
  return { bytes: Buffer.from(await r.arrayBuffer()), mime: 'audio/wav' };
}
async function deleteRecording(recSid) {
  if (!recSid) return;
  if (recSid.startsWith('LOCAL')) { localRecordings.delete(recSid.slice(5)); return; }
  if (MOCK) { outbox.push({ type: 'recording_deleted', sid: recSid }); return; }
  await twilio(`/Recordings/${encodeURIComponent(recSid)}.json`, { method: 'DELETE' });
}

// Twilio signs every webhook: HMAC-SHA1 over the full URL plus the sorted POST parameters.
export function signatureOk(fullUrl, params, header) {
  if (MOCK) return true;
  const data = fullUrl + Object.keys(params).sort().map(k => k + params[k]).join('');
  const want = createHmac('sha1', TOKEN).update(data).digest('base64');
  const a = Buffer.from(want), b = Buffer.from(String(header || ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- starting a call ----------
// opts (channels/exotel.mjs): { carrier, mock, ready, dial(number, id) → carrier call id }. Without opts: Twilio.
export async function startCall({ persona, to, pin }, services, opts = {}) {
  const MOCK_ = opts.mock ?? MOCK, ready = opts.ready || readiness;
  if (!pinOk(pin)) return { status: 403, body: { error: 'Wrong help-desk PIN.' } };
  const p = PERSONAS[persona]; if (!p) return { status: 400, body: { error: 'Pick one of the two demo personas.' } };
  const number = normalizeNumber(to);
  if (!number) return { status: 400, body: { error: 'That does not look like a phone number.' } };
  if (!MOCK_ && !allowed().includes(number)) return { status: 403, body: { error: 'This number is not on the help desk’s allowed list (CALL_ALLOWED_NUMBERS). Demo calls go only to numbers that agreed to receive them.' } };
  if (!MOCK_ && !ready().ok) return { status: 503, body: { error: 'Calling is not set up on this server.', missing: ready().missing } };
  if (!(await store.countToday('calls', Number(process.env.CALL_DAILY_LIMIT || 20)))) return { status: 429, body: { error: 'Today’s demo-call limit is reached.' } };
  const id = randomBytes(12).toString('base64url');
  await store.saveAny('call', id, { id, persona: p.id, status: 'dialing', log: [], misses: 0, turns: 0, to: mask(number), started: new Date().toISOString(), ...(opts.carrier ? { carrier: opts.carrier } : {}) }, CALL_TTL);
  if (opts.dial) { const sid = await opts.dial(number, id); const st = await store.loadAny('call', id); st.callSid = sid; await store.saveAny('call', id, st, CALL_TTL); return { status: 200, body: { id, to: mask(number), carrier: opts.carrier, ...(MOCK_ ? { mock: true } : {}) } }; }
  if (MOCK) { outbox.push({ type: 'call', id, to: mask(number) }); return { status: 200, body: { id, mock: true, to: mask(number) } }; }
  const form = new URLSearchParams({ To: number, From: process.env.TWILIO_FROM, Url: `${ORIGIN}/api/call/voice?id=${id}`, Method: 'POST',
    StatusCallback: `${ORIGIN}/api/call/status?id=${id}`, StatusCallbackMethod: 'POST', Timeout: '30', TimeLimit: '600' });
  const r = await twilio('/Calls.json', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
  const st = await store.loadAny('call', id); st.callSid = r.sid; await store.saveAny('call', id, st, CALL_TTL);
  return { status: 200, body: { id, to: mask(number) } };
}

// ---------- TwiML ----------
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const wrap = body => `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;
// A VAANI sentence that was not ready in time leaves a marker (see voice). At the top level the call plays what is
// ready, a short cached "one moment", and Twilio comes back to /api/call/more for the rest, followed by the verbs that
// were to come after it. Inside a <Gather> (no <Redirect> allowed there) the rest is read by Twilio's own voice.
const WAIT_RX = /\u0001wait:([A-Za-z0-9_-]+)\u0001/;
async function xml(verbs) {
  for (let i = 0; i < verbs.length; i++) {
    const m = WAIT_RX.exec(verbs[i]); if (!m) continue;
    const w = await store.loadAny('wait', m[1]);
    if (!w || !verbs[i].endsWith(m[0])) { verbs[i] = verbs[i].replace(m[0], w ? polly(w) : ''); i--; continue; }
    w.tail = verbs.slice(i + 1); await store.saveAny('wait', m[1], w, CALL_TTL);
    return wrap(verbs.slice(0, i).join('') + verbs[i].slice(0, m.index) + await waitVerbs(m[1], w.lang, w.fillerOk));
  }
  return wrap(verbs.join(''));
}
const hangup = (verbs = []) => xml([...verbs, '<Hangup/>']);

// Shesh's voice: synthesised now (so Twilio's fetch is a cache hit), served from a short-lived signed URL.
// If the voice provider is down, Twilio's own Hindi voice reads the Hindi text instead, so the call never goes silent.
async function playUrl(c, lang) {
  const k = createHash('sha256').update(lang + '|' + c).digest('hex').slice(0, 24);
  await store.saveAny('aud', k, { text: c, lang }, CALL_TTL);
  const e = Math.floor(Date.now() / 1000) + CALL_TTL; const s = createHmac('sha256', SIGN_KEY).update(k + '.' + e).digest('base64url');
  return `<Play>${esc(`${ORIGIN}/api/call/audio?k=${k}&e=${e}&s=${s}`)}</Play>`;
}
const polly = w => `<Say language="hi-IN" voice="Polly.Aditi">${esc(toSpoken(w.lang === 'hi-IN' ? w.chunks.join(' ') : w.fallback))}</Say>`;
// Spoken while a VAANI sentence is still rendering; tools/vaani-local.sh renders these at start-up.
export const WAIT_LINES = Object.freeze({ 'hi-IN': 'एक पल।', 'te-IN': 'ఒక్క క్షణం.', 'kn-IN': 'ಒಂದು ಕ್ಷಣ.', 'en-IN': 'One moment.' });
const MAX_WAIT_ROUNDS = 3;        // about 3 × 9 s; then Twilio's own voice reads the rest
async function fillerReady(lang, services) {
  try { await services.speakText(WAIT_LINES[lang] || WAIT_LINES['hi-IN'], lang); return true; } catch { return false; }
}
async function waitVerbs(token, lang, fillerOk) {
  const filler = fillerOk ? await playUrl(WAIT_LINES[lang] || WAIT_LINES['hi-IN'], lang) : '<Pause length="1"/>';
  return filler + `<Redirect method="POST">${esc(`${ORIGIN}/api/call/more?w=${token}`)}</Redirect>`;
}
// Renders the given sentences within the voice budget. Returns <Play>s for the ready prefix and, from the first
// sentence that missed the budget, a wait marker whose record holds the rest.
async function renderOrWait(chunks, lang, services, fallback, rounds = 0) {
  const got = await Promise.allSettled(chunks.map(c => services.speakText(c, lang)));
  const first = got.findIndex(g => g.status === 'rejected');
  if (first !== -1 && !got[first].reason?.timedOut) throw got[first].reason;      // provider down: not worth waiting
  const ready = await Promise.all(chunks.slice(0, first === -1 ? chunks.length : first).map(c => playUrl(c, lang)));
  if (first === -1) return { plays: ready.join(''), rest: null };
  return { plays: ready.join(''), rest: { chunks: chunks.slice(first), lang, fallback, rounds } };
}
async function voice(text, lang, services, hindiFallback) {
  try {
    // VAANI voices slowly, so each sentence is its own clip: fixed sentences come from its cache; a new one renders
    // within the budget, or Twilio waits for it (WAIT_RX above).
    const isVaani = services.providerInfo?.().provider === 'vaani';
    const max = isVaani ? 1 : 450;
    const chunks = lang === 'hi-IN' ? speechChunks(toSpoken(text), max) : speechChunks(text, max);
    if (isVaani) {
      const r = await renderOrWait(chunks, lang, services, hindiFallback || text);
      if (!r.rest) return r.plays;
      const token = randomBytes(12).toString('base64url');
      await store.saveAny('wait', token, { ...r.rest, fillerOk: await fillerReady(lang, services) }, CALL_TTL);
      return r.plays + '\u0001wait:' + token + '\u0001';
    }
    // All chunks at once: Twilio waits at most 15 s for the webhook's answer.
    return (await Promise.all(chunks.map(async c => { await services.speakText(c, lang); return playUrl(c, lang); }))).join('');
  } catch {
    return `<Say language="hi-IN" voice="Polly.Aditi">${esc(toSpoken(hindiFallback || text))}</Say>`;
  }
}
// Twilio came back for sentences that were still rendering (see xml). Plays what is ready now, then the verbs that
// were to follow; after MAX_WAIT_ROUNDS Twilio's own voice reads what is left.
export async function onMore(token, services) {
  const w = await store.loadAny('wait', token); if (!w) return hangup();
  await store.forgetAny('wait', token);
  const tail = w.tail || [];
  if (w.rounds + 1 >= MAX_WAIT_ROUNDS) return xml([polly(w), ...tail]);
  let r; try { r = await renderOrWait(w.chunks, w.lang, services, w.fallback, w.rounds + 1); } catch { return xml([polly(w), ...tail]); }
  if (!r.rest) return xml([r.plays, ...tail]);
  const next = randomBytes(12).toString('base64url');
  const fillerOk = await fillerReady(w.lang, services);
  await store.saveAny('wait', next, { ...r.rest, tail, fillerOk }, CALL_TTL);
  return wrap(r.plays + await waitVerbs(next, w.lang, fillerOk));
}
export async function audioFor(q, services) {
  const k = String(q.get('k') || ''), e = Number(q.get('e') || 0), s = String(q.get('s') || '');
  const want = createHmac('sha256', SIGN_KEY).update(k + '.' + e).digest('base64url');
  if (!k || e < Date.now() / 1000 || want.length !== s.length || !timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
  const rec = await store.loadAny('aud', k); if (!rec) return null;
  const a = await services.speakText(rec.text, rec.lang);
  return { bytes: Buffer.from(a.audio, 'base64'), type: a.codec === 'mpeg' ? 'audio/mpeg' : 'audio/wav' };
}

// During yes/no questions (handoff, callback) keys 1 and 2 also end the recording: Twilio sends the key as Digits.
const listen = (id, keys = '#') => `<Record action="${esc(`${ORIGIN}/api/call/turn?id=${id}`)}" method="POST" maxLength="25" timeout="3" playBeep="false" trim="trim-silence" finishOnKey="${keys}"/>` +
  `<Redirect method="POST">${esc(`${ORIGIN}/api/call/noinput?id=${id}`)}</Redirect>`;
// Ends the call only as a short command: "रहने दो" means "skip this question" to the engine, and a long story that
// quotes someone ("उन्होंने कहा फ़ोन रख दो") is a story, not a command.
const STOP_RX = /band\s*karo|बंद\s*करो|फ़ोन\s*रख|फोन\s*रख|stop\s*the\s*call|ఆపు|ఆపండి|ఫోన్\s*పెట్టేయ/i;
const isStop = t => t.split(/\s+/).length <= 5 && STOP_RX.test(t);
const INTRO = 'नमस्ते, मैं शेष हूँ, PF के अटके पैसे में मदद करने वाली आवाज़। यह एक काल्पनिक डेमो कॉल है, इसमें अपना असली नाम या नंबर मत बोलिए। आपकी आवाज़ समझने के लिए Twilio और {P} तक जाती है, और समझते ही रिकॉर्डिंग मिटा दी जाती है। आगे बढ़ना हो तो 1 दबाइए। नहीं तो फ़ोन रख दीजिए।';

async function say(st, hindi, services) {
  // The language the caller is actually speaking (the engine follows it), else the persona's.
  const target = st.conv?.replyLang || PERSONAS[st.persona].lang;
  const g = target === 'hi-IN' ? { text: hindi, lang: 'hi-IN' } : await gateTranslate(hindi, target, async (t, target) => (await services.translateText(t, target)).text, READBACK_PHRASES).catch(() => ({ text: hindi, lang: 'hi-IN' }));
  st.log.push({ who: 'shesh', text: g.text, lang: g.lang, ...(g.lang !== 'hi-IN' ? { hindi } : {}) });
  return voice(g.text, g.lang, services, hindi);
}

/* Incoming call (Twilio webhook, signed). The caller's number is only used for a daily per-caller limit (HMAC'd by
 * store.mjs) and is never written to the call state. There is no lookup of the caller: every incoming call plays the
 * fictional demo record named by INBOUND_PERSONA, and the intro says it is a fictional demo before anything else. */
export async function onIncoming(params, services, opts = {}) {
  const busy = `<Say language="hi-IN" voice="Polly.Aditi">माफ़ कीजिए, आज के डेमो कॉल पूरे हो गए। कल फिर से कॉल कीजिए।</Say>`;
  const from = String(params.From || '');
  if (from && await store.overSenderLimit(from, Number(process.env.CALL_CALLER_DAILY || 3))) return hangup([busy]);
  if (!(await store.countToday('calls', Number(process.env.CALL_DAILY_LIMIT || 20)))) return hangup([busy]);
  const p = PERSONAS[process.env.INBOUND_PERSONA] || PERSONAS.ramesh;
  const id = randomBytes(12).toString('base64url');
  await store.saveAny('call', id, { id, persona: p.id, direction: 'inbound', status: 'ringing', log: [], misses: 0, turns: 0, to: 'incoming caller', started: new Date().toISOString(), ...(opts.carrier ? { carrier: opts.carrier } : {}) }, CALL_TTL);
  if (MOCK && !opts.carrier) outbox.push({ type: 'incoming', id });
  if (opts.onId) opts.onId(id);
  return onVoice(id, services);
}

/* Real callback: the help desk re-enters the citizen's number (PIN, allowed list, daily cap, exactly like an intake
 * call). Shesh never kept the number from the first call, and keeps only the masked form of this one. */
export async function startCallbackCall({ caseId, to, pin }, services, opts = {}) {
  const MOCK_ = opts.mock ?? MOCK, carrierReady = opts.ready || readiness;
  if (!pinOk(pin)) return { status: 403, body: { error: 'Wrong help-desk PIN.' } };
  const number = normalizeNumber(to);
  if (!number) return { status: 400, body: { error: 'That does not look like a phone number.' } };
  const events = await ledger.read(String(caseId || ''));
  if (!events.length) return { status: 404, body: { error: 'Case not found or expired.' } };
  const c = foldCase(events);
  const ready = callbackReady(c); if (!ready.ok) return { status: 409, body: { error: ready.error } };
  if (!MOCK_ && !allowed().includes(number)) return { status: 403, body: { error: 'This number is not on the help desk’s allowed list (CALL_ALLOWED_NUMBERS).' } };
  if (!MOCK_ && !carrierReady().ok) return { status: 503, body: { error: 'Calling is not set up on this server.', missing: carrierReady().missing } };
  if (!(await store.countToday('calls', Number(process.env.CALL_DAILY_LIMIT || 20)))) return { status: 429, body: { error: 'Today’s demo-call limit is reached.' } };
  const id = randomBytes(12).toString('base64url');
  const lang = CALLBACK_LINES[c.lang] ? c.lang : 'hi-IN';
  await store.saveAny('call', id, { id, kind: 'callback', caseRef: c.id, lang, message: ready.message || null, ...(opts.carrier ? { carrier: opts.carrier } : {}), persona: PERSONAS[c.persona] ? c.persona : (lang === 'te-IN' ? 'lakshmi' : 'ramesh'), status: 'dialing', log: [], misses: 0, turns: 0, to: mask(number), started: new Date().toISOString() }, CALL_TTL);
  if (opts.dial) { const sid = await opts.dial(number, id); const st = await store.loadAny('call', id); st.callSid = sid; await store.saveAny('call', id, st, CALL_TTL); return { status: 200, body: { id, to: mask(number), carrier: opts.carrier, ...(MOCK_ ? { mock: true } : {}) } }; }
  if (MOCK) { outbox.push({ type: 'callback', id, caseId: c.id, to: mask(number) }); return { status: 200, body: { id, mock: true, to: mask(number) } }; }
  const form = new URLSearchParams({ To: number, From: process.env.TWILIO_FROM, Url: `${ORIGIN}/api/call/voice?id=${id}`, Method: 'POST',
    StatusCallback: `${ORIGIN}/api/call/status?id=${id}`, StatusCallbackMethod: 'POST', Timeout: '30', TimeLimit: '300' });
  const r = await twilio('/Calls.json', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
  const st = await store.loadAny('call', id); st.callSid = r.sid; await store.saveAny('call', id, st, CALL_TTL);
  return { status: 200, body: { id, to: mask(number) } };
}
async function callbackTurn(st, text, services) {
  const hindi = callbackStep({ ...st.cb, lang: 'hi-IN' }, text);
  const r = callbackStep(st.cb, text); st.cb = r.cb;
  if (!r.event) { const v = await sayFixed(st, r.say, st.cb.lang, services, hindi.say); await store.saveAny('call', st.id, st, CALL_TTL); return xml([v, listen(st.id, '12#')]); }
  let line = r.say, lineHi = hindi.say;
  try {
    const events = await ledger.read(st.caseRef);
    await ledger.append(st.caseRef, { actor: 'callback', type: r.event.type, data: { ...r.event.data, via: 'phone' } }, events.length);
    st.callbackResult = r.event.data.outcome;
  } catch (e) {
    console.error('callback: not recorded', e?.message); st.callbackResult = 'not_recorded';
    line = (CALLBACK_LINES[st.cb.lang] || CALLBACK_LINES['hi-IN']).human; lineHi = CALLBACK_LINES['hi-IN'].human;
  }
  st.cb = null; st.status = 'done';
  const v = await sayFixed(st, line, r.cb.lang, services, lineHi); await store.saveAny('call', st.id, st, CALL_TTL);
  return hangup([v]);
}

export async function onVoice(id, services) {
  const st = await store.loadAny('call', id); if (!st) return hangup();
  st.status = 'answered';
  let v;
  const named = t => t.replace(/Twilio/g, carrierName(st));
  if (st.kind === 'callback') v = await sayFixed(st, named((CALLBACK_LINES[st.lang] || CALLBACK_LINES['hi-IN']).intro), st.lang, services, named(CALLBACK_LINES['hi-IN'].intro));
  else v = await say(st, named(INTRO).replace('{P}', services.providerInfo?.().name || 'VAANI'), services); await store.saveAny('call', id, st, CALL_TTL);
  return xml([`<Gather numDigits="1" timeout="8" method="POST" action="${esc(`${ORIGIN}/api/call/consent?id=${id}`)}">${v}</Gather>`,
    `<Say language="hi-IN" voice="Polly.Aditi">कोई बटन नहीं दबाया गया। धन्यवाद।</Say>`, '<Hangup/>']);
}

export async function onConsent(id, params, services) {
  const st = await store.loadAny('call', id); if (!st) return hangup();
  if (String(params.Digits || '') !== '1') { await store.forgetAny('call', id); return hangup([`<Say language="hi-IN" voice="Polly.Aditi">ठीक है। कुछ भी नहीं रखा गया। धन्यवाद।</Say>`]); }
  if (st.kind === 'callback') {
    st.consentAt = new Date().toISOString(); st.status = 'in_progress';
    const s = startCallback(st.caseRef, st.lang, st.message); st.cb = s.cb;
    const v = await sayFixed(st, s.say, s.cb.lang, services, startCallback(st.caseRef, 'hi-IN', st.message).say);
    await store.saveAny('call', id, st, CALL_TTL); return xml([v, listen(id, '12#')]);
  }
  const p = PERSONAS[st.persona];
  st.consentAt = new Date().toISOString(); st.status = 'in_progress';
  let conv = newConversation({ today: new Date().toISOString().slice(0, 10), lang: p.lang });
  const o = startDocument(conv, { ...p.record, source: 'record' });
  st.conv = o.conv;
  return reply(st, o, services);
}

async function reply(st, o, services) {
  // Never answer with silence: if the engine had nothing to say, the question that is waiting is asked again.
  const hindi = o.replies.filter(Boolean).join(' ') || st.conv?.session?.lastReply || 'अपनी बात फिर से बताइए।';
  const verbs = [await say(st, hindi, services)];
  for (const e of o.effects || []) {
    // "सुनाओ": the complaint text is read out on the call (capped; the full text is on the help desk's screen).
    if (e.type === 'read_draft' && e.draft) { const lang = e.language === 'en-IN' ? 'en-IN' : 'hi-IN'; st.log.push({ who: 'shesh', text: '(reads the complaint text)', lang }); verbs.push(await voice(String(e.draft).slice(0, 1200), lang, services, e.draft)); }
    // Sheets promised on the call ("पर्चा भेज दिया") go to the help desk's screen.
    if (e.type === 'sheet' && e.kind !== 'case') { const sh = e.kind === 'enomination' ? enominationSheet(e.plan) : e.kind === 'death' ? deathClaimSheet() : e.kind === 'login' ? loginSheet(e.topic) : null; if (sh) (st.sheets ||= []).push(sheetText(sh)); }
  }
  st.turns++;
  // Before hanging up: fill the complaint form by voice, every field confirmed by the caller, then ask to file it
  // (public/filing.js; ResolutionLock's M and A come from the problem field and the consent question).
  if (callDone(st.conv) && !st.filing && !st.filingDone && st.turns < MAX_TURNS) {
    const p = PERSONAS[st.persona]; const summary = st.conv.activeCase?.summary;
    const fs = startFiling({ member: p.member, record: p.record, summary, lang: p.lang });
    st.filing = fs.f; verbs.push(await sayFixed(st, fs.say, fs.f.lang, services, startFiling({ member: p.member, record: p.record, summary, lang: 'hi-IN' }).say));
    await store.saveAny('call', st.id, st, CALL_TTL);
    return xml([...verbs, listen(st.id, filingWantsYesNo(st.filing) ? '12#' : '#')]);
  }
  if (callDone(st.conv) || st.turns >= MAX_TURNS) {
    st.status = 'done'; st.outputs = outputs(st.conv, st.sheets);
    verbs.push(await say(st, 'आपका केस और मददगार के लिए पर्चा हेल्प डेस्क की स्क्रीन पर भेज दिया है। धन्यवाद, नमस्ते।', services));
    await store.saveAny('call', st.id, st, CALL_TTL);
    return hangup(verbs);
  }
  await store.saveAny('call', st.id, st, CALL_TTL);
  return xml([...verbs, listen(st.id)]);
}

export async function onTurn(id, params, services) {
  const st = await store.loadAny('call', id); if (!st || (!st.conv && !st.cb)) return hangup();
  const p = PERSONAS[st.persona];
  const yesNo = (st.filing && filingWantsYesNo(st.filing)) || st.cb;
  const key = yesNo ? keypadReply(params.Digits, st.filing || st.cb) : '';
  let heard = { transcript: '' }; const t0 = Date.now(); const tm = {};
  try {
    if (params.RecordingUrl && !key) {
      const { bytes, mime } = await fetchRecording(String(params.RecordingUrl)); tm.fetchMs = Date.now() - t0;
      heard = await services.transcribeAudio(bytes, mime, p.lang === 'hi-IN' ? 'auto' : p.lang); tm.sttMs = Date.now() - t0 - tm.fetchMs;
    }
  } finally {
    // Deleted whatever happens above: the transcript is all Shesh keeps.
    try { await deleteRecording(String(params.RecordingSid || '')); } catch (e) { console.error('call: recording not deleted', e?.message); st.recordingNotDeleted = true; }
  }
  if (key) { st.log.push({ who: 'caller', text: `[pressed ${params.Digits}]` }); return st.cb ? callbackTurn(st, key, services) : filingTurn(st, key, services); }
  const text = sanitize(String(heard.transcript || '')).text.trim();
  // Silence or noise during a yes/no question counts as an unclear answer (twice → a person takes over).
  if (!text && (st.filing || st.cb)) return st.cb ? callbackTurn(st, '', services) : filingTurn(st, '', services);
  if (!text) return reprompt(st, services, 'आवाज़ साफ नहीं आई। एक बार फिर बोलिए।');
  st.misses = 0; st.log.push({ who: 'caller', text });
  if (isStop(text)) { st.status = 'stopped'; const v = await say(st, 'ठीक है, कॉल बंद कर रही हूँ। धन्यवाद।', services); await store.saveAny('call', id, st, CALL_TTL); return hangup([v]); }
  if (st.cb) return callbackTurn(st, text, services);
  if (st.filing) return filingTurn(st, text, services);
  const t1 = Date.now();
  const o = await turn(st.conv, text, { understand: services.understand, lang: heard.language_code || null, prob: heard.language_probability ?? 1 });
  st.conv = o.conv; tm.understandMs = Date.now() - t1;
  // Time per stage, so the first real call reports real numbers (Twilio hangs up on webhooks slower than 15 s).
  const t2 = Date.now(); st.timing = tm;
  const x = await reply(st, o, services);
  tm.speakMs = Date.now() - t2; tm.totalMs = Date.now() - t0; if (!MOCK || (st.carrier && process.env.CALL_MOCK !== '1')) console.log('call-timing', JSON.stringify(tm)); await store.saveAny('call', st.id, st, CALL_TTL);
  return x;
}

async function filingTurn(st, text, services) {
  const hindi = filingStep({ ...st.filing, lang: 'hi-IN' }, text);   // Hindi twin, for the provider-down fallback voice
  const r = filingStep(st.filing, text); st.filing = r.f;
  if (!r.done) { const v = await sayFixed(st, r.say, r.f.lang, services, hindi.say); await store.saveAny('call', st.id, st, CALL_TTL); return xml([v, listen(st.id, filingWantsYesNo(r.f) ? '12#' : '#')]); }
  st.filing = null; st.filingDone = true; st.form = formView(r.f); st.status = 'done'; st.outputs = outputs(st.conv, st.sheets);
  let line = r.say, lineHi = hindi.say;
  if (r.filed) {
    const p = PERSONAS[st.persona];
    const made = await createFromHandoff({ issue: r.f.issue, lang: p.lang, record: p.record, summary: st.conv.activeCase?.summary, origin: 'fictional member record (phone call)', persona: p.id, form: formRecord(r.f) });
    st.caseRef = made.id; st.grievanceNo = grievanceNo(made.id); if (st.outputs) st.outputs.authorityCase = made.id; line = filedLine(made.id, r.f.lang); lineHi = filedLine(made.id, 'hi-IN');
  }
  const v = await sayFixed(st, line, r.f.lang, services, lineHi); await store.saveAny('call', st.id, st, CALL_TTL);
  return hangup([v]);
}

export async function onNoInput(id, services) {
  const st = await store.loadAny('call', id); if (!st) return hangup();
  if (st.cb) return callbackTurn(st, '', services);
  if (st.filing) return filingTurn(st, '', services);
  return reprompt(st, services, 'मुझे आपकी आवाज़ नहीं आई। ' + (st.conv?.session?.lastReply || 'जवाब बोलिए।'));
}
async function reprompt(st, services, hindi) {
  st.misses = (st.misses || 0) + 1;
  if (st.misses > 2) { st.status = 'no_answer'; const v = await say(st, 'लगता है लाइन साफ नहीं है। हेल्प डेस्क आपको फिर से कॉल करेगा। धन्यवाद।', services); await store.saveAny('call', st.id, st, CALL_TTL); return hangup([v]); }
  const v = await say(st, hindi, services); await store.saveAny('call', st.id, st, CALL_TTL);
  return xml([v, listen(st.id)]);
}

export async function onStatus(id, params) {
  const st = await store.loadAny('call', id); if (!st) return;
  const s = String(params.CallStatus || '');
  if (['busy', 'no-answer', 'failed', 'canceled'].includes(s)) st.status = s;
  if (s === 'completed' && !['done', 'stopped', 'no_answer'].includes(st.status)) st.status = st.consentAt ? 'hung_up' : 'declined';
  await store.saveAny('call', id, st, CALL_TTL);
}

// What the help desk sees: the transcript (already redacted) and, once the case is open, the case and the helper sheet.
function outputs(conv, extra = []) {
  if (!conv?.activeCase) return extra.length ? { caseId: null, steps: [], draft: '', sheet: extra.join('\n\n') } : null;
  const c = conv.activeCase;
  return { caseId: c.id, steps: buildLadder(c).map(r => r.title), draft: conv.session?.draft || '', sheet: [sheetText(caseSheet(c)), ...extra].join('\n\n') };
}
export async function callLog(id, pin) {
  if (!pinOk(pin)) return { status: 403, body: { error: 'Wrong help-desk PIN.' } };
  const st = await store.loadAny('call', id); if (!st) return { status: 404, body: { error: 'Call not found or expired.' } };
  return { status: 200, body: { status: st.status, direction: st.direction || 'outbound', kind: st.kind || 'intake', caseRef: st.caseRef || null, grievanceNo: st.grievanceNo || null, form: st.filing ? formView(st.filing) : st.form || null, callbackResult: st.callbackResult || null, persona: st.persona, to: st.to, log: st.log, outputs: st.kind === 'callback' ? null : (st.outputs || outputs(st.conv, st.sheets || [])), recordingNotDeleted: !!st.recordingNotDeleted, timing: st.timing || null } };
}
