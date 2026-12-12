import { names } from './provider-names'
/**
 * View model: turns the engine's real state into what each panel draws. It decides nothing.
 * Every verdict, branch and fact shown here comes from the tested engine (public/*.js).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { CaseFileData, Conv, Engine, LedgerResultData, ReconcileResult, Reader as EngineReader } from './engine'
import { formatINR, shortDate } from './speech-text'
import type {
  BankCheck,
  Branch,
  CaseFile,
  Credit,
  CreditLabel,
  Fact,
  LedgerPart,
  LedgerResult,
  LensState,
  NameCheck,
  NameToken,
  PassbookResult,
  PassbookTone,
  Rung,
  TraceRow,
} from './types'

// ---------- Meaning Lens ----------
export interface LensMemory {
  question: string
  alternatives: { meaning: string; bestAction: string }[]
  blocked: string[]
}

/** Remember the last question that had two or more meanings leading to different actions (classic renderLens). */
export function updateLensMemory(prev: LensMemory | null, session: any): LensMemory | null {
  const last = session?.receipts?.at?.(-1)
  if (last?.alternatives?.length >= 2) return { question: session.lastReply, alternatives: last.alternatives, blocked: last.blocked || [] }
  return prev
}

function resolveAlt(meaning: string, session: any): 'locked' | 'ruled_out' | null {
  const m = String(meaning || '').toLowerCase()
  const w = session?.worker || {}
  const claim = Number(session?.document?.amount || 0)
  const amt = w.amountReceived
  const phaseSource = session?.phase === 'source'
  if (/salary/.test(m)) return w.origin === 'salary' ? 'locked' : w.origin !== 'unknown' ? 'ruled_out' : null
  if (/unknown/.test(m)) return w.origin === 'unknown' && !phaseSource ? 'locked' : w.origin !== 'unknown' ? 'ruled_out' : null
  if (/full/.test(m)) return typeof amt === 'number' && claim ? (amt === claim ? 'locked' : 'ruled_out') : null
  if (/partial/.test(m)) return typeof amt === 'number' && claim ? (amt < claim ? 'locked' : 'ruled_out') : null
  if (/pf/.test(m)) return w.origin === 'pf' ? 'locked' : w.origin !== 'unknown' ? 'ruled_out' : null
  return null
}

export function lensView(session: any, reader: EngineReader | null, mem: LensMemory | null, llmAvailable: boolean): LensState {
  const agreed = reader ? reader.agreed !== false : null
  const branches: Branch[] = (mem?.alternatives || []).map((a, i) => {
    const st = resolveAlt(a.meaning, session)
    return {
      id: `alt${i}`,
      label: a.meaning,
      next: String(a.bestAction || '').replaceAll('_', ' ').toLowerCase(),
      state: st === 'locked' ? 'locked' : st === 'ruled_out' ? 'ruled_out' : 'open',
    }
  })
  return {
    readers: [
      { id: 'rules', label: 'Rules reader', kind: reader?.rulesKind ?? null, available: true },
      {
        id: 'llm',
        label: names.llm,
        kind: reader?.llmKind ?? null,
        confidence: reader?.llmKind ? reader?.confidence : undefined,
        available: llmAvailable || !!reader?.llmKind,
      },
    ],
    agree: reader ? (reader.llmKind ? agreed : null) : null,
    why: reader?.why ?? null,
    question: mem?.question ?? null,
    branches,
    blocked: (mem?.blocked || []).map((b) => `✕ blocked: ${b}`),
  }
}

// ---------- Facts ----------
const TAG_SOURCE: Record<string, Fact['source']> = { 'Document says': 'document', 'You said': 'worker', 'Not known yet': 'unknown' }
export function factsView(E: Engine, session: any, seen: Map<string, number>): Fact[] {
  if (!session || session.phase === 'welcome') return []
  const now = Date.now()
  return E.meaninglock.getCards(session).map((c) => {
    const key = `${c.label}|${c.value}`
    if (!seen.has(key)) seen.set(key, now)
    return { id: c.id, source: TAG_SOURCE[c.tag] ?? 'unknown', text: `${c.label}: ${c.value}`, addedAt: seen.get(key)! }
  })
}

// ---------- Decision trace ----------
export function traceView(session: any, reader: EngineReader | null): TraceRow[] {
  const rows: TraceRow[] = (session?.receipts || [])
    .slice(-14)
    .reverse()
    .map((r: any) => ({ id: r.id, action: r.action, reason: r.reason, at: 0 }))
  if (reader?.gloss) rows.unshift({ id: 'gloss', action: `LAST HEARD (${names.llm} gloss)`, reason: `“${reader.gloss}”`, at: 0 })
  return rows
}

// ---------- PassbookMatch ----------
const TONE: Record<string, PassbookTone> = {
  MATCH_FULL: 'found',
  MATCH_TDS: 'found',
  MATCH_SPLIT: 'found',
  LIKELY: 'probable',
  AMBIGUOUS: 'probable',
  PARTIAL: 'partial',
  NOT_FOUND: 'none',
  INSUFFICIENT: 'partial',
}
const HEADLINE: Record<string, string> = {
  MATCH_FULL: 'Your PF arrived',
  MATCH_TDS: 'Your PF arrived, after TDS',
  MATCH_SPLIT: 'Your PF arrived in parts',
  LIKELY: 'Probably your PF: confirm the sender with your bank',
  AMBIGUOUS: 'Not clear: ask your bank who sent it',
  PARTIAL: 'Only part of the PF arrived',
  NOT_FOUND: 'No PF credit found on this page',
  INSUFFICIENT: 'This page does not cover the settlement date',
}

export function passbookView(r: ReconcileResult, txns: any[], bank: string | null): PassbookResult {
  const byKey = new Map<string, any>((r.credits || []).map((c: any) => [`${c.date}|${c.credit}`, c]))
  const credits: Credit[] = (txns || []).map((t: any, i: number) => {
    const c = t.credit ? byKey.get(`${t.date}|${Number(t.credit)}`) : null
    return {
      id: `t${i}`,
      date: t.date,
      description: t.description ?? t.desc ?? '',
      credit: t.credit ? Number(t.credit) : null,
      debit: t.debit ? Number(t.debit) : null,
      label: (c?.label as CreditLabel) ?? 'other',
      pPF: c?.pPF ?? 0,
      reasons: c?.reasons ?? [],
    }
  })
  const cov = r.coverage || {}
  const obs = r.observed
  const noticed = obs
    ? {
        credit: credits.find((c) => c.date === obs.date && c.credit === obs.credit) ?? credits[0],
        looksLike: (obs.label as CreditLabel) ?? 'other',
        reasons: obs.reasons ?? [],
      }
    : null
  return {
    bank,
    verdict: r.verdict,
    tone: TONE[r.verdict] ?? 'probable',
    headline: HEADLINE[r.verdict] ?? r.verdict,
    explain: r.explainEn,
    confidence: r.confidence ?? null,
    coverage: cov.from ? `Page covers ${shortDate(cov.from)} – ${shortDate(cov.to)}${cov.ok ? '' : ' · does not reach 5 days after settlement'}` : 'No dated rows read',
    credits,
    noticed,
  }
}

// ---------- Two-ledger match ----------
export function ledgerView(L: LedgerResultData): LedgerResult {
  const parts: LedgerPart[] = (L.parts || []).map((p: any, i: number) => ({
    id: `p${i}`,
    label: p.label,
    type: /pension|10\s*c/i.test(p.label) ? 'pension' : 'pf',
    amount: p.amount,
    settledDate: p.settledDate ?? null,
    verdict: p.verdict,
    bankMatch: p.match ? { date: p.match.date, amount: p.match.credit, description: p.match.desc ?? p.match.description ?? '' } : null,
    note: p.explainEn,
  }))
  const headline = L.missing
    ? `${formatINR(L.missing)} paid by EPFO is not in this account`
    : L.unsure
      ? `${formatINR(L.unsure)} needs confirming with your bank`
      : 'Every EPFO payout shows in this account'
  return { parts, missingAmount: L.missing || 0, headline, explain: L.explainEn, mismatch: L.mismatch ?? null }
}

// ---------- Diagnosis ----------
const title = (s: string) => s.replace(/\b\w/g, (x) => x.toUpperCase())
export function bankView(bankText: string, merged: any, ifsc: any): BankCheck | null {
  if (!bankText?.trim()) return null
  if (merged)
    return {
      tone: 'merged',
      title: `${title(merged.names[0])} is now ${merged.into}`,
      detail: `Merged${merged.year ? ` in ${merged.year}` : ''}. If your UAN still has the old IFSC, the PF payment can bounce. Get the new IFSC from your branch and ask HR to approve it in UAN KYC.`,
    }
  if (ifsc?.status === 'invalid') return { tone: 'unknown', title: 'That IFSC does not look right', detail: ifsc.why }
  if (ifsc?.status === 'ok')
    return { tone: 'ok', title: 'IFSC looks current', detail: 'This IFSC is not one of the codes retired by the 2017–2020 bank mergers.' }
  return { tone: 'ok', title: 'Not a merged bank', detail: 'This bank was not part of the 2017–2020 mergers, so an old IFSC is not the likely cause.' }
}

export function nameView(a: string, b: string, r: any): NameCheck | null {
  if (!a?.trim() || !b?.trim() || !r) return null
  const tokens: NameToken[] = (r.pairs || []).map((p: any) => ({
    a: p[0] ?? '—',
    b: p[1] ?? '—',
    match: !p[0] || !p[1] ? 'different' : p[0].length === 1 || p[1].length === 1 ? 'initial' : p[2] >= 0.97 ? 'same' : 'close',
  }))
  if (r.verdict === 'same')
    return { tone: 'same', title: 'Same name', detail: r.notes?.[0] || 'Only the spelling or script differs. Not the likely cause.', tokens }
  if (r.verdict === 'variant')
    return {
      tone: 'probable',
      title: 'Probably the same person, but records may still reject it',
      detail: `${(r.notes || []).join(' ')} EPFO can treat this as a mismatch: ask HR to correct it.`.trim(),
      tokens,
    }
  return { tone: 'different', title: 'Names do not match', detail: 'Bank and EPFO names differ. This can be the real reason the money is stuck. It is now the first step in your case.', tokens }
}

// ---------- Case ladder ----------
export function caseView(c: CaseFileData | null, E: Engine): CaseFile | null {
  if (!c) return null
  const ladder: any[] = c.ladder ?? E.casefile.buildLadder(c)
  const nextIdx = ladder.findIndex((r) => !r.done)
  const rungs: Rung[] = ladder.map((r, i) => ({
    id: r.id,
    title: r.title,
    where: r.where,
    who: r.who,
    what: r.what,
    when: r.when,
    link: r.link ? { href: r.link, label: new URL(r.link).hostname.replace(/^www\./, '') } : undefined,
    source: r.src ? { label: r.src.label, href: r.src.url } : undefined,
    call: r.tel,
    state: r.done ? 'done' : i === nextIdx ? 'next' : 'upcoming',
  }))
  return {
    caseId: c.id,
    rungs,
    diary: (c.diary || []).map((d: any, i: number) => ({ id: `d${i}`, date: d.date, who: d.who, what: d.said })),
    utr: c.utr ?? null,
    regNo: c.regNo ?? null,
  }
}

// ---------- Shortcut chips (typed shortcuts, same as saying it) ----------
type Chip = [label: string, value: string]
const CHIPS: Record<string, Chip[]> = {
  welcome: [['Complaint बंद हो गई, पर पैसे नहीं आए', 'Complaint बंद हो गई, पर मेरे पैसे नहीं आए'], ['नॉमिनी जोड़ना है', 'mujhe PF mein nominee jodna hai'], ['घर में मृत्यु: PF कैसे मिले', 'ghar mein PF member ki death ho gayi, PF kaise milega'], ['मृत्यु के बाद क्लेम Settled, पैसा नहीं', 'papa ki death ke baad claim settled hua par paisa nahi aaya'], ['OTP नहीं आता / UAN नहीं पता', 'OTP nahi aata']],
  full_confirm: [['हाँ, पूरे आ गए', 'haan'], ['नहीं, पूरे नहीं', 'nahi']],
  evidence: [['हाँ, सही है', 'haan'], ['नहीं, गलत है', 'nahi']],
  problem: [['Complaint बंद हो गई, पर पैसे नहीं आए', 'Complaint बंद हो गई, पर मेरे पैसे नहीं आए'], ['नॉमिनी जोड़ना है', 'mujhe PF mein nominee jodna hai'], ['घर में मृत्यु: PF कैसे मिले', 'ghar mein PF member ki death ho gayi, PF kaise milega'], ['मृत्यु के बाद क्लेम Settled, पैसा नहीं', 'papa ki death ke baad claim settled hua par paisa nahi aaya'], ['OTP नहीं आता / UAN नहीं पता', 'OTP nahi aata']],
  problem_confirm: [['हाँ', 'haan'], ['रुको, कल एक payment आया था…', 'रुको, कल एक payment आया था, PF का था या salary का, पता नहीं']],
  source: [['कोई पेमेंट नहीं आया', 'nahi, koi payment nahi aaya'], ['PF का था', 'haan EPFO likha tha'], ['Salary थी', 'nahi, salary thi'], ['पता नहीं', 'pata nahi']],
  amount: [['पूरे आए', 'poore aa gaye'], ['दस हज़ार', 'das hazaar'], ['पता नहीं', 'pata nahi']],
  consent: [['हाँ, बनाओ', 'haan bana do'], ['नहीं', 'nahi']],
  review: [['English में', 'English mein'], ['छोटा करो', 'short karo'], ['दोबारा सुनाओ', 'dobara sunao']],
}
const DIAG_CHIPS: Record<string, Chip[]> = {
  bank: [['SBI', 'SBI'], ['Syndicate Bank', 'Syndicate Bank'], ['छोड़ें', 'skip']],
  name_bank: [['Ramesh Kumar Yadav', 'Ramesh Kumar Yadav'], ['छोड़ें', 'skip']],
  name_epfo: [['R. K. Yadav', 'R. K. Yadav'], ['पता नहीं', 'pata nahi']],
}
const CASE_CHIPS: Chip[] = [
  ['आगे क्या करूँ?', 'aage kya karun'],
  ['File कर दिया…', 'file kar diya, number EPFIGMS/E/2026/0012345'],
  ['UTR मिला…', 'UTR mila N326261234567890'],
  ['पर्चा: मददगार के लिए', 'parcha'],
  ['मदद कहाँ मिलेगी?', 'madad kahan milegi'],
  ['OTP नहीं आता', 'OTP nahi aata'],
]
const PENDING_YESNO: Chip[] = [['हाँ', 'haan'], ['नहीं', 'nahi']]
// Planning nominees by voice: relations only, never names or Aadhaar.
const NOM_CHIPS: Record<string, Chip[]> = {
  who: [['पत्नी और दो बच्चे', 'patni aur do bachche'], ['पति और बेटी', 'pati aur beti'], ['माँ और पिता', 'maa aur pita'], ['छोड़ें', 'chhodo']],
  share: [['हाँ, बराबर', 'haan'], ['छोड़ें', 'chhodo']],
  minor: [['हाँ', 'haan'], ['नहीं', 'nahi']],
}

// The same shortcuts for someone Shesh is answering in English or Telugu: each value is a sentence the rules
// understand in that language (tested in tests/reply-i18n.test.mjs), so tapping one never flips the reply language.
type ChipSet = { chips: Record<string, Chip[]>; diag: Record<string, Chip[]>; kase: Chip[]; yesno: Chip[]; nom: Record<string, Chip[]> }
export const CHIP_SETS: Record<string, ChipSet> = {
  'en-IN': {
    chips: {
      welcome: [['Complaint closed, but no money came', 'My complaint was closed but my money did not come'], ['Add a nominee', 'I want to add a nominee in PF'], ['A death in the family: getting the PF', 'a PF member in my family died, how do I get the PF'], ['Settled after a death, no money', 'my father died, the claim is settled but the money did not come'], ['OTP not coming', 'OTP is not coming']],
      full_confirm: [['Yes, all of it came', 'yes'], ['No, not all', 'no']],
      evidence: [['Yes, correct', 'yes'], ['No, wrong', 'no']],
      problem_confirm: [['Yes', 'yes'], ['Wait, a payment came yesterday…', 'wait, a payment came yesterday, I do not know if it was PF or salary']],
      source: [['No payment came', 'no payment came'], ['It was PF', 'yes it said EPFO'], ['It was salary', 'no it was salary'], ["Don't know", "I don't know"]],
      amount: [['All of it came', 'all of it came'], ['Ten thousand', 'ten thousand'], ["Don't know", "I don't know"]],
      consent: [['Yes, make it', 'yes make it'], ['No', 'no']],
      review: [['Read it out', 'read it out'], ['Make it short', 'make it short'], ['Repeat', 'repeat']],
    },
    diag: { bank: [['SBI', 'SBI'], ['Syndicate Bank', 'Syndicate Bank'], ['Skip', 'skip']], name_bank: [['Ramesh Kumar Yadav', 'Ramesh Kumar Yadav'], ['Skip', 'skip']], name_epfo: [['R. K. Yadav', 'R. K. Yadav'], ["Don't know", "I don't know"]] },
    kase: [['What next?', 'what should I do next'], ['I filed it…', 'I filed it, number EPFIGMS/E/2026/0012345'], ['Got the UTR…', 'I got the UTR N326261234567890'], ['Sheet for a helper', 'sheet'], ['Where can I get help?', 'where can I get help'], ['OTP not coming', 'OTP is not coming']],
    yesno: [['Yes', 'yes'], ['No', 'no']],
    nom: { who: [['Wife and two children', 'wife and two children'], ['Husband and daughter', 'husband and daughter'], ['Mother and father', 'mother and father'], ['Skip', 'skip']], share: [['Yes, equal', 'yes'], ['Skip', 'skip']], minor: [['Yes', 'yes'], ['No', 'no']] },
  },
  'te-IN': {
    chips: {
      welcome: [['ఫిర్యాదు మూసేశారు, డబ్బు రాలేదు', 'నా ఫిర్యాదు మూసేశారు కానీ నా పీఎఫ్ డబ్బులు రాలేదు'], ['నామినీ చేర్చాలి', 'పీఎఫ్ లో నామినీ చేర్చాలి'], ['ఇంట్లో మరణం: పీఎఫ్ ఎలా?', 'మా ఇంట్లో పీఎఫ్ సభ్యుడు చనిపోయారు, పీఎఫ్ ఎలా వస్తుంది'], ['మరణం తర్వాత సెటిల్డ్, డబ్బు రాలేదు', 'మా నాన్న చనిపోయారు, క్లెయిమ్ సెటిల్ అయింది కానీ డబ్బు రాలేదు'], ['OTP రావడం లేదు', 'OTP రావడం లేదు']],
      full_confirm: [['అవును, మొత్తం వచ్చింది', 'అవును'], ['లేదు, మొత్తం రాలేదు', 'లేదు']],
      evidence: [['అవును, సరైనది', 'అవును'], ['లేదు, తప్పు', 'లేదు']],
      problem_confirm: [['అవును', 'అవును'], ['ఆగండి, నిన్న ఒక పేమెంట్ వచ్చింది…', 'ఆగండి, నిన్న ఒక పేమెంట్ వచ్చింది, పీఎఫ్ దా జీతమా తెలియదు']],
      source: [['ఏ పేమెంట్ రాలేదు', 'ఏ పేమెంట్ రాలేదు'], ['పీఎఫ్ ది', 'అవును EPFO అని ఉంది'], ['జీతం', 'లేదు, అది జీతం'], ['తెలియదు', 'తెలియదు']],
      amount: [['మొత్తం వచ్చింది', 'మొత్తం వచ్చింది'], ['పది వేలు', 'పది వేలు'], ['తెలియదు', 'తెలియదు']],
      consent: [['అవును, తయారు చేయండి', 'అవును, తయారు చేయండి'], ['లేదు', 'లేదు']],
      review: [['వినిపించండి', 'వినిపించండి'], ['చిన్నగా', 'చిన్నగా'], ['మళ్ళీ చెప్పండి', 'మళ్ళీ చెప్పండి']],
    },
    diag: { bank: [['SBI', 'SBI'], ['Syndicate Bank', 'Syndicate Bank'], ['వదిలేయండి', 'వదిలేయండి']], name_bank: [['Ramesh Kumar Yadav', 'Ramesh Kumar Yadav'], ['వదిలేయండి', 'వదిలేయండి']], name_epfo: [['R. K. Yadav', 'R. K. Yadav'], ['తెలియదు', 'తెలియదు']] },
    kase: [['తర్వాత ఏమి చేయాలి?', 'తర్వాత ఏమి చేయాలి?'], ['ఫిర్యాదు పంపాను…', 'ఫిర్యాదు పంపాను, నంబర్ EPFIGMS/E/2026/0012345'], ['UTR వచ్చింది…', 'UTR N326261234567890'], ['సహాయకుడికి షీట్', 'షీట్'], ['సహాయం ఎక్కడ?', 'సహాయం ఎక్కడ దొరుకుతుంది'], ['OTP రావడం లేదు', 'OTP రావడం లేదు']],
    yesno: [['అవును', 'అవును'], ['లేదు', 'లేదు']],
    nom: { who: [['భార్య, ఇద్దరు పిల్లలు', 'భార్య మరియు ఇద్దరు పిల్లలు'], ['భర్త, కూతురు', 'భర్త మరియు కూతురు'], ['అమ్మ, నాన్న', 'అమ్మ మరియు నాన్న'], ['వదిలేయండి', 'వదిలేయండి']], share: [['అవును, సమానంగా', 'అవును'], ['వదిలేయండి', 'వదిలేయండి']], minor: [['అవును', 'అవును'], ['లేదు', 'లేదు']] },
  },
}
const HINDI: ChipSet = { chips: CHIPS, diag: DIAG_CHIPS, kase: CASE_CHIPS, yesno: PENDING_YESNO, nom: NOM_CHIPS }

export function chipsFor(conv: Conv | null): Chip[] {
  if (!conv) return CHIPS.welcome
  const L = CHIP_SETS[conv.replyLang] ?? HINDI
  if (conv.pendingScope || conv.pendingCaseAction || conv.pendingConflict || conv.pendingEvidence || conv.session?.pending) return L.yesno
  if (conv.nom) return L.nom[conv.nom.step] ?? []
  if (conv.diag?.step) return L.diag[conv.diag.step] ?? []
  const phase = conv.session?.phase
  if (conv.activeCase && ['review', 'summary', 'welcome'].includes(phase)) return L.kase
  return L.chips[phase] ?? []
}
