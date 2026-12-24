// Turns the canary and reviewer results into ONE open GitHub issue labelled "monitor" (created when needed).
// Comments only when something new happens: the canary starts failing, recovers, or the reviewer flags new stumbles.
// Uses the gh CLI with the workflow's token. Never writes callers' words (the repo is public).
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [canary, digest] = process.argv.slice(2).map(f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } });
const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8' }).trim();
const page = 'https://shesh-alpha.vercel.app/transcripts.html';
let issue = gh('issue', 'list', '--label', 'monitor', '--state', 'open', '--json', 'number,labels', '--limit', '1');
issue = JSON.parse(issue)[0] || null;
const down = !canary || !canary.ok, wasDown = !!issue?.labels?.some(l => l.name === 'canary-down');
const lines = [];
if (down && !wasDown) lines.push(`### ❌ Live canary failing (${new Date().toISOString()})`, canary ? `Health: ${JSON.stringify(canary.health)}` : 'Canary did not run.', ...(canary?.cases || []).filter(c => !c.ok).map(c => `- ${c.name}${c.error ? ': ' + c.error : ''}`));
if (!down && wasDown) lines.push(`### ✅ Live canary recovered (${new Date().toISOString()}, commit ${canary.health?.commit})`);
const slow = !!canary?.slow, wasSlow = !!issue?.labels?.some(l => l.name === 'slow');
if (slow && !wasSlow) lines.push(`### 🐢 Slow: p95 ${canary.latency.p95} ms over ${canary.latency.requests} canary requests (target 2000 ms, docs/SLO.md)`);
if (!slow && wasSlow && canary?.latency) lines.push(`### Speed back within target: p95 ${canary.latency.p95} ms`);
const f = digest?.findings || [];
if (f.length) {
  const by = {}; for (const x of f) (by[x.kind] ||= []).push(`${x.source} ${x.id}`);
  const grp = (digest.groups || []).filter(g => g.count > 1).map(g => `- Pattern ×${g.count}: **${digest.kinds?.[g.kind] || g.kind}** on ${g.channel}, ${g.where}`);
  lines.push(`### Reviewer: ${f.length} new stumble${f.length > 1 ? 's' : ''}`, ...grp, ...Object.entries(by).map(([k, ids]) => `- **${digest.kinds?.[k] || k}**: ${ids.join(', ')}`), `Words and transcripts: ${page} → “Review: where did Shesh stumble?” (team sign-in).`);
}
if (digest?.error) lines.push(`Reviewer digest: ${digest.error}`);
if (!lines.length) { console.log('Nothing new.'); process.exit(0); }
const body = lines.join('\n');
try { gh('label', 'create', 'slow', '--color', 'FBCA04', '--force'); gh('label', 'create', 'monitor', '--color', 'B60205', '--force'); gh('label', 'create', 'canary-down', '--color', '000000', '--force'); } catch {}
if (!issue) { const url = gh('issue', 'create', '--title', 'Shesh monitor', '--label', 'monitor', '--body', `Automatic reports from .github/workflows/monitor.yml.\n\n${body}`); issue = { number: Number(url.split('/').pop()) }; }
else gh('issue', 'comment', String(issue.number), '--body', body);
if (down && !wasDown) gh('issue', 'edit', String(issue.number), '--add-label', 'canary-down');
if (!down && wasDown) gh('issue', 'edit', String(issue.number), '--remove-label', 'canary-down');
console.log(body);
if (slow && !wasSlow) gh('issue', 'edit', String(issue.number), '--add-label', 'slow');
if (!slow && wasSlow) gh('issue', 'edit', String(issue.number), '--remove-label', 'slow');
