// Google Gemini as Shesh's speech and language provider (alternative to Sarvam; chosen with SPEECH_PROVIDER=gemini).
// One API key covers listening, speaking, understanding, translation and reading screenshots.
// Request shapes follow the Gemini Interactions API docs (POST /v1beta/interactions); replies are read defensively,
// because that API is new: any text or audio in the response's output steps is accepted.
// Free tier: Google may use and human-review what is sent (Gemini API terms). Set GEMINI_PAID=1 only on a paid project.

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';

export const GEMINI_DEFAULTS = Object.freeze({
  model: 'gemini-3.8-flash',
  ttsModel: 'gemini-3.8-flash-tts',
  voice: 'Kore',
  revision: '2026-05-20',
});

const AUDIO_IN = { 'audio/webm': 'audio/webm', 'audio/ogg': 'audio/ogg', 'audio/opus': 'audio/opus', 'audio/mpeg': 'audio/mpeg', 'audio/mp3': 'audio/mp3', 'audio/wav': 'audio/wav', 'audio/x-wav': 'audio/wav', 'audio/mp4': 'audio/m4a', 'audio/m4a': 'audio/m4a', 'audio/aac': 'audio/aac', 'audio/flac': 'audio/flac' };

const LANG_NAMES = { 'hi-IN': 'Hindi', 'en-IN': 'Indian English', 'te-IN': 'Telugu', 'ta-IN': 'Tamil', 'bn-IN': 'Bengali', 'mr-IN': 'Marathi', 'kn-IN': 'Kannada', 'gu-IN': 'Gujarati', 'ml-IN': 'Malayalam', 'pa-IN': 'Punjabi', 'od-IN': 'Odia' };

/** Every text string and every audio payload in the model's output, ignoring the echoed input. */
export function readOutput(resp) {
  const roots = resp?.steps ?? resp?.outputs ?? resp?.output ?? resp?.candidates ?? [resp];
  const texts = []; const audio = [];
  const walk = (v) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) { for (const x of v) walk(x); return; }
    const isAudio = v.type === 'audio' || /^audio\//.test(String(v.mime_type || v.mimeType || ''));
    if (typeof v.text === 'string' && v.type !== 'user_input' && v.role !== 'user') texts.push(v.text);
    if (typeof v.data === 'string' && isAudio) audio.push(v.data);
    for (const [k, x] of Object.entries(v)) if (k !== 'input' && typeof x === 'object') walk(x);
  };
  walk(roots);
  if (resp?.output_audio?.data) audio.push(resp.output_audio.data);
  return { text: texts.join(''), audio: audio[0] || null };
}

export function parseJSON(text, what) {
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) throw Object.assign(new Error(`Gemini returned no JSON for ${what}`), { status: 502 });
  try { return JSON.parse(m[0]); } catch { throw Object.assign(new Error(`Gemini returned invalid JSON for ${what}`), { status: 502 }); }
}

function dataUrlParts(dataUrl) {
  const m = String(dataUrl).match(/^data:([^;,]+);base64,(.*)$/s);
  if (!m) throw Object.assign(new Error('Expected a base64 image'), { status: 415 });
  return { mime_type: m[1], data: m[2] };
}

export function createGemini({ key, model = GEMINI_DEFAULTS.model, ttsModel = GEMINI_DEFAULTS.ttsModel, voice = GEMINI_DEFAULTS.voice, revision = GEMINI_DEFAULTS.revision, fetchImpl = fetch, onUsage = () => {} } = {}) {
  async function call(body, timeoutMs = 20000) {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetchImpl(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key, ...(revision ? { 'Api-Revision': revision } : {}) }, body: JSON.stringify(body), signal: ctrl.signal });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const err = (Array.isArray(j) ? j[0] : j)?.error || {};   // Google sends errors as [{ error }] or { error }
        const msg = err.message || `Gemini HTTP ${r.status}`;
        // Out of quota, or a key that is invalid, revoked or not allowed: every call will fail, so switch to the browser.
        const down = r.status === 429 || r.status === 403 || /quota|RESOURCE_EXHAUSTED|billing|exceeded|API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(`${msg} ${JSON.stringify(err.details || '')} ${err.status || ''}`);
        throw Object.assign(new Error(down ? `Gemini unavailable: ${msg}` : msg), { status: down ? 429 : 502, upstream: r.status, providerDown: down });
      }
      onUsage(body.model, j);
      return j;
    } catch (e) {
      if (e.name === 'AbortError') throw Object.assign(new Error('Gemini timed out'), { status: 504 });
      throw e;
    } finally { clearTimeout(timer); }
  }
  const jsonCall = async (content, what, timeoutMs) => {
    const resp = await call({ model, input: [{ type: 'user_input', content }], response_format: { type: 'text', mime_type: 'application/json' } }, timeoutMs);
    return parseJSON(readOutput(resp).text, what);
  };

  return {
    name: 'gemini',
    label: 'Google Gemini',
    models: { asr: model, tts: ttsModel, llm: model, vision: model },

    /** The worker's meaning, as the same JSON the Sarvam reader returns. */
    async understand(systemPrompt, userContext) {
      return jsonCall([{ type: 'text', text: `${systemPrompt}\n\n${userContext}` }], 'understanding', 15000);
    },

    async readImage(prompt, dataUrl, timeoutMs = 40000) {
      const img = dataUrlParts(dataUrl);
      return jsonCall([{ type: 'text', text: prompt }, { type: 'image', data: img.data, mime_type: img.mime_type }], 'the image', timeoutMs);
    },

    async transcribe(audio, contentType, lang, langs) {
      const mime = AUDIO_IN[String(contentType).split(';')[0].trim()] || 'audio/webm';
      const hint = lang && lang !== 'auto' && LANG_NAMES[lang] ? `The speaker is expected to use ${LANG_NAMES[lang]}, possibly mixed with English.` : 'The speaker may use any Indian language, often mixed with English.';
      const prompt = `Transcribe this voice message exactly as spoken. ${hint} Write each language in its own script (Hindi in Devanagari, Telugu in Telugu script, English words in Latin letters). Do not translate, summarise or correct. Return JSON: {"transcript": string, "language_code": one of ${JSON.stringify(langs)} for the main language spoken, "language_probability": number 0..1}. If there is no speech, return an empty transcript.`;
      const out = await jsonCall([{ type: 'text', text: prompt }, { type: 'audio', data: Buffer.from(audio).toString('base64'), mime_type: mime }], 'the transcript', 25000);
      return { transcript: String(out.transcript || ''), language_code: langs.includes(out.language_code) ? out.language_code : null, language_probability: typeof out.language_probability === 'number' ? out.language_probability : null };
    },

    /** Spoken reply as a WAV file (24 kHz mono, 16-bit PCM), base64. */
    async speak(text) {
      const resp = await call({ model: ttsModel, input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: 'warm, calm and unhurried, like a patient helper at a help desk' }] }] }], response_format: { type: 'audio', mime_type: 'audio/wav' }, generation_config: { speech_config: [{ voice }] } }, 30000);
      const { audio } = readOutput(resp);
      if (!audio) throw Object.assign(new Error('Gemini returned no audio'), { status: 502 });
      return { audio, codec: 'wav' };
    },

    async translate(text, source, target) {
      const prompt = `Translate from ${LANG_NAMES[source] || source} to ${LANG_NAMES[target] || target} for a worker with little formal schooling: plain, warm, everyday words, in the target language's own script. Keep every number, rupee amount, date, name, claim ID and UTR exactly as written. Do not add or drop anything. Return JSON: {"text": string}.\n\nText:\n${text}`;
      const out = await jsonCall([{ type: 'text', text: prompt }], 'the translation', 15000);
      return String(out.text || '');
    },
  };
}
