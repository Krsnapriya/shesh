// The fictional sample files offered for the demo (public/sample-claim-*.png, sample-passbook-*.png): when exactly
// that file is uploaded, its values are known, so servers without a document reader (Vercel) still read it.
// Matched by SHA-256 of the bytes; any other image is not recognised. Always labelled "known fictional sample".
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PERSONAS } from '../public/personas.js';
import { SAMPLE_PASSBOOK_ROWS } from '../public/sample-passbook-rows.js';
const LABEL = 'known fictional sample (matched by file, not read by OCR)';
const sha = b => createHash('sha256').update(b).digest('hex');
let table = null;
function build() {
  table = new Map();
  for (const p of Object.values(PERSONAS)) {
    const at = f => { try { return sha(readFileSync(new URL(`../public/${f}`, import.meta.url))); } catch { return null; } };
    const c = at(`sample-claim-${p.id}.png`), b = at(`sample-passbook-${p.id}.png`);
    const r = p.record;
    if (c) table.set(c, { kind: 'claim', profile: p.id, read: { amount: r.amount, status: r.status, settledDate: r.settledDate, grievanceStatus: r.grievanceStatus || null, disposedDate: r.disposedDate || null, claimId: r.claimId, remarks: null, fictional: true, model: LABEL } });
    if (b && SAMPLE_PASSBOOK_ROWS[p.id]) table.set(b, { kind: 'passbook', profile: p.id, read: { bank: 'Sample Bank (fictional)', transactions: SAMPLE_PASSBOOK_ROWS[p.id], model: LABEL } });
  }
}
export function knownSample(dataUrl, kind) {
  if (!table) build();
  const m = /^data:image\/[a-z+]+;base64,(.*)$/.exec(String(dataUrl || '')); if (!m) return null;
  const hit = table.get(sha(Buffer.from(m[1], 'base64')));
  return hit && hit.kind === kind ? structuredClone(hit.read) : null;
}
