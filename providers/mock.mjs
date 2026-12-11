// Credit-free stand-in provider, used when SHESH_MOCK=1 (tests, scripted runs). Same interface as providers/gemini.mjs.
// Understanding echoes the rules reader; reading an image returns the known reads of the fictional sample images.
// It is NOT a quality benchmark; it exists so tests and rehearsals need no network and no account.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { classifyUtterance } from '../public/meaninglock.js';
import { SAMPLE_READS } from '../public/fixture.js';

const b64 = (f) => { try { return readFileSync(fileURLToPath(new URL(f, import.meta.url))).toString('base64'); } catch { return ''; } };
const PASSBOOK2 = b64('../public/sample-passbook-2.png');
// A short silent WAV (24 kHz mono, 16-bit), so audio players have something valid to play.
const SILENT_WAV = (() => { const n = 2400, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40); return b.toString('base64'); })();

export const usage = { asrSeconds: 0, ttsChars: 0, llmCalls: 0, visionCalls: 0, calls: 0 };

export function createMock() {
  return {
    name: 'mock',
    label: 'Test stand-in (no network)',
    models: { asr: 'mock', tts: 'mock', llm: 'mock rules echo', vision: 'mock sample reads' },
    async understand(_system, ctx) {
      usage.calls++; usage.llmCalls++;
      const said = (ctx.match(/Worker said: ([\s\S]*)$/) || [])[1] || ''; const phase = (ctx.match(/Conversation phase: (\S+)/) || [])[1] || 'problem';
      const r = classifyUtterance(said, phase);
      return { kind: r.kind, amount: r.amount ?? null, origin: r.origin ?? null, date: null, confidence: 0.9, readings: [], gloss: '', language: 'hi-IN' };
    },
    async readImage(prompt, dataUrl) {
      usage.calls++; usage.visionCalls++;
      const { document: DOC, epfo: EPFO, passbook1: P1, passbook2: P2 } = SAMPLE_READS;
      return /claim or grievance status/.test(prompt) ? DOC : /PF \/ EPFO document/.test(prompt) ? EPFO : (PASSBOOK2 && dataUrl.endsWith(PASSBOOK2.slice(-200)) ? P2 : P1);
    },
    // Mock audio is UTF-8 text: "MOCK:<what the person said>".
    async transcribe(audio) {
      usage.calls++; const said = Buffer.from(audio).toString('utf8').replace(/^MOCK:/, '');
      usage.asrSeconds += Math.max(1, said.split(/\s+/).length / 2.2);
      return { transcript: said, language_code: /[ఀ-౿]/.test(said) ? 'te-IN' : 'hi-IN', language_probability: 0.95 };
    },
    async speak(text) { usage.calls++; usage.ttsChars += String(text).length; return { audio: SILENT_WAV, codec: 'wav' }; },
    async translate(text) { usage.calls++; return String(text); },
  };
}
