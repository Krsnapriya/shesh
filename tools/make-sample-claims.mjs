#!/usr/bin/env node
// Fictional EPFO claim-status screenshots for the 5 demo profiles (public/sample-claim-<id>.png), from public/personas.js.
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { PERSONAS } from '../public/personas.js';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const dmy = d => d ? d.split('-').reverse().join('/') : '—';
for (const p of Object.values(PERSONAS)) {
  const r = p.record, ok = /returned/i.test(r.status) ? 'color:#b3261e' : 'color:#11804b';
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#eef1f5;font-family:Arial,Helvetica,sans-serif;color:#1d2433}*{box-sizing:border-box}.ph{width:420px;padding:22px}
.tag{background:#ffe9a8;color:#6b4b00;font-size:12px;font-weight:700;letter-spacing:.08em;padding:6px 10px;border-radius:6px;display:inline-block;margin-bottom:14px}
.card{background:#fff;border-radius:14px;box-shadow:0 2px 10px rgba(0,0,0,.08);padding:20px;margin-bottom:14px}h1{font-size:19px;margin:0 0 14px}
.row{display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid #edf0f4;font-size:15px}.row span{color:#5d6677}.row b{text-align:right}
</style></head><body><div class="ph"><div class="tag">FICTIONAL SAMPLE · NOT A REAL RECORD</div>
<div class="card"><h1>PF ${r.family ? 'Death' : 'Withdrawal'} Claim Status</h1>
<div class="row"><span>Claim ID</span><b>${r.claimId}</b></div>
<div class="row"><span>Claim type</span><b>${r.family ? 'Death claim (nominee)' : 'Final withdrawal'}</b></div>
<div class="row"><span>Amount</span><b>₹${r.amount.toLocaleString('en-IN')}</b></div>
<div class="row"><span>Status</span><b style="${ok}">${r.status}</b></div>
<div class="row"><span>Settled on</span><b>${dmy(r.settledDate)}</b></div></div>
<div class="card"><h1>Grievance</h1><div class="row"><span>Status</span><b>${r.grievanceStatus || '—'}</b></div></div>
</div></body></html>`;
  const src = new URL(`./sample-claim-${p.id}.html`, import.meta.url).pathname; writeFileSync(src, html);
  const out = new URL(`../public/sample-claim-${p.id}.png`, import.meta.url).pathname;
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2', '--window-size=464,560', `--screenshot=${out}`, `file://${src}`], { stdio: 'ignore' });
  console.log('wrote', out);
}
