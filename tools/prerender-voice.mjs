// Walks every MeaningLock conversation branch, collects every sentence Shesh can say,
// and (when SARVAM_API_KEY is set) renders each one with Sarvam Bulbul into public/voice/.
// The key is only used here, at build time. It never reaches the browser.
// Usage: node tools/prerender-voice.mjs [--list]
import { mkdir, writeFile, access } from 'node:fs/promises';
import * as ML from '../public/meaninglock.js';
import { toSpoken, speechKey } from '../public/speech-text.js';

const INPUTS = ['haan','nahi','pata nahi','haan banao','nahi rehne do',
  'Complaint close ho gayi, par mere paise nahi aaye','paise nahi aaye',
  'Ruko, kal ek payment aaya tha, PF ka tha ya salary ka, pata nahi',
  'haan PF ka tha','nahi salary thi','PF ya EPFO likha tha','48500','pura aaya','10000','das hazaar',
  'English mein','Hindi mein','short karo','dobara sunao','badlo','kuch samajh nahi aaya','hmm'];
const APP_LINES = ['OTP या पासवर्ड मुझे भी मत बताइए।','मैं सुन रही हूँ।'];
const KEYS = ['phase','document','documentConfirmed','attempts','worker','draft','draftLanguage','draftShort','final','unknowns','lastReply'];
const sig = s => JSON.stringify(KEYS.map(k => s[k]));

const texts = new Set(APP_LINES);
const seen = new Set();
let frontier = [ML.startDemo(ML.newSession()), ML.startVoiceOnly(ML.newSession())];
for(const r of frontier){ texts.add(r.reply); }
for(let depth = 0; depth < 14 && frontier.length; depth++){
  const next = [];
  for(const r of frontier){
    for(const input of INPUTS){
      let out; try { out = ML.stepSession(r.state, input); } catch { continue; }
      if(out.reply) texts.add(out.reply);
      if(out.state.draft) texts.add(out.state.draft);
      for(const lang of ['hi','en']) if(out.state.phase === ML.PHASES.REVIEW) { try { texts.add(ML.buildDraft(out.state, lang)); } catch {} }
      const k = sig(out.state);
      if(!seen.has(k)){ seen.add(k); next.push(out); }
    }
  }
  frontier = next;
  if(seen.size > 40000) break;
}

const items = new Map();
for(const t of texts){ if(!t) continue; const spoken = toSpoken(t); if(spoken && spoken.length <= 2500) items.set(speechKey(spoken), spoken); }
const chars = [...items.values()].reduce((a, s) => a + s.length, 0);
console.log(`states explored: ${seen.size} · unique spoken lines: ${items.size} · characters: ${chars}`);
if(process.argv.includes('--list')){ for(const [k, s] of items) console.log(k, s.slice(0, 90)); process.exit(0); }

const key = process.env.SARVAM_API_KEY;
if(!key){ console.log('SARVAM_API_KEY not set: skipping voice render (site falls back to browser voice).'); process.exit(0); }
const dir = new URL('../public/voice/', import.meta.url);
await mkdir(dir, { recursive: true });
const manifest = {};
const speaker = process.env.SARVAM_SPEAKER || 'simran_hi_conversation';
async function render(k, text){
  const file = new URL(`${k}.mp3`, dir);
  try { await access(file); manifest[k] = 1; return; } catch {}
  for(let attempt = 1; attempt <= 4; attempt++){
    const res = await fetch('https://api.sarvam.ai/text-to-speech', { method:'POST', headers:{'Content-Type':'application/json','api-subscription-key':key},
      body: JSON.stringify({ text, model:'bulbul:v4-flash', speaker, language_code:'hi-IN', pace:1.0, temperature:0.5, speech_sample_rate:24000, output_audio_codec:'mp3', enable_preprocessing:true }) });
    if(res.ok){ const j = await res.json(); if(j.audios?.[0]){ await writeFile(file, Buffer.from(j.audios[0], 'base64')); manifest[k] = 1; return; } }
    const body = await res.text().catch(() => '');
    if(res.status === 401 || res.status === 403) throw new Error(`Sarvam rejected the key (HTTP ${res.status})`);
    if(res.status === 400) { console.warn(`skip ${k}: ${body.slice(0, 160)}`); return; }
    await new Promise(r => setTimeout(r, 1500 * attempt));
  }
  console.warn(`failed ${k}`);
}
const queue = [...items.entries()];
await Promise.all(Array.from({ length: 4 }, async () => { while(queue.length){ const [k, t] = queue.shift(); await render(k, t); } }));
await writeFile(new URL('manifest.json', dir), JSON.stringify({ speaker, model:'bulbul:v4-flash', lines: manifest }));
console.log(`rendered ${Object.keys(manifest).length}/${items.size} lines into public/voice/`);
