// Adversarial Breaker: deterministic attacks on Shesh's decision policy.
// Usage: node tools/breaker.mjs [path/to/public] [--fuzz N seed] [--json out.json]
// Exit code 1 if any invariant violation is not a documented known limit.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { runBreaker } from '../public/breaker-core.js';
const dir = resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'public');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv.slice(i + 1, i + 3) : null; };
const M = await import(pathToFileURL(`${dir}/meaninglock.js`).href);
const R = await import(pathToFileURL(`${dir}/reconcile.js`).href);
const C = await import(pathToFileURL(`${dir}/casefile.js`).href);
const fz = arg('--fuzz');
const { rows, all, failures, unexpected, total } = runBreaker({ M, R, C, fuzz: fz ? Number(fz[0]) : 0, seedIn: fz ? Number(fz[1] || 7) : 7 });
console.log(`Breaker on ${dir}\n`);
for (const r of rows) console.log(`${r.category.padEnd(58)} ${String(r.cases).padStart(5)}  violations ${String(r.violations).padStart(3)}  task done ${String(r.completed).padStart(5)}  avg turns ${r.turns.toFixed(2)}`);
console.log(`\nTOTAL ${total.cases} cases · ${total.violations} with an invariant violation (${unexpected.length} not a documented known limit)`);
for (const f of failures.slice(0, 60)) console.log(`  ✕ [${f.category}] ${f.t || ''} "${f.said || f.name}" → ${f.violations.join('; ')}`);
const out = arg('--json'); if (out) writeFileSync(out[0], JSON.stringify({ dir, rows, total, failures, notDone: all.filter(x => !x.done && !x.violations.length).map(x => ({ c: x.category, t: x.t, said: x.said, b: x.behaviour, end: x.endAction, turns: x.turns })) }, null, 1));
process.exitCode = unexpected.length ? 1 : 0;
