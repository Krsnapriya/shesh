#!/usr/bin/env node
// Fictional sample passbooks for the 5 demo profiles: rows first (public/sample-passbook-rows.js), images rendered from
// them (tools/sample-passbook-<id>.html → public/sample-passbook-<id>.png with headless Chrome). Run after editing rows.
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SAMPLE_PASSBOOK_ROWS as R } from '../public/sample-passbook-rows.js';
import { PERSONAS } from '../public/personas.js';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const money = n => n == null ? '' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 });
const dmy = d => d.split('-').reverse().join('-');
const only = process.argv.slice(2);
for (const [id, rows] of Object.entries(R)) {
  if (only.length && !only.includes(id)) continue;
  const m = PERSONAS[id].member;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;background:#e9e4d8;font-family:"Courier New",monospace;color:#1b1b1b}
.pb{width:560px;padding:20px 22px;background:#fbf8f0;border:1px solid #cfc6b0}
.tag{background:#ffe9a8;color:#6b4b00;font:700 12px Arial;letter-spacing:.08em;padding:5px 9px;border-radius:5px;display:inline-block;margin-bottom:10px}
h1{font:700 17px Arial;margin:0 0 4px}.sub{font:13px Arial;color:#555;margin-bottom:12px}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{border-bottom:1px dashed #bbb;padding:7px 4px;text-align:left}th{font:700 12px Arial;color:#444}
td.n{text-align:right}
</style></head><body><div class="pb">
<div class="tag">FICTIONAL SAMPLE · NOT A REAL ACCOUNT</div>
<h1>Sample Bank · Savings Account Passbook</h1>
<div class="sub">A/c XXXX${m.bankLast4} · ${m.name.split(',').pop().replace('nominee ', '').trim()} (fictional)</div>
<table><tr><th>Date</th><th>Particulars</th><th class="n">Withdrawal</th><th class="n">Deposit</th></tr>
${rows.map(r => `<tr><td>${dmy(r.date)}</td><td>${r.description}</td><td class="n">${money(r.debit)}</td><td class="n">${money(r.credit)}</td></tr>`).join('\n')}
</table></div></body></html>`;
  const src = new URL(`./sample-passbook-${id}.html`, import.meta.url).pathname;
  writeFileSync(src, html);
  const out = new URL(`../public/sample-passbook-${id}.png`, import.meta.url).pathname;
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2', '--window-size=604,420', `--screenshot=${out}`, `file://${src}`], { stdio: 'ignore' });
  console.log('wrote', out);
}
