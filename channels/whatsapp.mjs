// WhatsApp channel: a worker sends a voice note, a screenshot or a passbook photo; Shesh replies with a voice note + text.
// Same decision path as the web app (public/conversation.js), so the Breaker's results apply here too.
// Env: WA_TOKEN, WA_PHONE_NUMBER_ID, WA_VERIFY_TOKEN, WA_APP_SECRET, PUBLIC_ORIGIN; WA_MOCK=1 for the simulator (no Meta account needed).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { newConversation, startDocument, addStatement, addLedger, turn } from '../public/conversation.js';
import { classifyUtterance, PHASES } from '../public/meaninglock.js';
import { parseStatementText } from '../public/reconcile.js';
import { nextStep, buildLadder, shareLink, rtiDraft, hrMessage } from '../public/casefile.js';
import { caseSheet, enominationSheet, deathClaimSheet, loginSheet, sheetText } from '../public/helpsheet.js';
import { gateTranslate, toSpoken, speechChunks } from '../public/speech-text.js';
import { READBACK_PHRASES } from '../public/readback-i18n.js';
import * as store from './store.mjs';

const GRAPH = `https://graph.facebook.com/${process.env.WA_GRAPH_VERSION || 'v23.0'}`;
const MOCK = process.env.WA_MOCK === '1' || !process.env.WA_TOKEN;
const ORIGIN = process.env.PUBLIC_ORIGIN || 'https://shesh-alpha.vercel.app';
// The simulator's fictional passbooks are dated November 2026; real traffic always uses today.
const today = () => (MOCK && process.env.SHESH_TODAY) || new Date().toISOString().slice(0, 10);
export const outbox = [];   // simulator only

// ---------- Meta Graph client (or the simulator) ----------
const here = p => fileURLToPath(new URL(p, import.meta.url));
const SIM_IMAGES = { claim: '../public/sample-screenshot.png', passbook: '../public/sample-passbook.png', passbook2: '../public/sample-passbook-2.png', epfo: '../public/sample-epfo.png' };
async function graph(path, init = {}) {
  const r = await fetch(`${GRAPH}${path}`, { signal: AbortSignal.timeout(10000), ...init, headers: { Authorization: `Bearer ${process.env.WA_TOKEN}`, ...(init.headers || {}) } });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j?.error?.message || `WhatsApp HTTP ${r.status}`), { status: 502 }); return j;
}
async function downloadMedia(id) {
  if (MOCK) {
    if (id.startsWith('sim-voice:')) return { bytes: Buffer.from('MOCK:' + Buffer.from(id.slice(10), 'base64url').toString('utf8')), mime: 'audio/ogg' };
    if (id.startsWith('sim-image:')) return { bytes: readFileSync(here(SIM_IMAGES[id.slice(10)] || SIM_IMAGES.claim)), mime: 'image/png' };
    throw new Error('unknown simulated media');
  }
  const meta = await graph(`/${encodeURIComponent(id)}`);
  const r = await fetch(meta.url, { signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${process.env.WA_TOKEN}` } });
  if (!r.ok) throw new Error(`media download HTTP ${r.status}`);
  return { bytes: Buffer.from(await r.arrayBuffer()), mime: meta.mime_type || 'application/octet-stream' };
}
async function send(to, message) {
  if (MOCK) { outbox.push({ to, ...message }); return; }
  await graph(`/${process.env.WA_PHONE_NUMBER_ID}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...message }) });
}
// WhatsApp caps a text at 4,096 characters. Long texts (helper sheets) are split between lines, never inside a word or a Devanagari syllable.
export function splitText(body, max = 3800) {
  const parts = []; let cur = '';
  for (const line of String(body).split('\n')) {
    if (cur && cur.length + 1 + line.length > max) { parts.push(cur); cur = ''; }
    if (line.length > max) { for (const w of line.split(' ')) { if (cur && cur.length + 1 + w.length > max) { parts.push(cur); cur = ''; } cur = cur ? `${cur} ${w}` : w; } }
    else cur = cur ? `${cur}\n${line}` : line;
  }
  if (cur) parts.push(cur);
  return parts;
}
async function sendText(to, body) { for (const part of splitText(body)) await send(to, { type: 'text', text: { body: part, preview_url: false } }); }
async function sendVoice(to, mp3) {
  if (MOCK) { outbox.push({ to, type: 'audio', audio: { bytes: mp3.length, mime: 'audio/mpeg' } }); return; }
  const form = new FormData(); form.append('messaging_product', 'whatsapp'); form.append('type', 'audio/mpeg');
  form.append('file', new Blob([mp3], { type: 'audio/mpeg' }), 'shesh.mp3');
  const { id } = await graph(`/${process.env.WA_PHONE_NUMBER_ID}/media`, { method: 'POST', body: form });
  await send(to, { type: 'audio', audio: { id } });
}
async function sendButtons(to, body, buttons) {
  await send(to, { type: 'interactive', interactive: { type: 'button', body: { text: body }, action: { buttons: buttons.map(([id, title]) => ({ type: 'reply', reply: { id, title } })) } } });
}

// ---------- consent and deletion (DPDP-style: informed, specific, revocable) ----------
const consentText = (p = { providerName: 'VAANI', trainsOnData: false }) => 'नमस्ते, मैं शेष हूँ। मैं आपके PF का अटका पैसा ढूँढने में मदद करती हूँ।\n\n' +
  `शुरू करने से पहले: आपकी आवाज़ और भेजी गई फ़ोटो समझने के लिए ${p.providerName} को भेजी जाती है।${p.trainsOnData ? ` इस डेमो के मुफ़्त प्लान में ${p.providerName} इसे अपने AI को बेहतर बनाने के लिए रख सकता है और लोग इसे पढ़ सकते हैं, इसलिए असली जानकारी मत भेजिए।` : ''}` + ' आपकी बातचीत और केस ' + store.retentionDays + ' दिन तक रखा जाता है, फिर अपने-आप मिट जाता है। आपका फ़ोन नंबर हम सीधे नहीं रखते।\n' +
  'कभी भी "मेरा डेटा हटाओ" लिखिए या बोलिए, सब तुरंत मिट जाएगा।\n\nOTP, पासवर्ड या पूरा खाता नंबर कभी मत भेजिए।';
const DELETE = /(data|डेटा|डाटा)\s*(hatao|हटाओ|mitao|मिटाओ|delete|डिलीट)|delete my data|forget me/i;
const STOP = /^(stop|बंद करो|band karo)$/i;

// ---------- one inbound message ----------
export async function handleMessage(msg, services) {
  const from = msg.from;
  if (await store.seenBefore(msg.id)) return;
  if (await store.overSenderLimit(from)) return;   // silently: replying would cost more
  let rec = await store.load(from);
  const typed = msg.type === 'text' ? msg.text?.body || '' : msg.type === 'interactive' ? (msg.interactive?.button_reply?.id || '') : msg.type === 'button' ? msg.button?.payload || '' : '';

  if (DELETE.test(typed)) { await store.forget(from); return sendText(from, 'आपका सारा डेटा और केस मिटा दिया गया है। फिर से शुरू करना हो तो कोई भी संदेश भेजिए।'); }
  if (!rec?.consentAt) {
    // Nothing is transcribed or read before consent: a voice note sent first is not sent to the speech provider.
    if (typed === 'consent_no' || (rec?.asked && typed && classifyUtterance(typed, PHASES.CONSENT).kind === 'no')) { await store.forget(from); return sendText(from, 'ठीक है। आपका कुछ भी नहीं रखा गया। जब चाहें "नमस्ते" भेजकर शुरू कर सकते हैं।'); }
    const yes = typed === 'consent_yes' || (typed && classifyUtterance(typed, PHASES.CONSENT).kind === 'yes' && rec?.asked);
    if (!yes) { await store.save(from, { asked: true }); return sendButtons(from, consentText(services.providerInfo?.()), [['consent_yes', 'हाँ, शुरू करें'], ['consent_no', 'नहीं']]); }
    rec = { consentAt: new Date().toISOString().slice(0, 10), conv: newConversation({ today: today() }) };
    await store.save(from, rec);
    return reply(from, rec, { replies: ['धन्यवाद। अपने PF क्लेम का स्क्रीनशॉट भेजिए, या बोलकर बताइए कि क्या हुआ। आवाज़ वाला संदेश भेजने के लिए माइक दबाकर बोलिए।'], effects: [] }, services);
  }
  if (STOP.test(typed.trim())) return sendText(from, 'ठीक है, रुक गई। जब चाहें फिर से संदेश भेजिए। डेटा मिटाना हो तो "मेरा डेटा हटाओ" लिखिए।');

  const conv = { ...rec.conv, today: today() };
  let o;
  try {
    if (msg.type === 'audio') {
      const { bytes, mime } = await downloadMedia(msg.audio.id);
      const lang = conv.langMode === 'auto' ? 'auto' : conv.replyLang;
      const heard = await services.transcribeAudio(bytes, mime, lang);
      if (!heard.transcript.trim()) return sendText(from, 'आवाज़ साफ नहीं आई। एक बार फिर बोलकर भेजिए।');
      await sendText(from, `🎙 मैंने सुना: “${heard.transcript}”\n(गलत सुना हो तो फिर से बोलिए)`);
      o = await turn(conv, heard.transcript, { understand: services.understand, lang: heard.language_code, prob: heard.language_probability ?? 1 });
    } else if (msg.type === 'image') {
      o = await handleImage(conv, msg.image, services);
    } else if (typed) {
      const sms = /credited|cr\.|deposited|जमा/i.test(typed) && /(a\/c|acct|account|खाता|xx\d)/i.test(typed) ? parseStatementText(typed, new Date().getUTCFullYear()) : [];
      o = sms.length && conv.session.document ? addStatement(conv, sms) : await turn(conv, typed, { understand: services.understand });
    } else {
      return sendText(from, 'अभी मैं आवाज़, फ़ोटो और लिखे संदेश समझती हूँ।');
    }
  } catch (e) {
    return sendText(from, 'माफ़ कीजिए, अभी समझ नहीं पाई (' + String(e.message || e).slice(0, 80) + ')। थोड़ी देर बाद फिर भेजिए।');
  }
  rec.conv = o.conv; await store.save(from, rec);
  return reply(from, rec, o, services);
}

async function handleImage(conv, image, services) {
  const { bytes, mime } = await downloadMedia(image.id);
  const dataUrl = `data:${/png|jpe?g|webp/.test(mime) ? mime : 'image/jpeg'};base64,${bytes.toString('base64')}`;
  const cap = String(image.caption || '');
  if (!conv.session.document && !/passbook|पासबुक|bank|बैंक|statement/i.test(cap)) {
    const doc = await services.readDocument(dataUrl);
    if (!doc.amount) return { conv, replies: ['इस फ़ोटो में क्लेम की रकम साफ नहीं दिखी। EPFO पोर्टल पर "Track claim status" वाली स्क्रीन की फ़ोटो भेजिए।'], effects: [] };
    return startDocument(conv, doc);
  }
  if (/epfo|claim|क्लेम|form|फ़ॉर्म|passbook pf|pf passbook/i.test(cap) && !/bank|बैंक/i.test(cap)) {
    const e = await services.readEpfo(dataUrl);
    const c = { ...conv, epfoPayouts: e.payouts };
    if (conv.bankTx?.length) { const o = addLedger(c, e.payouts, conv.bankTx); o.conv.bankTx = null; return o; }
    return { conv: c, replies: [`EPFO के कागज़ में ${e.payouts.length} भुगतान दिखे। अब अपनी बैंक पासबुक की फ़ोटो भेजिए, मैं हर हिस्सा मिलाऊँगी।`], effects: [] };
  }
  const st = await services.readStatement(dataUrl);
  if (conv.epfoPayouts?.length) { const o = addLedger(conv, conv.epfoPayouts, st.transactions); o.conv.epfoPayouts = null; return o; }
  const o = addStatement(conv, st.transactions);
  o.conv.bankTx = st.transactions.filter(t => t.credit);   // kept only until the EPFO side arrives, for the two-ledger check
  return o;
}

// ---------- replies: fact-checked translation → voice note + the same words as text, then artefacts ----------
async function reply(to, rec, o, services) {
  const conv = o.conv || rec.conv;
  const hindi = o.replies.filter(Boolean).join(' ');
  if (hindi) {
    const g = await gateTranslate(hindi, conv.replyLang, async (t, target) => (await services.translateText(t, target)).text, READBACK_PHRASES);
    try {
      const chunks = g.lang === 'hi-IN' ? speechChunks(toSpoken(g.text), 450) : speechChunks(g.text, 450);
      // WhatsApp plays MP3; a provider that returns WAV (Gemini) gets text replies only.
      const parts = []; for (const c of chunks) { const a = await services.speakText(c, g.lang); if (a.codec && a.codec !== 'mpeg') throw new Error('not mp3'); parts.push(Buffer.from(a.audio, 'base64')); }
      await sendVoice(to, Buffer.concat(parts));
    } catch { /* text still goes out */ }
    await sendText(to, g.text + (g.fellBack && conv.replyLang !== 'hi-IN' ? '\n(अनुवाद में एक अंक बदल गया था, इसलिए हिंदी में भेजा है)' : ''));
  }
  for (const e of o.effects) {
    if (e.type === 'draft') await sendText(to, `📝 आपका शिकायत संदेश (EPFiGMS पर चिपकाने के लिए):\n\n${e.draft}`);
    if (e.type === 'case' && conv.activeCase && !conv.diag?.step && o.replies.some(r => /केस .* तैयार/.test(r))) await sendText(to, ladderText(conv.activeCase));
    if (e.type === 'read_draft') { try { const a = await services.speakText(toSpoken(e.draft).slice(0, 2000), 'hi-IN'); if (a.codec && a.codec !== 'mpeg') throw new Error('not mp3'); await sendVoice(to, Buffer.from(a.audio, 'base64')); } catch { await sendText(to, e.draft); } }
    if (e.type === 'rti' && conv.activeCase) await sendText(to, rtiDraft(conv.activeCase));
    if (e.type === 'hr' && conv.activeCase) await sendText(to, hrMessage(conv.activeCase, 'hi'));
    if (e.type === 'share' && conv.activeCase) await sendText(to, `मदद करने वाले (यूनियन, NGO, परिवार) को यह लिंक भेजिए। इसमें नाम और पूरा UTR नहीं है:\n${shareLink(conv.activeCase, ORIGIN)}`);
    if (e.type === 'next' && e.step?.link) await sendText(to, e.step.link);
    if (e.type === 'sheet') {
      const sh = e.kind === 'case' && conv.activeCase ? caseSheet(conv.activeCase) : e.kind === 'enomination' ? enominationSheet(e.plan) : e.kind === 'death' ? deathClaimSheet() : e.kind === 'login' ? loginSheet(e.topic) : null;
      if (sh) await sendText(to, `🧾 मदद करने वाले के लिए पर्चा (इसे उन्हें दिखाइए या आगे भेजिए):\n\n${sheetText(sh)}`);
    }
  }
}
function ladderText(c) {
  // Hindi first for the worker; the portal names and dates stay exact so a helper can act on them.
  const rungs = buildLadder(c).filter(r => !r.done);
  return `🧭 केस ${c.id}: आगे का रास्ता\n\n` + rungs.map((r, i) => `${i + 1}. ${r.hi}\n   कहाँ: ${r.where}\n   कब: ${r.when}${r.tel ? `\n   फ़ोन: ${r.tel}` : ''}${r.link ? `\n   ${r.link}` : ''}`).join('\n\n') +
    `\n\nकाम होने पर बताइए: "file kar diya, number …", "UTR mila …", या "aage kya karun?"\nकिसी मददगार को केस भेजना हो तो "share" लिखिए। पढ़ना-लिखना मुश्किल हो तो "parcha" लिखिए या बोलिए: मददगार के लिए हर कदम।`;
}

// ---------- webhook ----------
export function verifyWebhook(url) {
  const ok = url.searchParams.get('hub.mode') === 'subscribe' && process.env.WA_VERIFY_TOKEN && url.searchParams.get('hub.verify_token') === process.env.WA_VERIFY_TOKEN;
  return ok ? url.searchParams.get('hub.challenge') : null;
}
export function signatureOk(raw, header) {
  if (!process.env.WA_APP_SECRET) return MOCK;   // a real number must have the app secret configured
  const want = 'sha256=' + createHmac('sha256', process.env.WA_APP_SECRET).update(raw).digest('hex');
  const got = String(header || ''); return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
export async function handleWebhook(payload, services) {
  for (const entry of payload.entry || []) for (const ch of entry.changes || []) for (const msg of ch.value?.messages || []) {
    // Messages from one sender are processed in order; a slow Vision read can't reorder a later voice note.
    await handleMessage(msg, services);
  }
}
export const whatsappInfo = () => ({ mock: MOCK, store: store.storeKind, retentionDays: store.retentionDays, encrypted: !!process.env.SESSION_KEY, ready: MOCK ? true : store.productionReady().ok });
export const readiness = () => store.productionReady();
