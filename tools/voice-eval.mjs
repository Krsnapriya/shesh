// Real human voices: does a spoken "नहीं" survive speech recognition, and does a "haan" stay a "haan"?
// Runs recordings of REAL people (a public, licensed corpus, e.g. Google FLEURS Hindi, CC-BY-4.0) through whichever
// speech provider the server is configured with (POST /api/transcribe), then compares what Shesh heard with what was said.
//
// Usage: BASE=http://localhost:3000 node tools/voice-eval.mjs <transcripts.tsv> <audio dir> [maxPerGroup=60]
//   transcripts.tsv: FLEURS format (col 2 = audio file name, col 3 = raw transcription).
// Output: voice-eval.json (per clip) and a summary on stdout. Audio and transcripts are not committed.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';

const [tsv, dir, maxArg] = process.argv.slice(2);
if (!tsv || !dir) { console.error('usage: node tools/voice-eval.mjs <transcripts.tsv> <audio dir> [max]'); process.exit(2); }
const BASE = process.env.BASE || 'http://localhost:3000';
const MAX = Number(maxArg || 60);

// Negation words in Hindi (Devanagari) and Hinglish. "न" alone only counts as a separate word.
export const NEG = /नहीं|नही\b|(?:^|\s)न(?:\s|$)|मत\b|\bnahi\b|\bnahin\b|\bnai\b|\bmat\b/i;
const norm = (s) => String(s || '').toLowerCase().normalize('NFC').replace(/[।,.!?"'“”‘’()\-:;]/g, ' ').replace(/\s+/g, ' ').trim();

// Character error rate (Levenshtein distance / reference length), on normalised text.
export function cer(ref, hyp) {
  const a = [...norm(ref)], b = [...norm(hyp)]; if (!a.length) return b.length ? 1 : 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length] / a.length;
}

const rows = readFileSync(tsv, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t')).filter((r) => r.length >= 3)
  .map((r) => ({ file: r[1], ref: r[2] }));
const withNeg = rows.filter((r) => NEG.test(r.ref)).slice(0, MAX);
const control = rows.filter((r) => !NEG.test(r.ref)).slice(0, MAX);
console.log(`${rows.length} clips; using ${withNeg.length} that contain a negation and ${control.length} that don't`);

const types = { '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.webm': 'audio/webm', '.m4a': 'audio/mp4' };
const out = [];
for (const [group, list] of [['negation', withNeg], ['control', control]]) {
  for (const r of list) {
    const p = join(dir, r.file); if (!existsSync(p)) { out.push({ group, file: r.file, error: 'missing audio' }); continue; }
    try {
      const resp = await fetch(`${BASE}/api/transcribe?lang=hi-IN`, { method: 'POST', headers: { 'Content-Type': types[extname(p)] || 'audio/wav' }, body: readFileSync(p) });
      const j = await resp.json();
      if (!resp.ok) { out.push({ group, file: r.file, error: j.error || resp.status }); if (j.providerDown) break; continue; }
      const hyp = j.transcript || '';
      out.push({ group, file: r.file, ref: r.ref, hyp, cer: +cer(r.ref, hyp).toFixed(3), negRef: NEG.test(r.ref), negHyp: NEG.test(hyp) });
    } catch (e) { out.push({ group, file: r.file, error: String(e.message || e) }); }
  }
}
const ok = out.filter((x) => !x.error);
const neg = ok.filter((x) => x.group === 'negation'), ctl = ok.filter((x) => x.group === 'control');
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const summary = {
  provider: (await fetch(`${BASE}/api/capabilities`).then((r) => r.json()).catch(() => ({}))).providerName || 'unknown',
  clips: ok.length, errors: out.length - ok.length,
  negationKept: `${neg.filter((x) => x.negHyp).length}/${neg.length}`,
  negationLost: neg.filter((x) => !x.negHyp).map((x) => ({ ref: x.ref, hyp: x.hyp })),
  negationInvented: `${ctl.filter((x) => x.negHyp).length}/${ctl.length}`,
  meanCER: +mean(ok.map((x) => x.cer)).toFixed(3),
};
writeFileSync('voice-eval.json', JSON.stringify({ summary, clips: out }, null, 1));
console.log(JSON.stringify(summary, null, 1));
