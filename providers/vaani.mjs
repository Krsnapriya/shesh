// VAANI speech provider: the user's own SraVaani fine-tune (NeMo) for speech recognition and ARTPARK-IISc DhVaani for
// the voice, both self-hosted by vaani_service/app.py from the shesh-portals repo. No cloud calls.
//
// What VAANI does not have, and what Shesh does instead:
//   understanding model → the rules reader (MeaningLock's offline path); live translation → the checked fixed
//   read-back phrases, else Hindi; document reading → not available (typed amounts still work).
// DhVaani is CC-BY-NC 4.0 (non-commercial) and slow on a laptop (~13 s for a 100-character line on an M-series Mac),
// so fixed lines are rendered in advance (tools/vaani-warm.mjs) and served from the service's disk cache.

// Join PCM WAV clips (same format, as DhVaani always returns) into one WAV, with a short pause between sentences.
export function joinWavs(bufs, pauseMs = 180) {
  const parse = b => {
    if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV');
    let o = 12, fmt = null, data = null;
    while (o + 8 <= b.length) {
      const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4);
      if (id === 'fmt ') fmt = b.subarray(o + 8, o + 8 + n);
      if (id === 'data') { data = b.subarray(o + 8, Math.min(b.length, o + 8 + n)); break; }
      o += 8 + n + (n & 1);
    }
    if (!fmt || !data) throw new Error('WAV without fmt/data');
    return { fmt, data };
  };
  const parts = bufs.map(parse); const fmt = parts[0].fmt;
  if (parts.some(p => !p.fmt.equals(fmt))) throw new Error('clips differ in format');
  const rate = fmt.readUInt32LE(4), block = fmt.readUInt16LE(12);
  const gap = Buffer.alloc(Math.round(rate * pauseMs / 1000) * block);
  const pcm = Buffer.concat(parts.flatMap((p, i) => i ? [gap, p.data] : [p.data]));
  const head = Buffer.alloc(12 + 8 + fmt.length + 8);
  head.write('RIFF', 0); head.writeUInt32LE(head.length - 8 + pcm.length, 4); head.write('WAVE', 8);
  head.write('fmt ', 12); head.writeUInt32LE(fmt.length, 16); fmt.copy(head, 20);
  head.write('data', 20 + fmt.length); head.writeUInt32LE(pcm.length, 24 + fmt.length);
  return Buffer.concat([head, pcm]);
}

import { scriptLanguage } from '../public/speech-text.js';
export { scriptLanguage };
export const VAANI_LANGS = Object.freeze(['hi-IN', 'te-IN', 'kn-IN', 'en-IN']);

/* The SraVaani fine-tune sometimes writes the right sounds in the wrong Brahmic script on short replies (Hindi
 * "सिंडिकेट बैंक" came back in Kannada letters; a Telugu bank name in Devanagari). Brahmic blocks share one layout, so
 * a character moves to the expected block by offset. From shesh-portals public/script.js. Applied to the caller's
 * expected language; for Hindi callers (sent as "auto") only to replies of four words or fewer. */
const BLOCK = { 'hi-IN': 0x0900, 'te-IN': 0x0C00, 'kn-IN': 0x0C80 };
const IN_SCRIPT = { 'hi-IN': /\p{Script=Devanagari}/u, 'te-IN': /\p{Script=Telugu}/u, 'kn-IN': /\p{Script=Kannada}/u };
const BRAHMIC = [0x0900, 0x0980, 0x0A00, 0x0A80, 0x0B00, 0x0B80, 0x0C00, 0x0C80, 0x0D00];
const VIRAMA = 0x4D;   // same offset in every Brahmic block
const isConsonant = off => off >= 0x15 && off <= 0x39;
// Word by word: a moved word also gets the target script's word-end habit. Hindi drops the final virama that
// Kannada/Telugu write ("ಬ್ಯಾಂಕ್" → "बैंक", not "ब्यांक्"); Telugu writes it on a loanword that ends in a consonant
// ("ब्यांक" → "బ్యాంక్").
export function toExpectedScript(text, lang) {
  const target = BLOCK[lang]; if (!target) return String(text ?? '');
  return String(text ?? '').split(/(\s+)/).map(word => {
    let moved = false;
    const chars = [...word].map(c => {
      const o = c.codePointAt(0), b = BRAHMIC.find(x => o >= x && o < x + 0x80);
      if (b === undefined || b === target || o === 0x0964 || o === 0x0965) return c;
      const m = String.fromCodePoint(target + (o - b));
      if (!IN_SCRIPT[lang].test(m)) return c;
      moved = true; return m;
    });
    if (!moved) return word;
    const offs = chars.map(c => c.codePointAt(0) - target);
    let end = offs.length; while (end > 0 && (offs[end - 1] < 0 || offs[end - 1] > 0x7F)) end--;   // trailing punctuation
    if (lang === 'hi-IN' && end > 1 && offs[end - 1] === VIRAMA && isConsonant(offs[end - 2])) chars.splice(end - 1, 1);
    else if (lang !== 'hi-IN' && end > 0 && isConsonant(offs[end - 1])) chars.splice(end, 0, String.fromCodePoint(target + VIRAMA));
    return chars.join('');
  }).join('');
}
export const VAANI_DEFAULTS = Object.freeze({ asrModel: 'SraVaani fine-tune (NeMo, self-hosted)', ttsModel: 'DhVaani-0.5 (CC-BY-NC, self-hosted)' });

export function createVaani({ asrUrl, ttsUrl, key = '', fetchImpl = fetch, ttsTimeoutMs = 45000 } = {}) {
  if (!asrUrl && !ttsUrl) throw new Error('VAANI needs VAANI_URL (or VAANI_ASR_URL / VAANI_TTS_URL)');
  const headers = extra => ({ ...(key ? { 'X-Vaani-Key': key } : {}), ...extra });
  const fail = (what, status, detail) => Object.assign(new Error(`VAANI ${what}: ${detail}`), { status: status >= 500 || status === 0 ? 502 : status });

  async function call(url, init, timeoutMs, what) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetchImpl(url, { ...init, signal: ctl.signal });
      if (!r.ok) { let msg = ''; try { msg = (await r.json()).detail || ''; } catch { /* not JSON */ } throw fail(what, r.status, msg || `HTTP ${r.status}`); }
      return r;
    } catch (e) {
      if (e.name === 'AbortError') throw Object.assign(fail(what, 504, `no answer within ${Math.round(timeoutMs / 1000)} s`), { status: 504, timedOut: true });
      if (e.status) throw e;
      // Nothing listening: every channel switches to the browser's own voice instead of failing turn after turn.
      throw Object.assign(fail(what, 0, 'service not reachable'), { providerDown: true });
    } finally { clearTimeout(t); }
  }

  return {
    models: VAANI_DEFAULTS,
    async transcribe(audio, contentType, lang) {
      if (!asrUrl) throw fail('speech recognition', 503, 'no VAANI_ASR_URL');
      const l = VAANI_LANGS.includes(lang) ? lang : 'auto';
      const r = await call(`${asrUrl.replace(/\/$/, '')}/transcribe?lang=${encodeURIComponent(l)}`,
        { method: 'POST', headers: headers({ 'Content-Type': contentType || 'application/octet-stream' }), body: audio }, 30000, 'speech recognition');
      const j = await r.json();
      let text = String(j.transcript || '');
      if (BLOCK[l]) text = toExpectedScript(text, l);
      else if (l === 'auto' && text.trim().split(/\s+/).length <= 4) text = toExpectedScript(text, 'hi-IN');
      // In "auto" VAANI names no language: take it from the script of what it wrote, so a Telugu or English speaker
      // is answered in Telugu or English (the conversation still switches only on a full sentence).
      const code = VAANI_LANGS.includes(j.language_code) ? j.language_code : scriptLanguage(text);
      return { transcript: text, language_code: code, language_probability: null };
    },
    // budgetMs: how long the caller can wait. On a phone call this is short, so an uncached line fails fast and the
    // call falls back to its built-in voice; the service still finishes and caches the line for next time.
    async speak(text, lang, { budgetMs } = {}) {
      if (!ttsUrl) throw fail('voice', 503, 'no VAANI_TTS_URL');
      if (!VAANI_LANGS.includes(lang)) throw fail('voice', 503, `no DhVaani voice for ${lang}`);
      const r = await call(`${ttsUrl.replace(/\/$/, '')}/speak`,
        { method: 'POST', headers: headers({ 'Content-Type': 'application/json' }), body: JSON.stringify({ text: String(text).slice(0, 800), lang }) }, budgetMs || ttsTimeoutMs, 'voice');
      const bytes = Buffer.from(await r.arrayBuffer());
      if (bytes.length < 44) throw fail('voice', 502, 'empty audio');
      return { audio: bytes.toString('base64'), codec: 'wav', cached: r.headers.get('x-vaani-cache') === 'hit' };
    },
    async health() {
      const out = {};
      for (const [k, u] of [['asr', asrUrl], ['tts', ttsUrl]]) {
        if (!u) { out[k] = null; continue; }
        try { out[k] = await (await call(`${u.replace(/\/$/, '')}/healthz`, {}, 4000, 'health')).json(); } catch (e) { out[k] = { ok: false, error: e.message }; }
      }
      return out;
    },
  };
}
