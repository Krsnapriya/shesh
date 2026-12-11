export type LangCode =
  | 'auto'
  | 'hi-IN'
  | 'te-IN'
  | 'ta-IN'
  | 'bn-IN'
  | 'mr-IN'
  | 'kn-IN'
  | 'gu-IN'
  | 'ml-IN'
  | 'pa-IN'
  | 'od-IN'
  | 'en-IN'

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking'

export type Phase = 'opening' | 'asked_payment' | 'asked_origin' | 'asked_amount' | 'open'

export type AsyncStatus = 'empty' | 'loading' | 'done' | 'error'

export interface Capabilities {
  speechConfigured: boolean
  documentsConfigured?: boolean
  configured?: boolean
  provider?: string
  providerName?: string
  llmLabel?: string
  visionLabel?: string
  trainsOnData?: boolean
  asrModel?: string
  ttsModel?: string
  llmModel?: string
  visionModel?: string
  languages?: string[]
}

export interface DocFields {
  amount: number | null
  status: string | null
  settledDate: string | null
  grievanceStatus: string | null
  disposedDate: string | null
  claimId: string | null
  remarks?: string | null
  fictional?: boolean
}

export interface Reading {
  kind: string
  likelihood: number
  meaning: string
}

export interface UnderstandResponse {
  kind: string
  confidence: number
  amount: number | null
  origin: string | null
  date: string | null
  readings: Reading[]
  gloss: string | null
  language: string | null
}

export interface Reader {
  id: 'rules' | 'llm'
  label: string
  kind: string | null
  confidence?: number
  available: boolean
}

export type BranchState = 'open' | 'locked' | 'ruled_out'

export interface Branch {
  id: string
  label: string
  next: string
  state: BranchState
}

export type FactSource = 'document' | 'worker' | 'unknown'

export interface Fact {
  id: string
  source: FactSource
  text: string
  addedAt: number
}

export interface StatementTxn {
  date: string
  description: string
  credit?: number | null
  debit?: number | null
}

export type CreditLabel = 'pf' | 'pf-part' | 'salary' | 'other'

export interface Credit {
  id: string
  date: string
  description: string
  credit: number | null
  debit: number | null
  label: CreditLabel
  pPF: number
  reasons: string[]
}

export type PassbookTone = 'found' | 'partial' | 'probable' | 'none'

export interface PassbookResult {
  bank: string | null
  verdict: string
  tone: PassbookTone
  headline: string
  explain: string
  confidence: number | null
  coverage: string
  credits: Credit[]
  noticed: { credit: Credit; looksLike: CreditLabel; reasons: string[] } | null
}

export interface EpfoPayout {
  label: string
  type: string
  amount: number
  settledDate: string | null
  status: string
}

export type LedgerVerdict =
  | 'MATCH_FULL'
  | 'MATCH_TDS'
  | 'MATCH_SPLIT'
  | 'LIKELY'
  | 'PARTIAL'
  | 'NOT_FOUND'
  | 'AMBIGUOUS'
  | 'INSUFFICIENT'
  | 'NOT_SETTLED'
  | 'LEDGER'

export interface LedgerPart {
  id: string
  label: string
  type: string
  amount: number
  settledDate: string | null
  verdict: LedgerVerdict
  bankMatch: { date: string; amount: number; description: string } | null
  note: string
}

export interface LedgerResult {
  parts: LedgerPart[]
  missingAmount: number
  headline: string
  explain: string
  mismatch: { read: number; shown: number } | null
}

export type RungState = 'next' | 'done' | 'upcoming'

export interface Rung {
  id: string
  title: string
  where: string
  who: string
  what: string
  when: string
  link?: { href: string; label: string }
  source?: { href: string; label: string }
  call?: string
  state: RungState
}

export interface DiaryEntry {
  id: string
  date: string
  who: string
  what: string
}

export interface TraceRow {
  id: string
  action: string
  reason: string
  at: number
}

export interface Gate {
  tone: 'ok' | 'warn'
  text: string
}

export interface LogEntry {
  id: string
  role: 'worker' | 'shesh'
  text: string
  gloss?: string
}

export interface BankCheck {
  tone: 'merged' | 'ok' | 'unknown'
  title: string
  detail: string
}

export interface NameToken {
  a: string
  b: string
  match: 'same' | 'initial' | 'close' | 'different'
}

export interface NameCheck {
  tone: 'same' | 'probable' | 'different'
  title: string
  detail: string
  tokens: NameToken[]
}

export interface Diagnosis {
  bank: BankCheck | null
  name: NameCheck | null
}

export interface CaseFile {
  caseId: string
  rungs: Rung[]
  diary: DiaryEntry[]
  utr: string | null
  regNo: string | null
}

export interface LensState {
  readers: Reader[]
  agree: boolean | null
  why: string | null
  question: string | null
  branches: Branch[]
  blocked: string[]
}

export interface Reply {
  hi: string
  en: string
}
