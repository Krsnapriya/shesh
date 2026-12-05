// Regenerates the before/after tables in docs/BREAKER.md from real runs (no number typed by hand).
// Usage: rm -rf /tmp/shesh-base && mkdir -p /tmp/shesh-base && git archive fd334f5 public | tar -x -C /tmp/shesh-base
//        node tools/breaker-report.mjs /tmp/shesh-base/public > /tmp/tables.md
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { runBreaker } from '../public/breaker-core.js';
const load = async d => ({ M: await import(pathToFileURL(d + '/meaninglock.js').href), R: await import(pathToFileURL(d + '/reconcile.js').href), C: await import(pathToFileURL(d + '/casefile.js').href) });
const base = await load(resolve(process.argv[2])), cur = await load(resolve('public'));
const a = runBreaker({ ...base }), b = runBreaker({ ...cur });
let md = '| Attack category | Cases | Violations: before | Violations: after | Task done: before → after | Avg turns: before → after |\n|---|---|---|---|---|---|\n';
for (const r of b.rows) { const o = a.rows.find(x => x.category === r.category); md += `| ${r.category} | ${r.cases} | ${o.violations} | ${r.violations} | ${o.completed} → ${r.completed} | ${o.turns.toFixed(2)} → ${r.turns.toFixed(2)} |\n`; }
md += `| **Total** | **${b.total.cases}** | **${a.total.violations}** | **${b.total.violations}** | | |\n\n`;
md += '**Random model outputs (property test, 2,000 per seed):**\n\n| Seed | Violations: before | Violations: after | Task done: before → after | Avg turns: before → after |\n|---|---|---|---|---|\n';
for (const seed of [7, 99, 2026]) { const f = r => r.rows.find(x => x.category.startsWith('random')); const x = f(runBreaker({ ...base, fuzz: 2000, seedIn: seed })), y = f(runBreaker({ ...cur, fuzz: 2000, seedIn: seed })); md += `| ${seed} | ${x.violations} | ${y.violations} | ${x.completed} → ${y.completed} | ${x.turns.toFixed(2)} → ${y.turns.toFixed(2)} |\n`; }
md += '\n**Every violation on the baseline:**\n\n' + a.failures.map(f => `- [${f.category}] ${f.t ? f.t + ': ' : ''}"${f.said || f.name}" → ${f.violations.join('; ')}`).join('\n') + '\n\n**Still failing after the fixes:**\n\n' + b.failures.map(f => `- [${f.category}] ${f.t}: "${f.said || f.name}" → ${f.violations.join('; ')}`).join('\n') + '\n';
process.stdout.write(md);
