/**
 * The tested Shesh engine (public/*.js: MeaningLock, the conversation controller, PassbookMatch, the case file,
 * the diagnosis checks and the output gate) is loaded at runtime from the Shesh server. This UI never carries
 * its own copy of the decision logic, so the code the Breaker and the test suite check is the code that runs here.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

export type Conv = any
export type Session = any
export type CaseFileData = any
export type ReconcileResult = any
export type LedgerResultData = any
export type Reader = {
  mode?: string
  agreed?: boolean
  rulesKind?: string | null
  llmKind?: string | null
  confidence?: number
  why?: string
  gloss?: string
}

export interface TurnOut {
  conv: Conv
  replies: string[]
  effects: { type: string; [k: string]: any }[]
}

export interface Engine {
  conversation: {
    newConversation: (o?: { today?: string; lang?: string }) => Conv
    startDocument: (conv: Conv, doc: any) => TurnOut
    startVoice: (conv: Conv) => TurnOut
    addStatement: (conv: Conv, txns: any[]) => TurnOut
    addLedger: (conv: Conv, payouts: any[], txns: any[]) => TurnOut
    turn: (conv: Conv, raw: string, o?: { understand?: ((b: any) => Promise<any>) | null; lang?: string | null; prob?: number }) => Promise<TurnOut>
    sanitize: (raw: string) => { text: string; hit: boolean }
    LANG_NAMES: Record<string, string>
  }
  meaninglock: {
    PHASES: Record<string, string>
    getCards: (s: Session) => { id: string; tag: string; label: string; value: string; sourceId: string }[]
    buildDraft: (s: Session, lang?: string) => string
    finalizeEditedDraft: (s: Session, text: string) => { state: Session }
  }
  reconcile: {
    parseStatementText: (text: string, year?: number) => any[]
  }
  casefile: {
    buildLadder: (c: CaseFileData) => any[]
    nextStep: (c: CaseFileData) => any
    markFiled: (c: CaseFileData, reg: string, on: string) => CaseFileData
    addUtr: (c: CaseFileData, utr: string, on: string) => CaseFileData
    withDiagnosis: (c: CaseFileData, d: any) => CaseFileData
    addDiary: (c: CaseFileData, e: { who: string; said: string; date: string }) => CaseFileData
    rtiDraft: (c: CaseFileData) => string
    icsFor: (c: CaseFileData) => string
    shareLink: (c: CaseFileData, origin: string) => string
    sharedFields: (c: CaseFileData) => string[]
    readShared: (hash: string) => CaseFileData | null
    hrMessage: (c: CaseFileData, lang?: string) => string
    smsSummary: (c: CaseFileData) => string
    deskSummary: (cases: CaseFileData[], today: string) => any
    deskCsv: (cases: CaseFileData[]) => string
    store: { all: () => CaseFileData[]; save: (c: CaseFileData) => CaseFileData; remove: (id: string) => void }
  }
  diagnose: {
    detectMergedBank: (t: string) => any
    checkIfsc: (t: string) => any
    matchNames: (a: string, b: string) => any
  }
  speech: {
    toSpoken: (t: string) => string
    extractFacts: (t: string) => string[]
    sameFacts: (a: string, b: string) => boolean
    gateTranslate: (hi: string, target: string, tr: (t: string, target: string) => Promise<string>, phrases?: any) => Promise<{ text: string; lang: string; checked: boolean; reviewed?: boolean; fellBack?: boolean }>
  }
  readback: { READBACK_PHRASES: any }
  helpsheet: {
    caseSheet: (c: CaseFileData) => any
    enominationSheet: (plan?: any) => any
    deathClaimSheet: () => any
    loginSheet: (topic: string) => any
    sheetText: (s: any) => string
  }
  fixture: { DEMO_DATE: string; SAMPLE_READS: any; rupees: (n: number) => string; spokenDate: (iso: string) => string }
}

// A plain dynamic import of a same-origin URL; the bundler must leave it alone.
const load = (path: string): Promise<any> => import(/* webpackIgnore: true */ /* turbopackIgnore: true */ path)

let cached: Promise<Engine> | null = null
export function loadEngine(): Promise<Engine> {
  cached ??= Promise.all([
    load('/conversation.js'),
    load('/meaninglock.js'),
    load('/reconcile.js'),
    load('/casefile.js'),
    load('/diagnose.js'),
    load('/speech-text.js'),
    load('/readback-i18n.js'),
    load('/fixture.js'),
    load('/helpsheet.js'),
  ]).then(([conversation, meaninglock, reconcile, casefile, diagnose, speech, readback, fixture, helpsheet]) => ({
    conversation,
    meaninglock,
    reconcile,
    casefile,
    diagnose,
    speech,
    readback,
    fixture,
    helpsheet,
  }))
  cached.catch(() => {
    cached = null
  })
  return cached
}
