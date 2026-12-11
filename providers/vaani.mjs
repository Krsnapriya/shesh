// VAANI speech provider: the user's own SraVaani fine-tune (NeMo) for speech recognition and ARTPARK-IISc DhVaani for
// the voice, both self-hosted by vaani_service/app.py from the shesh-portals repo. No Sarvam calls.
//
// What VAANI does not have, and what Shesh does instead:
//   understanding model → the rules reader (MeaningLock's offline path); live translation → the checked fixed
//   read-back phrases, else Hindi; document reading → not available (typed amounts still work).
// DhVaani is CC-BY-NC 4.0 (non-commercial) and slow on a laptop (~13 s for a 100-character line on an M-series Mac),
// so fixed lines are rendered in advance (tools/vaani-warm.mjs) and served from the service's disk cache.

export const VAANI_LANGS = Object.freeze(['hi-IN', 'te-IN', 'kn-IN', 'en-IN']);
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
      throw fail(what, 0, 'service not reachable');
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
      return { transcript: String(j.transcript || ''), language_code: VAANI_LANGS.includes(j.language_code) ? j.language_code : null, language_probability: null };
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
