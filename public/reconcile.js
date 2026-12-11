// PassbookMatch: where did the PF money go? Pure functions, no network.
//
// Input: the claim (amount + settlement date from EPFO's screen) and the worker's own bank transactions
// (read from a passbook photo / statement screenshot by the document reader, or parsed from pasted bank SMS).
// Output: a verdict with evidence, never a guess presented as fact:
//   MATCH_FULL   one credit is very likely the PF payment
//   MATCH_TDS    one credit matches the claim minus TDS (only when TDS can apply)
//   MATCH_SPLIT  two or three credits add up to the claim (e.g. PF and pension paid separately)
//   PARTIAL      a PF-labelled credit exists but falls short of the claim
//   NOT_FOUND    the passbook covers the settlement window and nothing plausible arrived (evidence for the grievance)
//   INSUFFICIENT the passbook doesn't cover the settlement window
//   LIKELY       amount and date fit but nothing says EPF/EPFO: probably PF, confirm the sender with the bank
//   AMBIGUOUS    candidates exist but the evidence can't separate them (Shesh asks instead of guessing)
// Every credit is also labelled (pf / pf-part / salary / other) with reasons, so the worker's
// "a payment came yesterday, PF or salary?" can be answered from evidence instead of memory.

const DAY = 86400000;
const toDay = iso => Math.round(new Date(`${iso}T00:00:00Z`).getTime() / DAY);
const daysBetween = (a, b) => toDay(b) - toDay(a);
const inr = n => `₹${Math.round(n).toLocaleString('en-IN')}`;
const HI_MONTHS = ['जनवरी','फ़रवरी','मार्च','अप्रैल','मई','जून','जुलाई','अगस्त','सितंबर','अक्टूबर','नवंबर','दिसंबर'];
const hiDate = isoDate => { const [, m, d] = String(isoDate).split('-'); return m ? `${Number(d)} ${HI_MONTHS[Number(m) - 1]}` : isoDate; };

export const PF_NARR = /\b(e\.?p\.?f\.?o?|epfo|epfindia|provident|pf[\s-]*(settl|claim|withdr|final|adv|pay)|pfsettl|emp(loyees)?\.?\s*prov)/i;
export const SAL_NARR = /\b(sal(ary)?|wages?|payroll|stipend|bonus|incentive|pay\s*for|monthly\s*pay)\b/i;
const OTHER_NARR = /\b(upi|imps|refund|reversal|cashback|int(erest)?\.?\s*(cr|paid)|cash\s*dep|atm|self)\b/i;

// ---------- reading pasted bank SMS / statement text ----------
const MONTHS = { jan:1, feb:2, mar:3, apr:4, may:5, jun:6, jul:7, aug:8, sep:9, sept:9, oct:10, nov:11, dec:12 };
function parseDate(s, fallbackYear) {
  let m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) { let [, d, mo, y] = m; y = y.length === 2 ? 2000 + +y : +y; return iso(y, +mo, +d); }
  for (const mm of s.matchAll(/\b(\d{1,2})[-\s]?([a-z]{3,4})[a-z]*[-\s,]*(\d{2,4})?/gi)) {
    const mon = MONTHS[mm[2].toLowerCase()]; if (!mon) continue;
    const y = mm[3] ? (mm[3].length === 2 ? 2000 + +mm[3] : +mm[3]) : fallbackYear; return iso(y, mon, +mm[1]);
  }
  return null;
}
const iso = (y, m, d) => (y && m && d && m <= 12 && d <= 31) ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
export function parseStatementText(text, fallbackYear = new Date().getUTCFullYear()) {
  const out = [];
  for (const raw of String(text || '').split(/\n+|(?<=\.)\s+(?=(?:rs|inr|₹|your|a\/c|dear))/i)) {
    const line = raw.trim(); if (!line) continue;
    const amt = line.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i); if (!amt) continue;
    const value = Number(amt[1].replace(/,/g, '')); if (!(value > 0)) continue;
    const isCredit = /credit|cr\b|received|deposited|जमा/i.test(line) && !/debit(ed)?\b|dr\b|withdrawn|spent/i.test(line.replace(/credit card/i, ''));
    const isDebit = !isCredit && /debit|dr\b|withdrawn|spent|paid to|sent/i.test(line);
    if (!isCredit && !isDebit) continue;
    const date = parseDate(line, fallbackYear); if (!date) continue;
    const desc = (line.match(/(?:by|info[:\s]|ref[:\s]|from|towards|via)\s*(.{3,60})/i)?.[1] || line).replace(/(?:a\/c|ac)\s*\w*\d{3,}/gi, 'A/c XX').slice(0, 80);
    out.push({ date, desc, credit: isCredit ? value : null, debit: isDebit ? value : null });
  }
  return out;
}

// ---------- scoring ----------
function expectedAmounts(claim) {
  const A = Number(claim.amount);
  const e = [{ kind: 'full', amount: A }];
  // TDS on PF withdrawals applies only above ₹50,000 (and only for short service); both rates are hypotheses, not facts.
  if (A > 50000) e.push({ kind: 'tds10', amount: A * 0.9, note: 'claim minus 10% TDS (with PAN)' }, { kind: 'tds20', amount: A * 0.8, note: 'claim minus 20% TDS (without PAN)' });
  return e;
}
function amountFit(value, expected) {
  let best = { score: 0, kind: null };
  for (const e of expected) {
    const diff = Math.abs(value - e.amount);
    const s = diff <= 2 ? 3 : diff / e.amount <= 0.01 ? 1.5 : 0;
    if (s > best.score) best = { score: s, kind: e.kind, note: e.note };
  }
  return best;
}
function dateFit(d) {            // d = days after settlement
  if (d < -1) return -2.5;       // PF can't land before it was settled
  if (d <= 7) return 1.2;        // NEFT usually lands within a week of settlement
  if (d <= 12) return 0.8;
  if (d <= 30) return 0.2;
  return -0.6;
}
const narrKey = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8);
function recurring(tx, all) {
  return all.some(o => o !== tx && o.credit && (() => {
    const gap = Math.abs(daysBetween(o.date, tx.date));
    const sameSize = Math.abs(o.credit - tx.credit) / tx.credit <= 0.12;
    const sameNarr = narrKey(o.desc) && narrKey(o.desc) === narrKey(tx.desc);
    return gap >= 25 && gap <= 36 && (sameSize || sameNarr);
  })());
}
const sigmoid = x => 1 / (1 + Math.exp(-x));

export function reconcile({ claim, transactions, observedDate = null }) {
  const A = Number(claim?.amount), S = claim?.settledDate;
  const txs = (transactions || []).filter(t => t && /^\d{4}-\d{2}-\d{2}$/.test(t.date)).map(t => ({ ...t, desc: t.desc ?? t.description ?? '', credit: Number(t.credit) || null, debit: Number(t.debit) || null }))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!(A > 0) || !S) return { verdict: 'INSUFFICIENT', reason: 'claim', credits: [], explainEn: 'Need the claim amount and settlement date first.', explainHi: 'पहले क्लेम की रकम और सेटलमेंट की तारीख चाहिए।' };
  const dates = txs.map(t => t.date);
  const coverage = { from: dates[0] || null, to: dates.at(-1) || null };
  coverage.ok = !!coverage.to && daysBetween(S, coverage.to) >= 5 && daysBetween(coverage.from, S) >= 0;
  const expected = expectedAmounts(claim);

  const credits = txs.filter(t => t.credit > 0).map(t => {
    const d = daysBetween(S, t.date), reasons = [];
    const af = amountFit(t.credit, expected), df = dateFit(d);
    const pfN = PF_NARR.test(t.desc || ''), salN = SAL_NARR.test(t.desc || ''), othN = OTHER_NARR.test(t.desc || '');
    const rec = recurring(t, txs);
    let pf = af.score + df + (pfN ? 2.5 : 0) - (salN ? 2.5 : 0) - (rec ? 1.5 : 0) - (othN ? 1 : 0);
    let sal = (salN ? 2.5 : 0) + (rec ? 2 : 0) - (pfN ? 2.5 : 0);
    if (af.score >= 3) reasons.push(af.kind === 'full' ? `amount ${inr(t.credit)} equals the claim` : `amount fits ${af.note}`);
    else if (af.score > 0) reasons.push(`amount within 1% of ${af.kind === 'full' ? 'the claim' : af.note}`);
    if (d < -1) reasons.push('arrived before the claim was settled');
    else if (d <= 12) reasons.push(`${d >= 0 ? d : 0} days after settlement`);
    if (pfN) reasons.push('description mentions EPF/EPFO');
    if (salN) reasons.push('description says salary/wages');
    if (rec) reasons.push('a similar credit came about a month earlier (salary pattern)');
    if (othN) reasons.push('UPI/refund/interest-type entry');
    const pPF = sigmoid(pf - 2.5), pSal = sigmoid(sal - 1.5);
    const label = pPF >= 0.8 ? 'pf' : (pPF >= 0.5 && pfN) ? 'pf-part' : pSal >= 0.75 ? 'salary' : 'other';
    return { ...t, daysAfter: d, pPF: Math.round(pPF * 100) / 100, pSalary: Math.round(pSal * 100) / 100, fit: af.kind, label, reasons };
  });

  // Split payments: 2–3 credits in the window that add up to an expected amount (PF and pension often arrive separately).
  const window = credits.filter(c => c.daysAfter >= -1 && c.daysAfter <= 30 && c.label !== 'salary');
  let split = null;
  outer: for (const e of expected) for (let i = 0; i < window.length; i++) for (let j = i + 1; j < window.length; j++) {
    if (Math.abs(window[i].credit + window[j].credit - e.amount) <= 2) { split = { parts: [window[i], window[j]], kind: e.kind }; break outer; }
    for (let k = j + 1; k < window.length; k++) if (Math.abs(window[i].credit + window[j].credit + window[k].credit - e.amount) <= 2) { split = { parts: [window[i], window[j], window[k]], kind: e.kind }; break outer; }
  }

  const pfCredits = credits.filter(c => c.label === 'pf').sort((a, b) => b.pPF - a.pPF);
  let best = pfCredits[0] || null, near = null;
  // Safety: if the best match is also a strong salary candidate, or two credits match equally, don't decide.
  const rival = pfCredits[1] && Math.abs(pfCredits[1].pPF - best.pPF) < 0.1;
  let verdict, confidence = 0, explainEn, explainHi;
  if (best && (best.pSalary >= 0.6 || rival)) {
    verdict = 'AMBIGUOUS'; confidence = 0.5;
    explainEn = rival ? `Two credits fit the claim equally well (${inr(best.credit)} and ${inr(pfCredits[1].credit)}). Ask the bank which one came from EPFO.` : `${inr(best.credit)} on ${best.date} fits the claim, but it also looks like your monthly salary.`;
    explainHi = 'पासबुक में एक से ज़्यादा रकम मेल खाती है। पक्का करने के लिए बैंक से भेजने वाले का नाम पूछना होगा।';
  } else if (best && (best.fit === 'full' || best.fit?.startsWith('tds')) && !PF_NARR.test(best.desc || '')) {
    // Amount and date fit, but nothing on the passbook says EPF/EPFO. A look-alike credit is possible, so don't assert it.
    verdict = 'LIKELY'; confidence = Math.min(0.7, best.pPF);
    explainEn = `${inr(best.credit)} on ${best.date} is probably your PF (${best.reasons.join(', ')}), but the passbook doesn't say who sent it. Ask your bank for the sender before treating it as PF.`;
    explainHi = `${hiDate(best.date)} को आए ${inr(best.credit)} शायद आपका PF हैं, पर पासबुक में भेजने वाले का नाम नहीं है। बैंक से पक्का कर लीजिए।`;
  } else if (best && best.fit === 'full') {
    verdict = 'MATCH_FULL'; confidence = best.pPF;
    explainEn = `${inr(best.credit)} on ${best.date} is very likely your PF: ${best.reasons.join(', ')}.`;
    explainHi = `${hiDate(best.date)} को आए ${inr(best.credit)} आपका PF लगता है: रकम और तारीख दोनों मेल खाते हैं।`;
  } else if (best && best.fit && best.fit.startsWith('tds')) {
    verdict = 'MATCH_TDS'; confidence = best.pPF * 0.9;
    explainEn = `${inr(best.credit)} on ${best.date} matches the claim after TDS. Ask EPFO for the TDS certificate (Form 16A).`;
    explainHi = `${inr(best.credit)} टैक्स (TDS) कटने के बाद की रकम से मेल खाता है। EPFO से TDS का ब्योरा माँगिए।`;
  } else if (split && !split.parts.some(p => PF_NARR.test(p.desc || ''))) {
    // Unrelated credits can add up to the claim by chance. Without an EPF/EPFO description on any part, only "likely".
    verdict = 'LIKELY'; confidence = 0.5;
    explainEn = `${split.parts.map(p => `${inr(p.credit)} (${p.date})`).join(' + ')} add up to ${inr(A)}, which may be your PF paid in parts, but neither says EPFO. Ask your bank who sent them.`;
    explainHi = `${split.parts.map(p => inr(p.credit)).join(' और ')} मिलकर ${inr(A)} बनते हैं। यह PF हो सकता है, पर भेजने वाले का नाम नहीं है। बैंक से पूछिए।`;
  } else if (split) {
    verdict = 'MATCH_SPLIT'; confidence = 0.75;
    explainEn = `${split.parts.map(p => `${inr(p.credit)} (${p.date})`).join(' + ')} add up to ${inr(A)}: the claim was probably paid in parts.`;
    explainHi = `${split.parts.map(p => inr(p.credit)).join(' और ')} मिलकर ${inr(A)} बनते हैं। पैसा शायद हिस्सों में आया है।`;
    for (const p of split.parts) { const c = credits.find(x => x === p); if (c) { c.label = 'pf-part'; c.reasons.push('part of a split that sums to the claim'); } }
  } else if (credits.some(c => c.label === 'pf-part' || (PF_NARR.test(c.desc || '') && c.daysAfter >= -1))) {
    const got = credits.filter(c => PF_NARR.test(c.desc || '') && c.daysAfter >= -1).reduce((s, c) => s + c.credit, 0);
    verdict = 'PARTIAL'; confidence = 0.7;
    explainEn = `Only ${inr(got)} with an EPF/EPFO description arrived; ${inr(A - got)} of the claim is unaccounted for.`;
    explainHi = `EPFO नाम से सिर्फ ${inr(got)} आए हैं। बाकी ${inr(A - got)} का हिसाब नहीं है।`;
  } else if (!coverage.ok) {
    verdict = 'INSUFFICIENT'; confidence = 0;
    explainEn = `This passbook page runs ${coverage.from || '?'} to ${coverage.to || '?'}; it needs to cover ${S} to at least 5 days after.`;
    explainHi = 'यह पासबुक पेज सेटलमेंट की तारीख के बाद का नहीं है। उसके बाद वाला पेज दिखाइए।';
  } else if ((() => { near = credits.filter(c => c.daysAfter >= -1 && c.daysAfter <= 30 && c.label !== 'salary' && (c.fit || PF_NARR.test(c.desc || '')
      // an unexplained transfer of a meaningful size soon after settlement could be part of the PF
      || (c.daysAfter <= 14 && c.credit >= 0.2 * A && !OTHER_NARR.test(c.desc || '') && !SAL_NARR.test(c.desc || '') && (!c.desc || /neft|transfer|^\s*cr\b|by\s+clg|rtgs/i.test(c.desc))))).sort((a, b) => b.pPF - a.pPF)[0]; return !!near; })()) {
    // Something close to the claim arrived (amount within 1%, or an EPF-type description). Never declare non-payment then.
    verdict = 'AMBIGUOUS'; confidence = 0.5; best = near;
    explainEn = `${inr(near.credit)} on ${near.date} is close to the claim but not a clear match. Ask your bank who sent it before saying the PF didn't arrive.`;
    explainHi = `${hiDate(near.date)} को आए ${inr(near.credit)} क्लेम के करीब हैं, पर पक्का मेल नहीं। PF नहीं आया कहने से पहले बैंक से भेजने वाले का नाम पूछिए।`;
  } else {
    verdict = 'NOT_FOUND'; confidence = null; // no measured confidence exists for 'not found', so none is claimed
    explainEn = `From ${coverage.from} to ${coverage.to}, no credit on this page matches ${inr(A)} (in full, after TDS, or in parts) after the ${S} settlement. This supports your complaint; it does not prove EPFO never paid (it may have gone to another account).`;
    explainHi = `${hiDate(S)} के सेटलमेंट के बाद इस पेज पर ${inr(A)} से मेल खाती कोई रकम नहीं दिखी। यह आपकी शिकायत के लिए सबूत है, पर यह साबित नहीं करता कि EPFO ने पैसा भेजा ही नहीं।`;
  }

  // Answer the worker's own question about the payment they noticed, if they gave a date.
  let observed = null;
  if (observedDate) {
    const near = credits.filter(c => Math.abs(daysBetween(observedDate, c.date)) <= 1).sort((a, b) => Math.max(b.pPF, b.pSalary) - Math.max(a.pPF, a.pSalary))[0];
    if (near) observed = { ...near, proposal: near.label === 'pf' && ['MATCH_FULL', 'MATCH_TDS', 'MATCH_SPLIT'].includes(verdict) ? 'pf' : near.label === 'salary' ? 'salary' : 'unknown' };
  }
  return { verdict, confidence: Math.round(confidence * 100) / 100, claim: { amount: A, settledDate: S }, coverage, credits, split, best, observed, explainEn, explainHi };
}

// One-line evidence for the grievance / RTI text.
export function evidenceLine(r) {
  if (!r) return '';
  if (r.evidence) return r.evidence;  // two-ledger evidence, already worded
  if (r.verdict === 'NOT_FOUND') return `My bank passbook from ${r.coverage.from} to ${r.coverage.to} shows no credit matching ${inr(r.claim.amount)} after the settlement date ${r.claim.settledDate}.`;
  if (r.verdict === 'PARTIAL') return r.explainEn;
  if (r.verdict === 'MATCH_SPLIT') return `My passbook shows ${r.split.parts.map(p => `${inr(p.credit)} on ${p.date}`).join(' and ')}; please confirm these are the full settlement.`;
  return '';
}

/* ---------- Two-ledger match: what EPFO says it paid  ↔  what the bank received ----------
   expected: the payouts EPFO's own documents show, e.g.
     [{ label:'PF (Form 19)', amount:31200, settledDate:'2026-11-10' }, { label:'Pension (Form 10C)', amount:17300, settledDate:'2026-11-12' }]
   Each part is matched separately; a bank credit is used for at most one part. Every part gets its own verdict with the same
   safety rules (never "found" without an EPF-type description, never "not found" when something close arrived). */
export function reconcileLedger({ expected, transactions, claimTotal = null }) {
  // EPFO documents repeat the same payout in several places (passbook row + claims table): merge duplicates first.
  const parts = [];
  for (const e of (expected || []).filter(e => Number(e.amount) > 0).map(e => ({ ...e, amount: Number(e.amount) }))) {
    const kindOf = l => /pension|10\s*c|\beps\b/i.test(l) ? 'pension' : /\bpf\b|form\s*19|provident|withdrawal|settlement/i.test(l) ? 'pf' : 'other';
    const sameKind = (a, b) => kindOf(a) === kindOf(b) || kindOf(a) === 'other' || kindOf(b) === 'other';
    const dup = parts.find(p => sameKind(p.label, e.label) && Math.abs(p.amount - e.amount) <= Math.max(1, 0.02 * p.amount) && ((!p.settledDate && !e.settledDate) || (p.settledDate && e.settledDate && Math.abs(daysBetween(p.settledDate, e.settledDate)) <= 3)));
    if (dup) { if (String(e.label).length < String(dup.label).length) dup.label = e.label; continue; }
    parts.push(e);
  }
  const used = new Set(); const results = [];
  // match the largest parts first: they are the least likely to collide with ordinary credits
  for (const part of [...parts].sort((a, b) => b.amount - a.amount)) {
    if (!part.settledDate) { results.push({ ...part, verdict: 'NOT_SETTLED', explainEn: `${part.label}: EPFO does not show it as paid yet.`, explainHi: `${part.label}: EPFO में अभी भुगतान दर्ज नहीं है।` }); continue; }
    const remaining = (transactions || []).filter((t, i) => !used.has(i)).map(t => ({ ...t }));
    const index = (transactions || []).map((t, i) => i).filter(i => !used.has(i));
    const r = reconcile({ claim: { amount: part.amount, settledDate: part.settledDate }, transactions: remaining });
    const take = c => { const k = remaining.findIndex(t => t.date === c.date && Number(t.credit) === c.credit); if (k >= 0) used.add(index[k]); };
    if (['MATCH_FULL', 'MATCH_TDS', 'LIKELY'].includes(r.verdict) && r.best) take(r.best);
    if (['MATCH_SPLIT'].includes(r.verdict) || (r.verdict === 'LIKELY' && r.split && !r.best)) r.split?.parts.forEach(take);
    // Guard against misread EPFO amounts: never call a part missing when an unused, non-salary credit within 5% of it
    // arrived after its settlement date. Ask instead.
    if (r.verdict === 'NOT_FOUND') {
      const close = r.credits.find(c => c.label !== 'salary' && c.daysAfter >= -1 && c.daysAfter <= 30 && Math.abs(c.credit - part.amount) / part.amount <= 0.05);
      if (close) { r.verdict = 'AMBIGUOUS'; r.best = close; }
    }
    const where = r.best ? ` (${inr(r.best.credit)} on ${r.best.date})` : '';
    const en = { MATCH_FULL: `arrived${where}`, MATCH_TDS: `arrived after TDS${where}`, MATCH_SPLIT: 'arrived in parts', LIKELY: `probably arrived${where}; confirm the sender with your bank`,
      PARTIAL: 'only part arrived', NOT_FOUND: 'NOT in this bank account', AMBIGUOUS: 'unclear: a close credit exists, ask your bank', INSUFFICIENT: 'this bank page does not cover its date' }[r.verdict] || r.verdict;
    const hi = { MATCH_FULL: 'खाते में आ गया', MATCH_TDS: 'TDS कटकर आ गया', MATCH_SPLIT: 'हिस्सों में आ गया', LIKELY: 'शायद आ गया, बैंक से भेजने वाला पक्का कीजिए',
      PARTIAL: 'सिर्फ़ कुछ हिस्सा आया', NOT_FOUND: 'इस खाते में नहीं आया', AMBIGUOUS: 'साफ़ नहीं, बैंक से पूछिए', INSUFFICIENT: 'यह पासबुक पेज उस तारीख़ तक नहीं है' }[r.verdict] || r.verdict;
    results.push({ ...part, verdict: r.verdict, match: r.best || null, split: r.split || null, coverage: r.coverage,
      explainEn: `${part.label} ${inr(part.amount)} (paid by EPFO ${part.settledDate}): ${en}.`, explainHi: `${part.label} ${inr(part.amount)}: ${hi}।` });
  }
  const order = new Map(parts.map((p, i) => [p.label + p.amount, i]));
  results.sort((a, b) => order.get(a.label + a.amount) - order.get(b.label + b.amount));
  const arrived = results.filter(p => ['MATCH_FULL', 'MATCH_TDS', 'MATCH_SPLIT'].includes(p.verdict));
  const missing = results.filter(p => p.verdict === 'NOT_FOUND');
  const unsure = results.filter(p => !arrived.includes(p) && !missing.includes(p) && p.verdict !== 'NOT_SETTLED');
  const pending = results.filter(p => p.verdict === 'NOT_SETTLED');
  const sum = a => a.reduce((s, p) => s + p.amount, 0);
  const lines = [];
  const total = sum(results);
  const mismatch = claimTotal && Math.abs(total - Number(claimTotal)) > 1 ? { read: total, shown: Number(claimTotal) } : null;
  if (mismatch) lines.push([`Check the amounts: the EPFO parts read add up to ${inr(total)}, but the claim screen shows ${inr(mismatch.shown)}. The EPFO page may not have been read cleanly.`, `रकम जाँच लीजिए: EPFO के हिस्से ${inr(total)} बनते हैं, पर क्लेम स्क्रीन पर ${inr(mismatch.shown)} है। EPFO पेज शायद साफ़ नहीं पढ़ा गया।`]);
  if (arrived.length) lines.push([`Arrived: ${arrived.map(p => `${p.label} ${inr(p.amount)}`).join(', ')}.`, `आ गया: ${arrived.map(p => `${p.label} ${inr(p.amount)}`).join(', ')}।`]);
  if (missing.length) lines.push([`Paid by EPFO but NOT in your account: ${missing.map(p => `${p.label} ${inr(p.amount)}`).join(', ')}. Follow up on that claim specifically.`, `EPFO ने भेजा पर खाते में नहीं आया: ${missing.map(p => `${p.label} ${inr(p.amount)}`).join(', ')}। शिकायत इसी हिस्से की करनी है।`]);
  if (unsure.length) lines.push([`Unclear, confirm with your bank: ${unsure.map(p => `${p.label} ${inr(p.amount)}`).join(', ')}.`, `बैंक से पक्का करें: ${unsure.map(p => `${p.label} ${inr(p.amount)}`).join(', ')}।`]);
  if (pending.length) lines.push([`Not paid by EPFO yet (separate claim, not missing): ${pending.map(p => `${p.label} ${inr(p.amount)}`).join(', ')}.`, `EPFO ने अभी नहीं भेजा (अलग क्लेम है, गायब नहीं): ${pending.map(p => `${p.label} ${inr(p.amount)}`).join(', ')}।`]);
  return { parts: results, mismatch, arrived: sum(arrived), missing: sum(missing), unsure: sum(unsure), pending: sum(pending),
    explainEn: lines.map(l => l[0]).join(' '), explainHi: lines.map(l => l[1]).join(' '),
    evidence: missing.length ? `EPFO records show ${missing.map(p => `${p.label} of ${inr(p.amount)} paid on ${p.settledDate}`).join(' and ')}, but my bank passbook${missing[0].coverage?.to ? ` up to ${missing[0].coverage.to}` : ''} shows no matching credit.` : '' };
}
