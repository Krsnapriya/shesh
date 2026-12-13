'use client'

/**
 * Thin adapter between the redesigned UI and the tested Shesh engine.
 * Every decision (what was meant, what to ask, what to draft, which case step is next, whether the passbook shows
 * the PF) is made by the engine's conversation controller (public/conversation.js), the same one the WhatsApp
 * channel uses. This file only owns audio, rendering and the browser's local case store.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import useSWR from 'swr'
import { toast } from 'sonner'
import * as api from '@/lib/shesh/api'
import { names, setProviderNames } from '@/lib/shesh/provider-names'
import { type Conv, type Engine, type Reader as EngineReader, type TurnOut, loadEngine } from '@/lib/shesh/engine'
import { splitSentences } from '@/lib/shesh/speech-text'
import { OPENING, createInitialState, reducer, uid, type SheshState, type TextArtifact, type ArtifactKind } from '@/lib/shesh/state'
import type { Capabilities, Gate, LangCode } from '@/lib/shesh/types'
import { useVoice, type VoiceError } from '@/lib/shesh/use-voice'
import { showPanel } from '@/lib/shesh/show-panel'
import {
  type LensMemory,
  bankView,
  caseView,
  chipsFor,
  factsView,
  ledgerView,
  lensView,
  nameView,
  passbookView,
  traceView,
  updateLensMemory,
} from '@/lib/shesh/view'

type ImageSource = 'sample' | { image: string }

interface SheshContextValue {
  state: SheshState
  caps: Capabilities | undefined
  serverVoice: boolean
  levelRef: React.MutableRefObject<number>
  consentOpen: boolean
  helpdeskOpen: boolean
  setHelpdeskOpen: (v: boolean) => void
  send: (text: string) => void
  toggleMic: () => void
  grantConsent: () => void
  declineConsent: () => void
  setLang: (l: LangCode) => void
  setHandsFree: (v: boolean) => void
  loadDocument: (source: 'sample' | 'none' | { image: string }) => void
  loadPassbook: (source: ImageSource | { sms: string }) => void
  loadLedger: (source: ImageSource) => void
  diagnose: (bank: string, bankName: string, epfoName: string) => void
  speakText: (text: string, lang: string) => void
  explain: (hiText: string) => void
  editDraft: (text: string) => void
  addDiary: (who: string, what: string) => void
  openArtifact: (kind: ArtifactKind, plan?: unknown) => void
  closeArtifact: () => void
  shareNow: () => void
  downloadIcs: () => void
  sendToHelpDesk: () => Promise<string | null>
  voiceNote: () => Promise<void>
  desk: () => { summary: DeskSummary; csv: string } | null
  reset: () => void
}

export interface DeskSummary {
  total: number
  filed: number
  causes: Record<string, number>
  names: number
  passbook: Record<string, number>
  nextSteps: Record<string, number>
  overdue: { id: string; step: string; due: string }[]
}

const SheshContext = createContext<SheshContextValue | null>(null)

export function useShesh() {
  const ctx = useContext(SheshContext)
  if (!ctx) throw new Error('useShesh must be used inside SheshProvider')
  return ctx
}

export function downloadText(filename: string, text: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const sampleNote = () => `Sample values (no document reader on this server) · confirm by voice`

export function SheshProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState)
  const stateRef = useRef(state)
  stateRef.current = state
  const [consentOpen, setConsentOpen] = useState(false)
  const [helpdeskOpen, setHelpdeskOpen] = useState(false)

  const engineRef = useRef<Engine | null>(null)
  const convRef = useRef<Conv | null>(null)
  const caseShownRef = useRef(false)
  const x = useRef({
    reader: null as EngineReader | null,
    lensMem: null as LensMemory | null,
    seen: new Map<string, number>(),
    lockedOnce: false,
    statement: null as unknown[] | null,
    bank: null as string | null,
    helper: null as unknown,
  })
  const queue = useRef<Promise<void>>(Promise.resolve())
  const docReading = useRef<Promise<void> | null>(null)
  const sayToken = useRef(0)
  const shareArmedAt = useRef(0)

  const { data: caps } = useSWR('capabilities', api.getCapabilities, { revalidateOnFocus: false })
  setProviderNames(caps)
  const serverVoice = Boolean(caps?.speechConfigured) && !state.speechDowngraded
  const voiceRef = useRef(serverVoice)
  voiceRef.current = serverVoice
  // What this server can do besides speech: read documents (on-device OCR or a model), and a second reader (a language model).
  const docsRef = useRef(false)
  docsRef.current = Boolean(caps?.documentsConfigured)
  const llmRef = useRef(false)
  llmRef.current = Boolean(caps?.llmModel) && !state.speechDowngraded

  const downgrade = useCallback((why?: string) => {
    if (stateRef.current.speechDowngraded) return
    voiceRef.current = false
    dispatch({ type: 'set', patch: { speechDowngraded: true } })
    toast.warning(`${names.provider} is unavailable right now, so Shesh switched to your browser's speech.`, { description: why })
  }, [])
  useEffect(() => api.whenProviderDown((why) => downgrade(why)), [downgrade])

  // ---------- derived view: recomputed from the engine's state after every step ----------
  const sync = useCallback((patch: Partial<SheshState> = {}) => {
    const E = engineRef.current
    const conv = convRef.current
    if (!E || !conv) return
    const s = conv.session
    x.current.lensMem = updateLensMemory(x.current.lensMem, s)
    const lens = lensView(s, x.current.reader, x.current.lensMem, llmRef.current)
    const anyLocked = lens.branches.some((b) => b.state === 'locked')
    let flash = stateRef.current.flash
    if (anyLocked && !x.current.lockedOnce) {
      x.current.lockedOnce = true
      flash = Date.now()
    }
    if (!anyLocked) x.current.lockedOnce = false
    dispatch({
      type: 'set',
      patch: {
        phase: s.phase,
        replyLang: conv.replyLang,
        lens,
        flash,
        facts: factsView(E, s, x.current.seen),
        trace: traceView(s, x.current.reader),
        caseFile: caseView(conv.activeCase, E),
        chips: chipsFor(conv),
        draft: {
          text: s.final === 'reported_full' ? null : s.draft,
          lang: s.draftLanguage === 'en' ? 'en' : 'hi',
          short: !!s.draftShort,
          reportedFull: s.final === 'reported_full',
        },
        ...patch,
      },
    })
    dispatch({ type: 'doc', patch: s.document ? { fields: s.document } : {} })
  }, [])

  // ---------- speaking ----------
  const listenRef = useRef<() => void>(() => {})
  const sendRef = useRef<(t: string, meta?: { lang?: string; prob?: number }) => void>(() => {})

  const voice = useVoice({
    onFinal: (text, lang, prob) => {
      dispatch({ type: 'set', patch: { live: '' } })
      sendRef.current(text, { lang, prob })
    },
    onLive: (text) => dispatch({ type: 'set', patch: { live: text } }),
    onError: (kind: VoiceError) => {
      dispatch({ type: 'set', patch: { live: '', orb: 'idle' } })
      if (kind === 'server') {
        downgrade()
        toast('Please say that again: now using your browser to listen.')
      } else if (kind === 'mic-denied') toast.error('Microphone is blocked. You can type instead.')
      else if (kind === 'unsupported') toast.error('Voice input is not supported in this browser. Please type, or use Chrome.')
      else if (kind === 'empty' && !stateRef.current.handsFree) toast('I did not hear anything. Tap the mic and speak.')
    },
    onBargeIn: () => {
      toast('Interrupted. Listening…')
      listenRef.current()
    },
    onListenEnd: () => {
      if (stateRef.current.orb === 'listening') dispatch({ type: 'set', patch: { orb: 'thinking' } })
    },
  })

  const autoListen = useCallback(() => {
    const s = stateRef.current
    if (!s.handsFree || s.readOnly || ['summary', 'welcome'].includes(s.phase)) return
    if (s.consent !== 'granted') {
      if (s.consent === 'unknown') setConsentOpen(true)
      return
    }
    setTimeout(() => {
      if (stateRef.current.orb === 'idle') listenRef.current()
    }, 350)
  }, [])

  const play = useCallback(
    async (shown: string, lang: string, subtitle: string, gate: Gate | null, my: number) => {
      const E = engineRef.current
      const sentences = splitSentences(shown)
      const spoken =
        E && (lang === 'hi-IN' || lang === 'en-IN')
          ? sentences.map((t) => E.speech.toSpoken(t))
          : sentences.map((t) => t.replace(/[“”"‘’*_#]/g, ''))
      dispatch({ type: 'reply', sentences, subtitle, gate, lang })
      dispatch({ type: 'set', patch: { orb: 'speaking' } })
      const outcome = await voice.speak(shown, {
        lang,
        useServer: voiceRef.current,
        sentences,
        spoken,
        onSentence: (index) => dispatch({ type: 'sentence', index }),
        bargeIn: stateRef.current.handsFree && stateRef.current.consent === 'granted',
      })
      if (outcome === 'server-failed') downgrade()
      if (outcome === 'interrupted' || my !== sayToken.current) return
      dispatch({ type: 'sentence', index: sentences.length })
      dispatch({ type: 'set', patch: { orb: 'idle' } })
      autoListen()
    },
    [autoListen, downgrade, voice],
  )

  /** Output gate: a translation is spoken only if its amounts, dates and IDs match the verified Hindi. */
  const say = useCallback(
    async (hindi: string) => {
      const E = engineRef.current
      if (!E || !hindi.trim()) return
      const my = ++sayToken.current
      const target: string = convRef.current?.replyLang || 'hi-IN'
      const nFacts = E.speech.extractFacts(hindi).length
      const factsTag: Gate | null = nFacts ? { tone: 'ok', text: `✓ ${nFacts} fact${nFacts > 1 ? 's' : ''} checked` } : null
      let shown = hindi
      let lang = 'hi-IN'
      let subtitle = ''
      let gate: Gate | null = factsTag
      if (target !== 'hi-IN') {
        // Fixed English/Telugu lines need no translation service, so this runs with server voice or browser voice.
        {
          dispatch({ type: 'set', patch: { orb: 'thinking' } })
          const g = await E.speech.gateTranslate(
            hindi,
            target,
            (t, tg) => api.translate(t, tg, 'hi-IN').then((j) => j.text),
            E.readback.READBACK_PHRASES,
          )
          shown = g.text
          lang = g.lang
          subtitle = g.fellBack ? '' : hindi
          gate = g.reviewed
            ? { tone: 'ok', text: '✓ checked phrase' }
            : g.fellBack
              ? { tone: 'warn', text: '⚠ no checked line for this yet, so it is spoken in Hindi' }
              : factsTag
        }
      }
      if (my !== sayToken.current) return
      dispatch({ type: 'log', entry: { id: uid('log'), role: 'shesh', text: shown } })
      if (lang === 'hi-IN' && voiceRef.current) {
        // The English subtitle is shown only if it carries exactly the same facts.
        // From the checked English lines first; the translation service only for a sentence that has none.
        E.speech
          .gateTranslate(hindi, 'en-IN', (t, tg) => api.translate(t, tg, 'hi-IN').then((j) => j.text))
          .then((g) => {
            if (my === sayToken.current && g.lang === 'en-IN' && g.text) dispatch({ type: 'subtitle', subtitle: g.text })
          })
          .catch(() => {})
      }
      await play(shown, lang, subtitle, gate, my)
    },
    [play],
  )

  // ---------- applying one engine step ----------
  const applyOut = useCallback(
    (out: TurnOut) => {
      const E = engineRef.current
      if (!E) return
      convRef.current = out.conv
      let readDraft: string | null = null
      for (const e of out.effects) {
        switch (e.type) {
          case 'reading':
            x.current.reader = { ...e.reader, gloss: e.gloss }
            if (e.gloss) dispatch({ type: 'gloss', gloss: e.gloss })
            break
          case 'case':
            if (!x.current.helper) E.casefile.store.save(e.case)
            // The first time a case opens, show the complaint tab (message + steps); later updates only mark it.
            if (!caseShownRef.current) { caseShownRef.current = true; setTimeout(() => showPanel('p-followup'), 0) }
            break
          case 'passbook':
            dispatch({ type: 'passbook', patch: { status: 'done', error: null, result: passbookView(e.result, x.current.statement ?? [], x.current.bank) } })
            dispatch({ type: 'set', patch: { flash: Date.now() } })
            setTimeout(() => showPanel('p-passbook'), 0)
            break
          case 'ledger':
            dispatch({ type: 'ledger', patch: { status: 'done', error: null, result: ledgerView(e.result) } })
            dispatch({ type: 'set', patch: { flash: Date.now() } })
            break
          case 'diag': {
            setTimeout(() => showPanel('p-stuck'), 0)
            const prev = stateRef.current.diagnosis
            dispatch({
              type: 'set',
              patch: {
                diagnosis: {
                  bank: bankView(e.bankText, e.merged, e.ifsc) ?? prev.bank,
                  name: e.name ? nameView(e.a, e.b, e.name) : prev.name,
                },
              },
            })
            break
          }
          case 'returned':
            dispatch({ type: 'doc', patch: { returned: e.returned } })
            break
          case 'redacted':
            toast.warning('Sensitive numbers hidden. Never share OTPs, PINs or passwords.')
            break
          case 'read_draft':
            readDraft = e.draft
            break
          case 'rti':
            setTimeout(() => openArtifactRef.current('rti'), 0)
            break
          case 'hr':
            setTimeout(() => openArtifactRef.current('hr'), 0)
            break
          case 'share':
            setTimeout(() => openArtifactRef.current('share'), 0)
            break
          case 'sheet': {
            const k = e.kind === 'enomination' ? 'sheet-enomination' : e.kind === 'death' ? 'sheet-death' : e.kind === 'login' ? 'sheet-login' : 'sheet'
            setTimeout(() => openArtifactRef.current(k, e.kind === 'login' ? e.topic : e.plan ?? null), 0)
            break
          }
          case 'next':
          case 'reminders':
            showPanel('p-ladder')
            if (e.type === 'reminders') toast('Add the reminder dates to your calendar from step 07.')
            break
        }
      }
      sync()
      const replies = [...out.replies]
      if (readDraft) replies.unshift(readDraft)
      if (replies.length) void say(replies.join(' '))
      else dispatch({ type: 'set', patch: { orb: 'idle' } })
    },
    [say, sync],
  )

  // ---------- one turn: strictly in order, after any document that is still being read ----------
  const sendNow = useCallback(
    async (raw: string, meta: { lang?: string; prob?: number } = {}) => {
      const E = engineRef.current
      if (!E || !convRef.current || stateRef.current.readOnly) return
      if (docReading.current) await docReading.current
      const text = raw.trim()
      if (!text) return
      voice.stopSpeaking()
      dispatch({ type: 'log', entry: { id: uid('log'), role: 'worker', text: E.conversation.sanitize(text).text } })
      dispatch({ type: 'set', patch: { orb: 'thinking', live: '' } })
      const understand = llmRef.current ? (b: Record<string, unknown>) => api.understand(b) : null
      try {
        const out = await E.conversation.turn(convRef.current, text, { understand, lang: meta.lang ?? null, prob: meta.prob ?? 1 })
        applyOut(out)
      } catch {
        dispatch({ type: 'set', patch: { orb: 'idle' } })
        toast.error('Something went wrong. Please say that again.')
      }
    },
    [applyOut, voice],
  )
  const send = useCallback(
    (raw: string, meta?: { lang?: string; prob?: number }) => {
      queue.current = queue.current.then(() => sendNow(raw, meta)).catch(() => {})
    },
    [sendNow],
  )
  sendRef.current = send

  // ---------- listening ----------
  const startListening = useCallback(async () => {
    const s = stateRef.current
    if (s.readOnly) return
    voice.stopSpeaking()
    sayToken.current++
    dispatch({ type: 'set', patch: { orb: 'listening', live: '' } })
    const lang = s.lang === 'auto' ? 'auto' : s.lang
    const ok = await voice.startListening({ lang, useServer: voiceRef.current, autoStop: true })
    if (!ok) dispatch({ type: 'set', patch: { orb: 'idle' } })
  }, [voice])
  listenRef.current = () => void startListening()

  const toggleMic = useCallback(() => {
    const s = stateRef.current
    if (s.consent !== 'granted') {
      setConsentOpen(true)
      return
    }
    if (s.orb === 'listening') voice.stopListening()
    else void startListening()
  }, [startListening, voice])

  const grantConsent = useCallback(() => {
    dispatch({ type: 'set', patch: { consent: 'granted' } })
    stateRef.current = { ...stateRef.current, consent: 'granted' }
    setConsentOpen(false)
    void startListening()
  }, [startListening])

  const declineConsent = useCallback(() => {
    dispatch({ type: 'set', patch: { consent: 'declined', handsFree: false } })
    setConsentOpen(false)
    setTimeout(() => {
      const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('[data-composer]'))
      inputs.find((el) => el.offsetParent !== null)?.focus()
    }, 50)
  }, [])

  const setHandsFree = useCallback(
    (v: boolean) => {
      dispatch({ type: 'set', patch: { handsFree: v } })
      if (!v) voice.releaseMic()
      else if (stateRef.current.consent !== 'granted') setConsentOpen(true)
    },
    [voice],
  )

  const setLang = useCallback(
    (l: LangCode) => {
      dispatch({ type: 'set', patch: { lang: l } })
      const conv = convRef.current
      if (conv) {
        convRef.current = { ...conv, langMode: l, replyLang: l === 'auto' ? conv.replyLang : l }
        sync()
      }
    },
    [sync],
  )

  // ---------- evidence: documents are read by this server's reader (on-device OCR or a configured model); samples fall back to their labelled sample values ----------
  const runEvidence = useCallback((work: () => Promise<void>) => {
    let done = () => {}
    docReading.current = new Promise<void>((r) => (done = r))
    return work().finally(() => {
      docReading.current = null
      done()
    })
  }, [])

  const freshTurnState = () => {
    x.current.reader = null
    x.current.lensMem = null
    x.current.lockedOnce = false
  }

  const loadDocument = useCallback(
    (source: 'sample' | 'none' | { image: string }) => {
      const E = engineRef.current
      if (!E || !convRef.current) return
      voice.stopSpeaking()
      if (source === 'none') {
        dispatch({ type: 'doc', patch: { status: 'skipped', image: null, fields: null, note: null, error: null } })
        applyOut(E.conversation.startVoice(convRef.current))
        return
      }
      const image = source === 'sample' ? '/sample-screenshot.png' : source.image
      dispatch({ type: 'doc', patch: { status: 'loading', image, fields: null, note: null, error: null, returned: null } })
      dispatch({ type: 'set', patch: { orb: 'thinking' } })
      void runEvidence(async () => {
        let fields: Record<string, unknown> | null = null
        let note = ''
        if (true) {   // the server also knows the fictional sample files without a reader
          try {
            const doc = await api.readDocument(source === 'sample' ? await api.sampleToDataUrl(image) : await api.imageToDataUrl(image, 1600))
            fields = doc as unknown as Record<string, unknown>
            note = `Read by ${names.vision}${(doc as { model?: string }).model ? ` (${(doc as { model?: string }).model})` : ''} · confirm by voice`
          } catch {
            /* fall through */
          }
        }
        if (!fields && source === 'sample') {
          fields = { ...E.fixture.SAMPLE_READS.document }
          note = sampleNote()
        }
        if (!fields) {
          dispatch({
            type: 'doc',
            patch: {
              status: 'error',
              error: docsRef.current
                ? `The document reader could not read this screenshot. Try a clearer photo, or just talk.`
                : `This server has no document reader. Try the sample, or just talk.`,
            },
          })
          dispatch({ type: 'set', patch: { orb: 'idle' } })
          return
        }
        freshTurnState()
        dispatch({ type: 'doc', patch: { status: 'done', fields: fields as never, note, error: null } })
        applyOut(E.conversation.startDocument(convRef.current, fields))
      })
    },
    [applyOut, runEvidence, voice],
  )

  const loadPassbook = useCallback(
    (source: ImageSource | { sms: string }) => {
      const E = engineRef.current
      if (!E || !convRef.current) return
      voice.stopSpeaking()
      const finish = (txns: unknown[], bank: string | null, note: string | null) => {
        x.current.statement = txns
        x.current.bank = bank
        const out = E.conversation.addStatement(convRef.current, txns as never[])
        if (!out.effects.some((e) => e.type === 'passbook'))
          dispatch({
            type: 'passbook',
            patch: { status: 'error', error: 'First show the claim screenshot (step 01) or tell Shesh your claim, so it knows the amount and settlement date.' },
          })
        else dispatch({ type: 'passbook', patch: { note } })
        applyOut(out)
      }
      if (typeof source === 'object' && 'sms' in source) {
        const year = Number(String(convRef.current.session?.document?.settledDate || E.fixture.DEMO_DATE).slice(0, 4))
        const txns = E.reconcile.parseStatementText(source.sms, year)
        if (!txns.length) {
          dispatch({ type: 'passbook', patch: { status: 'error', error: 'No credit or debit found in that text. Paste the full bank SMS.' } })
          return
        }
        dispatch({ type: 'passbook', patch: { image: null } })
        finish(txns, null, 'Read from the SMS you pasted')
        return
      }
      const image = source === 'sample' ? '/sample-passbook.png' : source.image
      dispatch({ type: 'passbook', patch: { status: 'loading', image, error: null, result: null, note: null } })
      dispatch({ type: 'set', patch: { orb: 'thinking' } })
      void runEvidence(async () => {
        if (true) {   // the server also knows the fictional sample files without a reader
          try {
            const res = await api.readStatement(source === 'sample' ? await api.sampleToDataUrl(image) : await api.imageToDataUrl(image, 2000))
            finish(res.transactions || [], res.bank ?? null, `Read by ${names.vision}`)
            return
          } catch {
            /* fall through */
          }
        }
        if (source === 'sample') {
          const p = E.fixture.SAMPLE_READS.passbook1
          finish(p.transactions, p.bank, `Sample values (no document reader on this server)`)
          return
        }
        dispatch({ type: 'set', patch: { orb: 'idle' } })
        dispatch({
          type: 'passbook',
          patch: { status: 'error', error: `Reading a passbook photo needs a document reader, which this server does not have. Paste the bank SMS instead.` },
        })
      })
    },
    [applyOut, runEvidence, voice],
  )

  const loadLedger = useCallback(
    (source: ImageSource) => {
      const E = engineRef.current
      if (!E || !convRef.current) return
      voice.stopSpeaking()
      dispatch({ type: 'ledger', patch: { status: 'loading', error: null, result: null, note: null } })
      dispatch({ type: 'set', patch: { orb: 'thinking' } })
      void runEvidence(async () => {
        let payouts: unknown[] | null = null
        let txns: unknown[] | null = null
        let note = `Read by ${names.vision}`
        if (true) {   // the server also knows the fictional sample files without a reader
          try {
            if (source === 'sample') {
              const [e, b] = await Promise.all([
                api.readEpfo(await api.sampleToDataUrl('/sample-epfo.png')),
                api.readStatement(await api.sampleToDataUrl('/sample-passbook-2.png')),
              ])
              payouts = e.payouts
              txns = b.transactions
            } else {
              payouts = (await api.readEpfo(await api.imageToDataUrl(source.image, 2000))).payouts
              txns = x.current.statement
            }
          } catch {
            payouts = null
          }
        }
        if (!payouts && source === 'sample') {
          payouts = E.fixture.SAMPLE_READS.epfo.payouts
          txns = E.fixture.SAMPLE_READS.passbook2.transactions
          note = `Sample values (no document reader on this server)`
        }
        if (!payouts || !txns) {
          dispatch({ type: 'set', patch: { orb: 'idle' } })
          dispatch({
            type: 'ledger',
            patch: {
              status: 'error',
              error: !payouts
                ? `Reading the EPFO passbook needs a document reader, which this server does not have. Try the two-ledger sample.`
                : 'Show your bank passbook first (above), then the EPFO passbook.',
            },
          })
          return
        }
        dispatch({ type: 'ledger', patch: { note } })
        applyOut(E.conversation.addLedger(convRef.current, payouts as never[], txns as never[]))
      })
    },
    [applyOut, runEvidence, voice],
  )

  // ---------- diagnosis (typed form; the conversation asks the same questions by voice) ----------
  const diagnose = useCallback(
    (bank: string, bankName: string, epfoName: string) => {
      const E = engineRef.current
      const conv = convRef.current
      if (!E || !conv) return
      const merged = bank.trim() ? E.diagnose.detectMergedBank(bank) : null
      const m = bank.toUpperCase().match(/\b[A-Z]{4}0[A-Z0-9]{6}\b/)
      const ifsc = m ? E.diagnose.checkIfsc(m[0]) : bank.trim().length === 11 && /\d/.test(bank) ? E.diagnose.checkIfsc(bank) : null
      const nameR = bankName.trim() && epfoName.trim() ? E.diagnose.matchNames(bankName, epfoName) : null
      dispatch({
        type: 'set',
        patch: { diagnosis: { bank: bankView(bank, merged, ifsc), name: nameR ? nameView(bankName, epfoName, nameR) : null } },
      })
      const diag = { ...conv.diag, bank: merged ?? conv.diag.bank, bankText: bank || conv.diag.bankText, nameA: bankName || conv.diag.nameA, nameB: epfoName || conv.diag.nameB }
      let activeCase = conv.activeCase
      if (activeCase) {
        const d: Record<string, unknown> = {}
        if (merged) d.bankName = { into: merged.into, name: merged.names[0] }
        if (nameR) d.name = { verdict: nameR.verdict, score: nameR.score, a: bankName, b: epfoName }
        activeCase = E.casefile.withDiagnosis(activeCase, d)
        E.casefile.store.save(activeCase)
      }
      convRef.current = { ...conv, diag, activeCase }
      sync()
    },
    [sync],
  )

  // ---------- draft ----------
  const editDraft = useCallback(
    (text: string) => {
      const E = engineRef.current
      const conv = convRef.current
      if (!E || !conv || conv.session.phase !== 'review') return
      const r = E.meaninglock.finalizeEditedDraft(conv.session, text)
      convRef.current = { ...conv, session: r.state }
      sync()
      toast.success('Your edit is kept.')
    },
    [sync],
  )

  const speakText = useCallback(
    (text: string, lang: string) => {
      voice.stopSpeaking()
      const my = ++sayToken.current
      void play(text, lang, '', null, my)
    },
    [play, voice],
  )

  const explain = useCallback(
    async (hiText: string) => {
      const E = engineRef.current
      if (!E) return
      const target = convRef.current?.replyLang || 'hi-IN'
      const my = ++sayToken.current
      if (target === 'hi-IN' || !voiceRef.current) {
        void play(hiText, 'hi-IN', '', target === 'hi-IN' ? null : { tone: 'warn', text: `⚠ live translation is not available here, so this is spoken in Hindi` }, my)
        return
      }
      dispatch({ type: 'set', patch: { orb: 'thinking' } })
      const g = await E.speech.gateTranslate(hiText, target, (t, tg) => api.translate(t, tg, 'hi-IN').then((j) => j.text))
      void play(
        g.text,
        g.lang,
        '',
        g.fellBack ? { tone: 'warn', text: '⚠ translation changed a number, so this is spoken in Hindi' } : { tone: 'ok', text: '✓ numbers checked' },
        my,
      )
    },
    [play],
  )

  // ---------- case actions ----------
  const addDiary = useCallback(
    (who: string, what: string) => {
      const E = engineRef.current
      const conv = convRef.current
      if (!E || !conv?.activeCase) return
      const c = E.casefile.addDiary(conv.activeCase, { who, said: what, date: conv.today })
      E.casefile.store.save(c)
      convRef.current = { ...conv, activeCase: c }
      sync()
      toast.success('Saved with today’s date. It goes into the RTI and escalation.')
    },
    [sync],
  )

  const openArtifact = useCallback((kind: ArtifactKind, plan?: unknown) => {
    const E = engineRef.current
    const c = convRef.current?.activeCase
    if (!E) return
    const sheetNote = 'For the person helping to type it in. The worker sits beside them and says the OTP aloud only there. Shesh adds no UAN, Aadhaar, OTP or names; anything typed or dictated into the complaint is included as said.'
    if (kind === 'sheet-enomination' || kind === 'sheet-death' || kind === 'sheet-login') {
      const s = kind === 'sheet-death' ? E.helpsheet.deathClaimSheet() : kind === 'sheet-login' ? E.helpsheet.loginSheet(typeof plan === 'string' ? plan : 'otp') : E.helpsheet.enominationSheet(plan ?? convRef.current?.lastNomPlan ?? null)
      dispatch({ type: 'set', patch: { artifact: { kind, title: s.title, body: E.helpsheet.sheetText(s), filename: `shesh-${kind}.txt`, note: sheetNote } } })
      return
    }
    if (!c) return
    let a: TextArtifact
    if (kind === 'sheet') {
      const s = E.helpsheet.caseSheet(c)
      a = { title: s.title, body: E.helpsheet.sheetText(s), filename: `helper-sheet-${c.id}.txt`, note: sheetNote }
    } else if (kind === 'rti') a = { title: 'RTI request to EPFO', body: E.casefile.rtiDraft(c), filename: `rti-${c.id}.txt`, note: 'File it at rtionline.gov.in (₹10 fee). The officer must reply within 30 days.' }
    else if (kind === 'hr')
      a = {
        title: 'Message to HR',
        body: `${E.casefile.hrMessage(c, 'hi')}\n\n— — —\n\n${E.casefile.hrMessage(c, 'en')}`,
        filename: `hr-${c.id}.txt`,
        note: 'Your employer approves bank and name fixes. Send this on WhatsApp or email.',
      }
    else if (kind === 'sms') a = { title: 'For a basic phone (SMS)', body: E.casefile.smsSummary(c), filename: `sms-${c.id}.txt`, note: 'Short enough for one SMS.' }
    else {
      shareArmedAt.current = Date.now()
      a = {
        title: 'Share with a helper',
        body: E.casefile.shareLink(c, window.location.origin),
        filename: `shesh-${c.id}-link.txt`,
        note: `Anyone with this link can read: ${E.casefile.sharedFields(c).join(', ')}. No names, and only the last 4 digits of the UTR. The case is inside the link itself, not on our server.`,
      }
    }
    dispatch({ type: 'set', patch: { artifact: { ...a, kind } as TextArtifact } })
  }, [])
  const openArtifactRef = useRef(openArtifact)
  openArtifactRef.current = openArtifact

  const closeArtifact = useCallback(() => dispatch({ type: 'set', patch: { artifact: null } }), [])

  const shareNow = useCallback(async () => {
    const E = engineRef.current
    const c = convRef.current?.activeCase
    if (!E || !c) return
    const url = E.casefile.shareLink(c, window.location.origin)
    const text = `Shesh case ${c.id}: PF shows Settled but the money has not arrived. Next step: ${E.casefile.nextStep(c)?.title || 'done'}.`
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Shesh case', text, url })
        return
      }
    } catch {
      /* user cancelled, or not supported */
    }
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Helper link copied. Send it to someone you trust.')
    } catch {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, '_blank', 'noopener')
    }
  }, [])

  const downloadIcs = useCallback(() => {
    const E = engineRef.current
    const c = convRef.current?.activeCase
    if (!E || !c) return
    downloadText(`shesh-${c.id}.ics`, E.casefile.icsFor(c), 'text/calendar')
    toast('Reminders saved: open the file to add them to your calendar.')
  }, [])

  // The citizen chooses to send the case to the help desk: it arrives in the officer console as a guest ID, identity not verified.
  const sendToHelpDesk = useCallback(async () => {
    const E = engineRef.current
    const conv = convRef.current
    const c = conv?.activeCase
    const draft = conv?.session?.draft
    if (!E || !c || !draft) { toast('Finish the request message first.'); return null }
    try {
      const sheet = E.helpsheet.sheetText(E.helpsheet.caseSheet(c))
      const r = await fetch('/api/cases/from-web', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ consent: true, summary: c.summary || {}, lang: conv?.replyLang || 'hi-IN', draft, sheet }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Could not send')
      toast(`Sent to the help desk. Your help-desk number is ${j.caseId}. Show it at the help desk or EPFO office; they verify you and file with your own UAN and OTP.`, { duration: 15000 })
      return j.caseId as string
    } catch (e) { toast((e as Error).message); return null }
  }, [])

  const voiceNote = useCallback(async () => {
    const E = engineRef.current
    const c = convRef.current?.activeCase
    const n = c && E?.casefile.nextStep(c)
    if (!E || !c || !n) return
    if (!voiceRef.current) {
      toast(`Voice notes need the server voice, which is not available here. Send the SMS text instead.`)
      return
    }
    try {
      const lang = convRef.current.replyLang || 'hi-IN'
      let text = `शेष केस ${String(c.id).replaceAll('-', ' ')}। अगला कदम: ${n.hi}`
      if (lang !== 'hi-IN') text = (await E.speech.gateTranslate(text, lang, (t, tg) => api.translate(t, tg, 'hi-IN').then((j) => j.text))).text
      const j = await api.speak(lang === 'hi-IN' ? E.speech.toSpoken(text) : text, lang)
      const a = document.createElement('a')
      const codec = (j as { codec?: string }).codec || 'mpeg'
      a.href = `data:audio/${codec};base64,${j.audio}`
      a.download = `shesh-${c.id}-next-step.${codec === 'wav' ? 'wav' : 'mp3'}`
      a.click()
      toast.success('Voice note saved. Forward it on WhatsApp to someone without a smartphone.')
    } catch {
      toast.error('Could not make the voice note right now.')
    }
  }, [])

  const desk = useCallback(() => {
    const E = engineRef.current
    if (!E) return null
    const cases = E.casefile.store.all()
    return { summary: E.casefile.deskSummary(cases, convRef.current?.today || E.fixture.DEMO_DATE) as DeskSummary, csv: E.casefile.deskCsv(cases) }
  }, [])

  // ---------- start, reset, helper view ----------
  const newConv = useCallback((E: Engine) => {
    // This is a fictional demo: its samples are dated November 2026, so "kal" and the case dates use the same demo date.
    const lang = stateRef.current.lang
    return E.conversation.newConversation({ today: E.fixture.DEMO_DATE, lang })
  }, [])

  const reset = useCallback(() => {
    caseShownRef.current = false
    showPanel('p-doc')
    const E = engineRef.current
    if (!E) return
    voice.stopSpeaking()
    voice.stopListening()
    sayToken.current++
    convRef.current = newConv(E)
    x.current = { ...x.current, reader: null, lensMem: null, seen: new Map(), lockedOnce: false, statement: null, bank: null }
    const fresh = createInitialState()
    dispatch({
      type: 'reset',
      state: { ...fresh, ready: true, consent: stateRef.current.consent, lang: stateRef.current.lang, handsFree: stateRef.current.handsFree, speechDowngraded: stateRef.current.speechDowngraded },
    })
    if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search)
    sync()
  }, [newConv, sync, voice])

  useEffect(() => {
    let alive = true
    loadEngine()
      .then((E) => {
        if (!alive) return
        engineRef.current = E
        const shared = E.casefile.readShared(window.location.hash)
        if (shared) {
          // Helper view: read-only, rebuilt from the link alone.
          x.current.helper = shared
          const conv = newConv(E)
          conv.helper = true
          conv.activeCase = shared
          convRef.current = conv
          const n = E.casefile.nextStep(shared)
          const s = shared.summary || {}
          dispatch({
            type: 'set',
            patch: {
              ready: true,
              readOnly: true,
              helperShares: E.casefile.sharedFields(shared),
              reply: {
                sentences: [`आपके साथ एक केस साझा किया गया है। अगला कदम: ${n?.hi || 'सारे कदम पूरे'}`],
                active: -1,
                subtitle: n ? `Helper view of case ${shared.id}. Next step: ${n.title}. Where: ${n.where}.` : `Helper view of case ${shared.id}. All steps done.`,
                gate: null,
                lang: 'hi-IN',
              },
            },
          })
          if (s.claimAmount)
            dispatch({
              type: 'doc',
              patch: {
                status: 'done',
                note: 'Shared by the worker',
                fields: { amount: s.claimAmount, status: s.status ?? 'Settled', settledDate: s.settledDate ?? null, grievanceStatus: s.grievanceStatus ?? null, disposedDate: s.disposedDate ?? null, claimId: null },
              },
            })
          if (shared.passbook?.verdict)
            dispatch({
              type: 'passbook',
              patch: {
                status: 'done',
                result: passbookView({ ...shared.passbook, credits: [] }, [], null),
              },
            })
          dispatch({ type: 'set', patch: { caseFile: caseView(shared, E), chips: [] } })
          dispatch({
            type: 'set',
            patch: {
              draft: { text: shared.draft ?? null, lang: 'hi', short: false, reportedFull: false },
            },
          })
          return
        }
        convRef.current = newConv(E)
        const mine = E.casefile.store.all()[0]
        dispatch({ type: 'set', patch: { ready: true } })
        sync()
        if (mine) {
          // Welcome back: the saved case is active again, so "aage kya karun" and "file kar diya" work at once.
          convRef.current = { ...convRef.current, activeCase: mine }
          sync()
          const n = E.casefile.nextStep(mine)
          dispatch({
            type: 'set',
            patch: {
              reply: {
                sentences: [`वापसी पर स्वागत है। आपका केस ${mine.id}। अगला कदम: ${n?.hi || 'सारे कदम पूरे'}`],
                active: -1,
                subtitle: n ? `Welcome back. Case ${mine.id}. Next: ${n.title}.` : `Welcome back. Case ${mine.id}: all steps done.`,
                gate: null,
                lang: 'hi-IN',
              },
            },
          })
        }
      })
      .catch(() => alive && dispatch({ type: 'set', patch: { engineError: true } }))
    return () => {
      alive = false
    }
  }, [newConv, sync])

  // Demo-recording hooks, only with ?demo=1 (used by tools/record-demo.mjs). Nothing here runs for normal visitors.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('demo')) return
    ;(window as unknown as { __shesh: unknown }).__shesh = {
      interrupt: () => voice.stopSpeaking(),
      speaking: () => stateRef.current.orb === 'speaking',
      phase: () => convRef.current?.session?.phase,
      say: (t: string) => send(t),
      reset: () => reset(),
    }
  }, [reset, send, voice])

  const value = useMemo<SheshContextValue>(
    () => ({
      state,
      caps,
      serverVoice,
      levelRef: voice.levelRef,
      consentOpen,
      helpdeskOpen,
      setHelpdeskOpen,
      send: (t) => send(t),
      toggleMic,
      grantConsent,
      declineConsent,
      setLang,
      setHandsFree,
      loadDocument,
      loadPassbook,
      loadLedger,
      diagnose,
      speakText,
      explain: (t) => void explain(t),
      editDraft,
      addDiary,
      openArtifact,
      closeArtifact,
      shareNow: () => void shareNow(),
      downloadIcs,
      sendToHelpDesk,
      voiceNote,
      desk,
      reset,
    }),
    [
      state,
      caps,
      serverVoice,
      voice.levelRef,
      consentOpen,
      helpdeskOpen,
      send,
      toggleMic,
      grantConsent,
      declineConsent,
      setLang,
      setHandsFree,
      loadDocument,
      loadPassbook,
      loadLedger,
      diagnose,
      speakText,
      explain,
      editDraft,
      addDiary,
      openArtifact,
      closeArtifact,
      shareNow,
      downloadIcs,
      sendToHelpDesk,
      voiceNote,
      desk,
      reset,
    ],
  )

  return <SheshContext.Provider value={value}>{children}</SheshContext.Provider>
}

export { OPENING }
