// Credit-free stand-in for Sarvam, used when SARVAM_MOCK=1 (development, scripted runs, cost measurement).
// It answers in the same shapes as the real API. Understanding is a rules-reader echo; Vision returns what the real
// model read from the fictional sample images. It is NOT a quality benchmark; it exists so testing costs nothing.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { classifyUtterance } from './public/meaninglock.js';
import { SAMPLE_READS } from './public/fixture.js';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const b64 = f => { try { return readFileSync(here(f)).toString('base64'); } catch { return ''; } };
const SAMPLE = { passbook2: b64('./public/sample-passbook-2.png') };
const SILENT_MP3 = 'SUQzBAAAAAAAIlRTU0UAAAAOAAADTGF2ZjYzLjEuMTAyAAAAAAAAAAAAAAD/84TAAAAAAAAAAAAASW5mbwAAAA8AAAAJAAAEIABFRUVFRUVFRUVFRV1dXV1dXV1dXV1ddHR0dHR0dHR0dHSLi4uLi4uLi4uLi6KioqKioqKioqKiurq6urq6urq6urrR0dHR0dHR0dHR0ejo6Ojo6Ojo6Ojo//////////////8AAAAATGF2YzYzLjEuAAAAAAAAAAAAAAAAJAPwAAAAAAAABCBnYR4dAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/80TEAAAAA0gAAAAATEFNRTQuMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC7/80TEUwAAA0gAAAAAMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC7/80TEpgAAA0gAAAAAMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC7/80TErAAAA0gAAAAAMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC7/80TErAAAA0gAAAAAMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC7/80TErAAAA0gAAAAAMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FNC7/80TErAAAA0gAAAAAMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80TErAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80TErAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=';

const { document: DOC, epfo: EPFO, passbook1: PASSBOOK1, passbook2: PASSBOOK2 } = SAMPLE_READS;

const tokens = s => Math.ceil(String(s || '').length / 3);   // rough: Indic text tokenises densely
const chat = (obj, prompt) => ({ choices: [{ message: { content: JSON.stringify(obj) } }], usage: { prompt_tokens: tokens(prompt), completion_tokens: tokens(JSON.stringify(obj)) } });

export async function mockSarvam(endpoint, init) {
  if (endpoint === '/speech-to-text') {
    // Mock audio is UTF-8 text: "MOCK:<what the person said>".
    const file = init.body.get('file'); const said = Buffer.from(await file.arrayBuffer()).toString('utf8').replace(/^MOCK:/, '');
    return { transcript: said, language_code: /[ఀ-౿]/.test(said) ? 'te-IN' : 'hi-IN', language_probability: 0.95, mock: { seconds: Math.max(1, said.split(/\s+/).length / 2.2) } };
  }
  const body = JSON.parse(init.body);
  if (endpoint === '/text-to-speech') return { audios: [SILENT_MP3] };
  if (endpoint === '/translate') return { translated_text: body.input };
  if (endpoint === '/v1/chat/completions') {
    const user = body.messages.at(-1).content; const said = (user.match(/Worker said: ([\s\S]*)$/) || [])[1] || '';
    const phase = (user.match(/Conversation phase: (\S+)/) || [])[1] || 'problem';
    const r = classifyUtterance(said, phase);
    return chat({ kind: r.kind, amount: r.amount ?? null, origin: r.origin ?? null, date: null, confidence: 0.9, readings: [], gloss: '', language: 'hi-IN' }, JSON.stringify(body.messages));
  }
  if (endpoint === '/v2/chat/completions') {
    const parts = body.messages[0].content; const prompt = parts.find(p => p.type === 'text')?.text || ''; const img = parts.find(p => p.type === 'image_url')?.image_url?.url || '';
    const out = /claim or grievance status/.test(prompt) ? DOC : /PF \/ EPFO document/.test(prompt) ? EPFO
      : (SAMPLE.passbook2 && img.endsWith(SAMPLE.passbook2.slice(-200)) ? PASSBOOK2 : PASSBOOK1);
    return chat(out, prompt + img.slice(0, 3000));
  }
  throw Object.assign(new Error(`mock: unknown endpoint ${endpoint}`), { status: 501 });
}
