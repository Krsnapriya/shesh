// Exotel phone calls (Indian numbers), through Exotel's Voicebot applet: Exotel streams the caller's audio to Shesh
// over a WebSocket and plays what Shesh streams back. No per-turn webhooks, so this file runs the call itself.
//
// One decision path for every carrier: a session here drives the same call engine as Twilio (channels/call.mjs):
// onVoice, onConsent, onTurn, onNoInput, onMore. The engine answers with TwiML; the session plays its <Play>/<Say>,
// waits for the keypad where it says <Gather>, listens where it says <Record>, and follows <Redirect>/<Hangup>.
// So consent (press 1), filing by voice, the callback and every limit are exactly the ones already tested.
//
// Safety, as for Twilio:
// - Only a help desk can start a call: CALL_PIN (8+ characters), numbers on CALL_ALLOWED_NUMBERS, CALL_DAILY_LIMIT.
// - The stream URL carries Basic credentials (EXOTEL_STREAM_USER/PASS) that only Exotel's applet has; any other
//   WebSocket is refused before it can reach a case.
// - The caller's answers are kept in memory for one transcription and dropped; Shesh never stores the number.
//   Exotel's own call recording must be OFF in the flow (the consent line says recordings are deleted).
// - The status callback carries an HMAC of the call id (Exotel does not sign its callbacks).
//
// Env (~/shesh-vaani/exotel.env, filled in by you): EXOTEL_ACCOUNT_SID, EXOTEL_API_KEY, EXOTEL_API_TOKEN,
//   EXOTEL_CALLER_ID (your ExoPhone), EXOTEL_APP_ID (the flow with the Voicebot applet), EXOTEL_API_HOST (default
//   api.exotel.com; use the host your Exotel dashboard shows), EXOTEL_STREAM_USER, EXOTEL_STREAM_PASS.
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import * as K from './call.mjs';
import * as store from './store.mjs';
import { acceptWebSocket } from './ws.mjs';
import { wavToPcm, resample, pcmToWav, pcmBytes, bytesToPcm, mulawDecode, mulawEncode, chunkAudio, endpointer } from './audio.mjs';

const env = () => ({
  sid: process.env.EXOTEL_ACCOUNT_SID || '', key: process.env.EXOTEL_API_KEY || '', token: process.env.EXOTEL_API_TOKEN || '',
  callerId: process.env.EXOTEL_CALLER_ID || '', appId: process.env.EXOTEL_APP_ID || '', host: (process.env.EXOTEL_API_HOST || 'api.exotel.com').replace(/^https?:\/\//, '').replace(/\/.*$/, ''),
  user: process.env.EXOTEL_STREAM_USER || '', pass: process.env.EXOTEL_STREAM_PASS || '',
});
const ORIGIN = () => (process.env.PUBLIC_ORIGIN || '').replace(/\/$/, '');
export const isMock = () => process.env.CALL_MOCK === '1' || !env().sid;
const SIGN = () => createHash('sha256').update('shesh-exotel|' + (process.env.SESSION_KEY || process.env.CALL_PIN || 'dev')).digest();
const sig = id => createHmac('sha256', SIGN()).update(String(id)).digest('base64url').slice(0, 22);
const hashNum = n => createHmac('sha256', SIGN()).update('num|' + String(n).replace(/\D/g, '').slice(-10)).digest('base64url');
export const outbox = [];
const MAX_SESSIONS = Number(process.env.EXOTEL_MAX_STREAMS || 4);
let live = 0;

export function readiness() {
  const missing = ['EXOTEL_ACCOUNT_SID', 'EXOTEL_API_KEY', 'EXOTEL_API_TOKEN', 'EXOTEL_CALLER_ID', 'EXOTEL_APP_ID', 'EXOTEL_STREAM_USER', 'EXOTEL_STREAM_PASS', 'CALL_PIN', 'CALL_ALLOWED_NUMBERS', 'PUBLIC_ORIGIN'].filter(k => !process.env[k]);
  if (process.env.CALL_PIN && process.env.CALL_PIN.length < 8) missing.push('CALL_PIN (at least 8 characters)');
  if ((process.env.EXOTEL_STREAM_PASS || 'x'.repeat(16)).length < 16) missing.push('EXOTEL_STREAM_PASS (at least 16 characters)');
  const s = store.productionReady(); return { ok: !missing.length && s.ok, missing: [...missing, ...(s.missing || [])] };
}
export const info = () => ({ carrier: 'exotel', mock: isMock(), ready: !isMock() && readiness().ok });
/* The URL to paste into the Voicebot applet (it holds the stream credentials: keep it private). */
export function appletUrl(origin = ORIGIN()) {
  const e = env(); const host = origin.replace(/^https?:\/\//, '');
  return `wss://${encodeURIComponent(e.user)}:${encodeURIComponent(e.pass)}@${host}/api/exotel/stream?sample-rate=8000`;
}

// ---------- placing a call (Exotel's "connect a number to a call flow") ----------
async function dial(number, id) {
  const e = env();
  if (isMock()) { const sid = 'EXOMOCK' + id; outbox.push({ type: 'exotel-call', id }); await link(sid, id, number); return sid; }
  const body = new URLSearchParams({ From: number, CallerId: e.callerId, Url: `http://my.exotel.com/${e.sid}/exoml/start_voice/${e.appId}`,
    CallType: 'trans', TimeLimit: '600', TimeOut: '30', StatusCallback: `${ORIGIN()}/api/exotel/status?id=${id}&s=${sig(id)}`, StatusCallbackContentType: 'application/json' });
  const r = await fetch(`https://${e.host}/v1/Accounts/${encodeURIComponent(e.sid)}/Calls/connect.json`, {
    method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${e.key}:${e.token}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error(`Exotel ${r.status}: ${text.slice(0, 160)}`), { status: 502 });
  let sid = null; try { sid = JSON.parse(text)?.Call?.Sid || null; } catch { /* not JSON */ }
  await link(sid, id, number); return sid;
}
// The stream's start message names Exotel's call id (and the numbers): link it back to Shesh's call. The number is
// kept only as a keyed hash, for five minutes.
async function link(sid, id, number) {
  if (sid) await store.saveAny('exo', sid, { id }, 3600);
  await store.saveAny('exonum', hashNum(number), { id }, 300);
}
async function findCall(start) {
  const byCall = start.call_sid && await store.loadAny('exo', String(start.call_sid)); if (byCall) return byCall.id;
  for (const n of [start.from, start.to]) if (n) { const r = await store.loadAny('exonum', hashNum(n)); if (r) { await store.forgetAny('exonum', hashNum(n)); return r.id; } }
  return null;
}
export const startCall = (b, services) => K.startCall(b, services, { carrier: 'exotel', mock: isMock(), ready: readiness, dial });
export const startCallbackCall = (b, services) => K.startCallbackCall(b, services, { carrier: 'exotel', mock: isMock(), ready: readiness, dial });
export async function onStatus(id, s, body) {
  if (!id || String(s || '') !== sig(id)) return false;
  const raw = String(body?.Status || body?.CallStatus || body?.Call?.Status || '').toLowerCase().replace(/_/g, '-');
  const map = { completed: 'completed', busy: 'busy', 'no-answer': 'no-answer', failed: 'failed', canceled: 'canceled', cancelled: 'canceled' };
  if (map[raw]) await K.onStatus(id, { CallStatus: map[raw] });
  return true;
}

// ---------- the stream ----------
export function onUpgrade(req, socket, head, services) {
  const url = new URL(req.url || '/', 'http://x');
  if (url.pathname !== '/api/exotel/stream') { socket.end('HTTP/1.1 404 Not Found\r\n\r\n'); return; }
  const e = env();
  const want = e.user && e.pass ? 'Basic ' + Buffer.from(`${e.user}:${e.pass}`).toString('base64') : '';
  const got = String(req.headers.authorization || '');
  const okAuth = want ? (got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want))) : process.env.CALL_MOCK === '1';
  if (!okAuth) { socket.end('HTTP/1.1 401 Unauthorized\r\nWWW-Authenticate: Basic realm="shesh"\r\n\r\n'); return; }
  if (live >= MAX_SESSIONS) { socket.end('HTTP/1.1 503 Service Unavailable\r\n\r\n'); return; }
  const conn = acceptWebSocket(req, socket, head); if (!conn) return;
  live++; const s = new Session(conn, services);
  conn.onMessage = m => s.onMessage(m);
  conn.onClose = () => { live--; s.end('socket closed'); };
}

/* Parse the small TwiML subset the call engine writes. */
const unesc = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
export function parseTwiml(xml) {
  const body = String(xml).replace(/^[\s\S]*?<Response>/, '').replace(/<\/Response>[\s\S]*$/, '');
  const out = [], rx = /<(\w+)((?:\s+\w+="[^"]*")*)\s*(?:\/>|>([\s\S]*?)<\/\1>)/g; let m;
  while ((m = rx.exec(body))) {
    const attrs = {}; for (const a of m[2].matchAll(/(\w+)="([^"]*)"/g)) attrs[a[1]] = unesc(a[2]);
    out.push({ name: m[1], attrs, text: m[3] && !/</.test(m[3]) ? unesc(m[3]) : '', children: m[3] && /</.test(m[3]) ? parseTwiml(`<Response>${m[3]}</Response>`) : [] });
  }
  return out;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function ffmpegToPcm(bytes, rate) {
  return new Promise((ok, no) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-f', 's16le', '-ac', '1', '-ar', String(rate), 'pipe:1']);
    const parts = []; p.stdout.on('data', d => parts.push(d)); p.on('error', no); p.on('close', c => c === 0 ? ok(bytesToPcm(Buffer.concat(parts))) : no(new Error('ffmpeg ' + c)));
    p.stdin.end(bytes);
  });
}

export class Session {
  constructor(conn, services, opts = {}) {
    this.conn = conn; this.services = services; this.opts = opts;
    this.streamSid = null; this.enc = 'pcm'; this.rate = 8000; this.digits = []; this.id = null; this.ended = false;
    this.markN = 0; this.marks = new Map(); this.digitWaiter = null; this.listening = null; this.done = new Promise(r => { this.finish = r; });
  }
  onMessage(text) {
    let m; try { m = JSON.parse(text); } catch { return; }
    if (m.event === 'start') {
      const st = m.start || {}; this.streamSid = m.stream_sid || st.stream_sid || null;
      const f = st.media_format || {}; if (/mu-?law|ulaw|pcmu/i.test(String(f.encoding || ''))) this.enc = 'mulaw';
      const r = Number(f.sample_rate); if ([8000, 16000, 24000].includes(r)) this.rate = r;
      this.begin(st).catch(e => { console.error('exotel: call failed', e?.message); this.end('error'); });
    } else if (m.event === 'media') {
      if (!this.listening || !m.media?.payload) return;
      const raw = Buffer.from(String(m.media.payload), 'base64');
      const res = this.listening.ep.push(this.enc === 'mulaw' ? mulawDecode(raw) : bytesToPcm(raw));
      if (res) this.listening.resolve({ pcm: res.pcm || null });
    } else if (m.event === 'dtmf') {
      const d = String(m.dtmf?.digit ?? m.digit ?? '').trim(); if (!/^[0-9*#]$/.test(d)) return;
      if (this.listening && this.listening.keys.includes(d)) { this.listening.resolve({ digit: d, pcm: this.listening.ep.take() }); return; }
      if (this.digitWaiter) { const w = this.digitWaiter; this.digitWaiter = null; w(d); } else this.digits.push(d);
    } else if (m.event === 'mark') {
      const w = this.marks.get(m.mark?.name); if (w) { this.marks.delete(m.mark.name); w(); }
    } else if (m.event === 'stop') this.end(m.stop?.reason || 'stopped');
  }
  send(obj) { if (!this.ended) this.conn.send(JSON.stringify({ ...obj, stream_sid: this.streamSid })); }

  async begin(start) {
    const S = this.services;
    const id = await findCall(start);
    let xml;
    if (id) { this.id = id; xml = await K.onVoice(id, S); }
    else xml = await K.onIncoming({ From: String(start.from || '') }, S, { carrier: 'exotel', onId: x => { this.id = x; } });
    await this.run(xml);
  }

  /* Follow the call engine's TwiML until it hangs up. */
  async run(xml) {
    for (let hops = 0; hops < 200 && !this.ended; hops++) {
      const next = await this.exec(parseTwiml(xml));
      if (next == null) return this.end('hangup');
      xml = next;
    }
  }
  // Returns the next TwiML to follow, or null to hang up.
  async exec(verbs) {
    for (const v of verbs) {
      if (this.ended) return null;
      if (v.name === 'Play' || v.name === 'Say' || v.name === 'Pause') await this.speak(v);
      else if (v.name === 'Gather') {
        this.digits = [];
        for (const c of v.children) await this.speak(c);
        const d = this.digits.shift() || await this.waitDigit(Number(v.attrs.timeout || 5) * 1000);
        if (d) return this.route(v.attrs.action, { Digits: d });
      } else if (v.name === 'Record') {
        const keys = v.attrs.finishOnKey || '#';
        const early = this.digits.find(d => keys.includes(d)); this.digits = [];
        if (early) return this.route(v.attrs.action, { Digits: early });   // e.g. 1 pressed during a yes/no question
        const r = await this.listen(keys, Number(v.attrs.maxLength || 25) * 1000);
        if (r.pcm?.length) return this.route(v.attrs.action, { ...K.localRecording(pcmToWav(r.pcm, this.rate)), ...(r.digit ? { Digits: r.digit } : {}) });
        if (r.digit) return this.route(v.attrs.action, { Digits: r.digit });
        // Nothing said: on to the next verb (the engine's "no input" redirect), as Twilio does.
      } else if (v.name === 'Redirect') return this.route(v.text, {});
      else if (v.name === 'Hangup') return null;
    }
    return null;
  }
  async route(url, params) {
    const S = this.services, u = new URL(String(url || ''), 'http://x'), id = u.searchParams.get('id'), p = u.pathname;
    if (p.endsWith('/api/call/consent')) return K.onConsent(id, params, S);
    if (p.endsWith('/api/call/turn')) return K.onTurn(id, params, S);
    if (p.endsWith('/api/call/noinput')) return K.onNoInput(id, S);
    if (p.endsWith('/api/call/more')) return K.onMore(u.searchParams.get('w'), S);
    if (p.endsWith('/api/call/voice')) return K.onVoice(id, S);
    return null;
  }

  // ---- audio out ----
  async speak(v) {
    let pcm = null;
    try {
      if (v.name === 'Pause') pcm = new Int16Array(Math.round(this.rate * Number(v.attrs.length || 1)));
      else if (v.name === 'Play') { const a = await K.audioFor(new URL(v.text).searchParams, this.services); if (a) pcm = await this.decode(a.bytes, a.type); }
      else if (v.name === 'Say') { const a = await this.services.speakText(v.text, 'hi-IN'); pcm = await this.decode(Buffer.from(a.audio, 'base64'), a.codec === 'mpeg' ? 'audio/mpeg' : 'audio/wav'); }
    } catch (e) { console.error('exotel: line not voiced', e?.message); }
    if (pcm?.length) await this.play(pcm);
  }
  async decode(bytes, type) {
    if (/wav/.test(type)) { const w = wavToPcm(bytes); return resample(w.samples, w.rate, this.rate); }
    return ffmpegToPcm(bytes, this.rate);
  }
  async play(pcm) {
    const bytes = this.enc === 'mulaw' ? mulawEncode(pcm) : pcmBytes(pcm);
    const bytesPerMs = (this.enc === 'mulaw' ? 1 : 2) * this.rate / 1000;
    const chunks = chunkAudio(bytes, 3200, 320, this.enc === 'mulaw' ? 0xff : 0);
    const t0 = Date.now(); let sentMs = 0;
    for (const c of chunks) {
      if (this.ended) return;
      this.send({ event: 'media', media: { payload: c.toString('base64') } });
      sentMs += c.length / bytesPerMs;
      const ahead = sentMs - (Date.now() - t0); if (ahead > 600) await sleep(ahead - 600);   // stay ~0.6 s ahead of playback
    }
    // Wait until Exotel has played it (its mark comes back), so the caller's answer is not cut by Shesh's own voice.
    const name = 'm' + (++this.markN);
    const heard = new Promise(r => this.marks.set(name, r));
    this.send({ event: 'mark', mark: { name } });
    const left = Math.max(0, sentMs - (Date.now() - t0));
    await Promise.race([heard, sleep(left + 1500), this.done]); this.marks.delete(name);
  }

  // ---- audio in ----
  listen(keys, maxMs) {
    return new Promise(resolve => {
      const ep = endpointer({ rate: this.rate, maxMs });
      const t = setTimeout(() => done({}), maxMs + 8000);
      const done = r => { if (!this.listening) return; clearTimeout(t); this.listening = null; resolve(r); };
      this.listening = { ep, keys, resolve: r => done(r) };
      this.done.then(() => done({}));
    });
  }
  waitDigit(ms) {
    return new Promise(resolve => {
      const t = setTimeout(() => { this.digitWaiter = null; resolve(null); }, ms);
      this.digitWaiter = d => { clearTimeout(t); resolve(d); };
      this.done.then(() => { clearTimeout(t); resolve(null); });
    });
  }
  end(reason) {
    if (this.ended) return; this.ended = true; this.finish(reason);
    if (this.id) K.onStatus(this.id, { CallStatus: 'completed' }).catch(() => {});
    try { this.conn.close(1000); } catch { /* closed */ }
  }
}
