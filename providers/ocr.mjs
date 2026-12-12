// Local document reader: Tesseract OCR on this machine plus fixed rules. No cloud model, nothing leaves the server.
// It reads English-language EPFO claim / grievance pages, EPFO passbooks and bank passbook pages. Rules, not a model:
// a field it cannot find is null, never guessed. Needs the `tesseract` binary (brew install tesseract).
import { spawn, spawnSync } from 'node:child_process';

const BIN = process.env.TESSERACT_BIN || 'tesseract';
let available;
export function ocrAvailable() {
  if (available === undefined) { try { available = spawnSync(BIN, ['--version'], { timeout: 5000 }).status === 0; } catch { available = false; } }
  return available;
}
export const OCR_MODEL = 'Tesseract OCR + rules (on this machine)';

function run(buf, args, timeoutMs = 30000) {
  return new Promise((ok, bad) => {
    // One OpenMP thread: several readers at once (tests, busy desks) otherwise starve each other on small machines.
    const p = spawn(BIN, ['stdin', 'stdout', ...args], { stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, OMP_THREAD_LIMIT: '1' } });
    const out = []; const t = setTimeout(() => { p.kill('SIGKILL'); bad(Object.assign(new Error('Reading the document took too long'), { status: 504 })); }, timeoutMs);
    p.stdout.on('data', (d) => out.push(d));
    p.on('error', (e) => { clearTimeout(t); bad(Object.assign(new Error(`Document reader unavailable: ${e.message}`), { status: 501 })); });
    p.on('close', (code) => { clearTimeout(t); code === 0 ? ok(Buffer.concat(out).toString('utf8')) : bad(Object.assign(new Error('Could not read the image'), { status: 422 })); });
    p.stdin.end(buf);
  });
}
const imageBytes = (dataUrl) => Buffer.from(String(dataUrl).replace(/^data:[^,]*,/, ''), 'base64');
/** Text, one line per printed row (page segmentation mode 6 keeps table rows together). */
export const ocrText = (dataUrl) => run(imageBytes(dataUrl), ['--psm', '6']);
async function ocrWords(dataUrl) {
  const tsv = await run(imageBytes(dataUrl), ['--psm', '6', 'tsv']);
  const lines = new Map();
  for (const row of tsv.split('\n').slice(1)) {
    const c = row.split('\t'); if (c.length < 12 || !c[11].trim()) continue;
    const key = `${c[2]}.${c[3]}.${c[4]}`; const w = { text: c[11].trim(), left: +c[6], width: +c[8] };
    (lines.get(key) || lines.set(key, []).get(key)).push(w);
  }
  return [...lines.values()];
}

// ---- small parsers (exported for tests) ----
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** First date in the text as YYYY-MM-DD (dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy, dd Mon yyyy, yyyy-mm-dd). Indian order: day first. */
export function isoDate(s) {
  const t = String(s || '');
  let m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/\b(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s-,]+(\d{4})\b/);
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
/** Rupee amounts written in the text (Indian or western grouping, optional paise). OCR often reads ₹ as %, 2 or z. */
export function amountsIn(s) {
  const out = [];
  for (const m of String(s || '').matchAll(/(?:₹|rs\.?|inr|%)?\s*(\d{1,3}(?:,\d{2,3})+|\d{3,7})(?:\.(\d{2}))?(?![\d/-])/gi)) {
    const n = Number(m[1].replace(/,/g, '')); if (n >= 1 && n < 1e8) out.push(n);
  }
  return out;
}
const STATUS = /\b(settled|rejected|returned|pending|under\s+process|in\s+process|approved|disposed|closed|resolved|open|received)\b/i;
const titleCase = (s) => s.replace(/\s+/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** EPFO claim / grievance status page → the same fields the vision reader returned. */
export function parseClaimPage(text) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const gi = lines.findIndex((l) => /grievance/i.test(l));
  const claim = gi >= 0 ? lines.slice(0, gi) : lines; const griev = gi >= 0 ? lines.slice(gi) : [];
  const find = (ls, re) => ls.find((l) => re.test(l));
  const amtLine = find(claim, /amount|settled\s+amount|claimed/i);
  const amount = amtLine ? (amountsIn(amtLine.replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{4}\b/g, '')).at(-1) ?? null) : null;
  // The status row ("Status  Settled"), not the page title ("Claim Status").
  const statusLine = claim.find((l) => /\bstatus\b/i.test(l) && STATUS.test(l.replace(/^.*?\bstatus\b/i, '')));
  const st = statusLine?.replace(/^.*?\bstatus\b/i, '').match(STATUS); const status = st ? titleCase(st[1]) : null;
  const settledDate = isoDate(claim.find((l) => /settle|approved on/i.test(l) && !/receipt/i.test(l) && isoDate(l)) || '');
  const gStatusLine = find(griev, /status/i);
  const grievanceStatus = gStatusLine?.match(STATUS)?.[1] ? titleCase(gStatusLine.match(STATUS)[1]) : null;
  const disposedDate = isoDate(find(griev, /disposed|closed|resolved/i) && find(griev, /(disposed|closed|resolved)\s*(on|date)/i) || '');
  const idLine = find(lines, /claim\s*(id|no|number)/i);
  const claimId = idLine?.match(/(?:id|no\.?|number)\s*[:\-]?\s*([A-Z0-9][A-Z0-9/-]{4,})/i)?.[1] || null;
  const remarkLine = find(lines, /^(reply|remarks?)\b/i);
  const ri = remarkLine ? lines.indexOf(remarkLine) : -1;
  let remarks = remarkLine ? remarkLine.replace(/^(reply|remarks?)\s*[:\-]?\s*/i, '') : null;
  if (remarks && lines[ri + 1] && !/[:]/.test(lines[ri + 1]) && !STATUS.test(lines[ri + 1].split(' ')[0])) remarks += ` ${lines[ri + 1]}`;
  return { amount, status, settledDate, grievanceStatus, disposedDate, claimId, remarks: remarks ? remarks.slice(0, 200) : null,
    fictional: /fictional|sample|demo|not a real/i.test(text) };
}

/** EPFO passbook / claims list → payouts (PF, pension, advance). One row per claim line with an amount and a status. */
export function parseEpfoPayouts(text) {
  const payouts = [];
  for (const raw of String(text || '').split('\n')) {
    const l = raw.trim(); const st = l.match(STATUS);
    if (!st || !/form|claim|settlement|withdrawal|pension|advance|pf/i.test(l)) continue;
    const date = isoDate(l); const noDate = l.replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{4}\b/g, '').replace(/\bform\s*\d+[a-z]?\b/gi, '').replace(/\bDEMO[-\w]*\b/g, '');
    const amount = amountsIn(noDate).at(-1); if (!amount) continue;
    const type = /pension|form\s*10\s*[cd]\b/i.test(l) ? 'pension' : /advance|form\s*31\b/i.test(l) ? 'advance' : /\bpf\b|form\s*19\b|settlement|withdrawal/i.test(l) ? 'pf' : 'other';
    const label = (l.match(/(form\s*\d+[a-z]?\s*(\([^)]*\))?)/i)?.[1] || l.split(/\s{2,}/)[0]).trim().slice(0, 60);
    payouts.push({ label, type, amount, settledDate: date, status: titleCase(st[1]) });
  }
  return { payouts: payouts.slice(0, 12) };
}

/** Bank passbook rows from OCR words with x positions: an amount under "Withdrawal/Debit" is a debit, under "Deposit/Credit" a credit. */
export function parseStatementLines(lines) {
  let debitX = null, creditX = null, balanceX = null, bank = null;
  const text = lines.map((ws) => ws.map((w) => w.text).join(' '));
  bank = text.find((t) => /bank/i.test(t))?.replace(/[-–·].*$/, '').trim().slice(0, 60) || null;
  const tx = [];
  for (const ws of lines) {
    const date = isoDate(ws.slice(0, 3).map((w) => w.text).join(' '));
    // Column positions come from header lines only: a row's own "NEFT CR ..." must not move the Deposit column.
    if (!date) for (const w of ws) {
      if (/^(withdrawal|withdrawals|debit|dr)\.?$/i.test(w.text)) debitX = w.left + w.width / 2;
      if (/^(deposit|deposits|credit|cr)\.?$/i.test(w.text)) creditX = w.left + w.width / 2;
      if (/^balance$/i.test(w.text)) balanceX = w.left + w.width / 2;
    }
    if (!date) continue;
    const money = ws.filter((w) => /^(₹|rs\.?)?\d{1,3}(,\d{2,3})*(\.\d{2})$|^\d+\.\d{2}$/i.test(w.text));
    const desc = ws.filter((w) => !money.includes(w) && !isoDate(w.text)).map((w) => w.text).join(' ').replace(/\d{9,18}/g, 'XXXX').slice(0, 90);
    let credit = null, debit = null;
    for (const m of money) {
      const x = m.left + m.width / 2; const v = Number(m.text.replace(/[^\d.]/g, ''));
      const d = (c) => (c == null ? Infinity : Math.abs(x - c));
      const near = [['debit', d(debitX)], ['credit', d(creditX)], ['balance', d(balanceX)]].sort((a, b) => a[1] - b[1])[0];
      if (near[1] === Infinity) continue;
      if (near[0] === 'debit') debit = v; else if (near[0] === 'credit') credit = v;
    }
    if (credit || debit) tx.push({ date, description: desc, credit, debit });
  }
  return { bank, transactions: tx.slice(0, 120) };
}

export async function readClaimPage(dataUrl) { return { ...parseClaimPage(await ocrText(dataUrl)), model: OCR_MODEL }; }
export async function readEpfoPage(dataUrl) { return { ...parseEpfoPayouts(await ocrText(dataUrl)), model: OCR_MODEL }; }
export async function readStatementPage(dataUrl) { return { ...parseStatementLines(await ocrWords(dataUrl)), model: OCR_MODEL }; }
