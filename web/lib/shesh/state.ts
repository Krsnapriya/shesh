import type {
  AsyncStatus,
  CaseFile,
  Diagnosis,
  DocFields,
  Fact,
  Gate,
  LangCode,
  LedgerResult,
  LensState,
  LogEntry,
  OrbState,
  PassbookResult,
  TraceRow,
} from './types'

export const OPENING = {
  hi: 'नमस्ते, मैं शेष हूँ। PF का पैसा “Settled” दिखता है पर खाते में नहीं आया? अपनी बात अपनी भाषा में बताइए, बोलकर या टाइप करके।',
  en: 'Hello, I am Shesh. Your PF shows “Settled” but the money never came? Tell me in your own language, by speaking or typing.',
}

/** Helper sheets: assisted filing for a case, e-nomination, and claims after a member dies. */
export type ArtifactKind = 'rti' | 'hr' | 'sms' | 'share' | 'sheet' | 'sheet-enomination' | 'sheet-death' | 'sheet-login'

export interface TextArtifact {
  kind?: ArtifactKind
  title: string
  body: string
  filename: string
  note?: string
}

/** Everything the panels draw. The decisions behind it live in the engine (public/*.js), never here. */
export interface SheshState {
  ready: boolean
  engineError: boolean
  lang: LangCode
  replyLang: string
  handsFree: boolean
  orb: OrbState
  flash: number
  reply: { sentences: string[]; active: number; subtitle: string; gate: Gate | null; lang: string }
  live: string
  log: LogEntry[]
  phase: string
  doc: {
    status: AsyncStatus | 'skipped'
    image: string | null
    fields: DocFields | null
    note: string | null
    error: string | null
    returned: { date?: string | null; said?: boolean } | null
  }
  lens: LensState
  passbook: { status: AsyncStatus; image: string | null; result: PassbookResult | null; error: string | null; note: string | null }
  ledger: { status: AsyncStatus; result: LedgerResult | null; error: string | null; note: string | null }
  facts: Fact[]
  trace: TraceRow[]
  diagnosis: Diagnosis
  caseFile: CaseFile | null
  draft: { text: string | null; lang: 'hi' | 'en'; short: boolean; reportedFull: boolean }
  chips: [string, string][]
  artifact: TextArtifact | null
  consent: 'unknown' | 'granted' | 'declined'
  speechDowngraded: boolean
  readOnly: boolean
  helperShares: string[]
}

export function createInitialState(): SheshState {
  return {
    ready: false,
    engineError: false,
    lang: 'auto',
    replyLang: 'hi-IN',
    handsFree: false,
    orb: 'idle',
    flash: 0,
    reply: { sentences: [OPENING.hi], active: -1, subtitle: OPENING.en, gate: null, lang: 'hi-IN' },
    live: '',
    log: [],
    phase: 'welcome',
    doc: { status: 'empty', image: null, fields: null, note: null, error: null, returned: null },
    lens: {
      readers: [
        { id: 'rules', label: 'Rules reader', kind: null, available: true },
        { id: 'llm', label: 'Language model', kind: null, available: false },
      ],
      agree: null,
      why: null,
      question: null,
      branches: [],
      blocked: [],
    },
    passbook: { status: 'empty', image: null, result: null, error: null, note: null },
    ledger: { status: 'empty', result: null, error: null, note: null },
    facts: [],
    trace: [],
    diagnosis: { bank: null, name: null },
    caseFile: null,
    draft: { text: null, lang: 'hi', short: false, reportedFull: false },
    chips: [],
    artifact: null,
    consent: 'unknown',
    speechDowngraded: false,
    readOnly: false,
    helperShares: [],
  }
}

type Patch<T> = Partial<T>

export type Action =
  | { type: 'set'; patch: Patch<SheshState> }
  | { type: 'doc'; patch: Patch<SheshState['doc']> }
  | { type: 'passbook'; patch: Patch<SheshState['passbook']> }
  | { type: 'ledger'; patch: Patch<SheshState['ledger']> }
  | { type: 'log'; entry: LogEntry }
  | { type: 'gloss'; gloss: string }
  | { type: 'reply'; sentences: string[]; subtitle: string; gate: Gate | null; lang: string }
  | { type: 'subtitle'; subtitle: string }
  | { type: 'sentence'; index: number }
  | { type: 'reset'; state: SheshState }

let seq = 0
export const uid = (p: string) => `${p}_${Date.now().toString(36)}_${(seq++).toString(36)}`

export function reducer(state: SheshState, action: Action): SheshState {
  switch (action.type) {
    case 'set':
      return { ...state, ...action.patch }
    case 'doc':
      return { ...state, doc: { ...state.doc, ...action.patch } }
    case 'passbook':
      return { ...state, passbook: { ...state.passbook, ...action.patch } }
    case 'ledger':
      return { ...state, ledger: { ...state.ledger, ...action.patch } }
    case 'log':
      return { ...state, log: [...state.log, action.entry] }
    case 'gloss': {
      // attach the model's gloss to the worker's latest line
      const i = state.log.findLastIndex((l) => l.role === 'worker')
      if (i < 0 || !action.gloss) return state
      const log = state.log.slice()
      log[i] = { ...log[i], gloss: action.gloss }
      return { ...state, log }
    }
    case 'reply':
      return { ...state, reply: { sentences: action.sentences, active: 0, subtitle: action.subtitle, gate: action.gate, lang: action.lang } }
    case 'subtitle':
      return { ...state, reply: { ...state.reply, subtitle: action.subtitle } }
    case 'sentence':
      return { ...state, reply: { ...state.reply, active: action.index } }
    case 'reset':
      return action.state
  }
}

export type { DocFields }
