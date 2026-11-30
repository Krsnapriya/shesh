// Records the demo video against the live site with headless Chrome (DevTools protocol, no dependencies).
// Worker lines are Sarvam Bulbul voices (labelled in the video). Every line is sent through the real pipeline.
// Usage: node tools/record-demo.mjs [outDir]   → outDir/shesh-demo.mp4
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] || '/tmp/shesh-demo';
const SITE = process.env.SITE || 'https://shesh-alpha.vercel.app/?demo=1';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const W = 1440, H = 810, PORT = 9333;
rmSync(OUT, { recursive: true, force: true }); mkdirSync(join(OUT, 'frames'), { recursive: true }); mkdirSync(join(OUT, 'audio'), { recursive: true });

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--window-size=${W},${H}`, '--autoplay-policy=no-user-gesture-required',
  '--mute-audio', '--hide-scrollbars', `--user-data-dir=${join(OUT, 'profile')}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === 'page'); } catch {} if (!target) await sleep(200); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map(); const handlers = {};
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); } else if (m.method && handlers[m.method]) handlers[m.method](m.params); });
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const run = async (expr, timeout = 120000) => { const r = await send('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true, timeout }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval failed'); return r.result.value; };

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const A=window.Audio;window.__audioLog=[];
  window.Audio=function(src){const a=new A(src);let rec=null;a.addEventListener('play',()=>{rec={start:Date.now(),end:null,src:a.src};window.__audioLog.push(rec);});
  const stop=()=>{if(rec&&!rec.end)rec.end=Date.now();};a.addEventListener('pause',stop);a.addEventListener('ended',stop);return a;};window.Audio.prototype=A.prototype;})();` });
await send('Page.navigate', { url: SITE });
await sleep(4500);

const frames = [];
handlers['Page.screencastFrame'] = p => { const f = join(OUT, 'frames', `f${String(frames.length).padStart(5, '0')}.jpg`); writeFileSync(f, Buffer.from(p.data, 'base64')); frames.push({ f, t: p.metadata.timestamp }); send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {}); };
await send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
const t0 = Date.now();
// keep frames flowing even when nothing changes on screen
const ticker = setInterval(() => run(`document.body.dataset.tick=Date.now()%1000`).catch(() => {}), 250);

const S = '__shesh';
const waitShesh = (startMs = 15000, endMs = 60000) => run(`const t=Date.now();while(!${S}.speaking()&&Date.now()-t<${startMs})await new Promise(r=>setTimeout(r,150));
  let quiet=0;const t2=Date.now();while(Date.now()-t2<${endMs}){if(${S}.speaking())quiet=0;else quiet+=150;if(quiet>=900)break;await new Promise(r=>setTimeout(r,150));}return true;`, 130000);
const cap = t => run(`${S}.caption(${JSON.stringify(t)})`);
const narrate = t => run(`await ${S}.narrate(${JSON.stringify(t)})`);
const worker = (t, v = 'aayan_hi_conversational') => run(`return (await ${S}.worker(${JSON.stringify(t)},${JSON.stringify(v)})).transcript`);
const step = async (label, fn) => { const s = Date.now(); try { const r = await fn(); console.log(`${((s - t0) / 1000).toFixed(1).padStart(6)}s  ${label}${r && typeof r === 'string' ? '  → ' + r : ''}`); } catch (e) { console.log(`  !! ${label}: ${e.message}`); } };

// ---------------- the script ----------------
await step('title', async () => { await cap('shesh. · when “Settled” isn’t settled'); await narrate('A worker’s PF withdrawal says Settled. The bank shows nothing. The grievance reply just says settled, again. Shesh is for that moment.'); });
await step('voices note', async () => { await cap('Worker voices: Sarvam Bulbul (synthetic). Everything else is live: Saaras speech recognition → two readers → Bulbul.'); await sleep(3800); await cap(''); });
await step('screenshot', async () => { await cap('Show the reply: Sarvam Vision reads the screenshot'); await run(`${S}.click('#sampleBtn')`); await waitShesh(20000); await cap(''); });
await step('confirm doc', () => worker('हाँ, सही है।'));
await waitShesh();
await step('complaint', () => worker('कंप्लेंट बंद हो गई, पर मेरे पैसे नहीं आए।'));
await waitShesh();
await step('yes', () => worker('हाँ।'));
await step('barge-in', async () => { await run(`const t=Date.now();while(!${S}.speaking()&&Date.now()-t<15000)await new Promise(r=>setTimeout(r,100));`); await sleep(1300);
  await cap('Talking over Shesh: it stops at once and listens'); return worker('रुको… कल एक पेमेंट आया था। पीएफ़ था या सैलरी, पता नहीं।'); });
await waitShesh();
await step('lens', async () => { await run(`${S}.scroll('#lensPanel')`); await cap('Meaning Lens: three readings, two blocked conclusions. Two readers agree. Shesh won’t guess.'); await sleep(4200); });
await step('passbook narr', async () => { await cap(''); await narrate('Most workers can’t tell PF from salary. So Shesh reads the passbook.'); });
await step('passbook', async () => { await cap('PassbookMatch: amount, date, description, monthly pattern, split payments, TDS'); await run(`${S}.click('#samplePassbookBtn')`); await sleep(1200); await run(`${S}.scroll('#passbookPanel')`); await waitShesh(30000, 70000); await cap(''); });
await step('confirm passbook', () => worker('हाँ, सही है।'));
await waitShesh();
await step('consent', () => worker('हाँ, बना दो।'));
await waitShesh();
await step('bank', async () => { await run(`${S}.scroll('#diagPanel')`); return worker('सिंडिकेट बैंक।'); });
await waitShesh();
await step('name bank', () => worker('रमेश कुमार यादव।'));
await waitShesh();
await step('name epfo', () => worker('आर. के. यादव।'));
await waitShesh();
await step('case', async () => { await run(`${S}.scroll('#casePanel')`); await cap('A case: where it goes, who reads it, when to move up. Reminders, RTI, HR message, helper link.'); await sleep(3500); });
await step('diary', () => worker('हेल्पलाइन ने बोला कि पेमेंट बैंक से वापस आ गया है।'));
await waitShesh();
await step('telugu', async () => { await cap('Any Indian language: Telugu in, Telugu out'); await run(`${S}.voiceOnly(); window.scrollTo(0,0);`); await waitShesh(8000, 20000); return worker('నా పీఎఫ్ డబ్బులు ఇంకా బ్యాంకులో రాలేదు.', 'tarun_te_narration'); });
await waitShesh();
await step('bengali', async () => { await cap('Bengali in, Bengali out'); return worker('না, আমার টাকা এখনও আসেনি।', 'arnab_bn_conversation'); });
await waitShesh();
await step('close', async () => { await cap('shesh-alpha.vercel.app · github.com/Krsnapriya/shesh'); await narrate('Most voice apps capture what people say. Shesh preserves what they mean, in their language, all the way to resolution.'); await sleep(1500); });
// ---------------------------------------------

clearInterval(ticker);
await send('Page.stopScreencast');
const audio = await run(`return window.__audioLog.map(a=>({start:a.start,end:a.end||Date.now(),src:a.src}))`);
const tEnd = Date.now();
ws.close(); chrome.kill();

// video: variable-rate frames → constant 30 fps
const list = frames.map((fr, i) => `file '${fr.f}'\nduration ${Math.max(0.001, ((frames[i + 1]?.t ?? tEnd / 1000) - fr.t)).toFixed(3)}`).join('\n') + `\nfile '${frames.at(-1).f}'\n`;
writeFileSync(join(OUT, 'frames.txt'), list);
const v0 = frames[0].t * 1000;
// audio: every clip placed at its real start time, cut where it was interrupted
const inputs = [], filters = [];
audio.forEach((a, i) => { const m = a.src.match(/^data:audio\/\w+;base64,(.*)$/); if (!m) return; const f = join(OUT, 'audio', `a${i}.mp3`); writeFileSync(f, Buffer.from(m[1], 'base64'));
  const k = inputs.length / 2; inputs.push('-i', f); const delay = Math.max(0, Math.round(a.start - v0)); const dur = Math.max(0.05, (a.end - a.start) / 1000);
  filters.push(`[${k + 1}:a]atrim=0:${dur.toFixed(3)},adelay=${delay}|${delay}[a${k}]`); });
const n = inputs.length / 2;
const fc = `${filters.join(';')};${Array.from({ length: n }, (_, k) => `[a${k}]`).join('')}amix=inputs=${n}:normalize=0:dropout_transition=0,loudnorm=I=-15:TP=-1.5:LRA=11[aout]`;
const outFile = join(OUT, 'shesh-demo.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(OUT, 'frames.txt'), ...inputs,
  '-filter_complex', fc, '-map', '0:v', '-map', '[aout]', '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outFile]);
console.log(`\nframes=${frames.length} audio_clips=${n} length=${((tEnd - v0) / 1000).toFixed(1)}s → ${outFile}`);
process.exit(0);
