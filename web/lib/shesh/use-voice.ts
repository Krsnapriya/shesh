'use client'

import { useCallback, useEffect, useRef } from 'react'
import * as api from './api'
import { speechLangFor } from './speech-text'

export type VoiceError = 'server' | 'mic-denied' | 'unsupported' | 'empty'

interface Handlers {
  onFinal: (text: string, detectedLang?: string, probability?: number) => void
  onLive: (text: string) => void
  onError: (kind: VoiceError) => void
  onBargeIn: () => void
  onListenEnd: () => void
}

interface ListenOptions {
  lang: string
  useServer: boolean
  autoStop: boolean
}

interface SpeakOptions {
  lang: string
  useServer: boolean
  /** What the worker sees, one entry per sentence. */
  sentences: string[]
  /** What is sent to the voice: same sentences, numbers and dates written out (toSpoken). */
  spoken: string[]
  onSentence: (index: number) => void
  bargeIn: boolean
}

type SpeakOutcome = 'done' | 'interrupted' | 'server-failed'

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
  onspeechstart: (() => void) | null
}

function rms(analyser: AnalyserNode, buf: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buf)
  let sum = 0
  for (let i = 0; i < buf.length; i++) {
    const v = (buf[i] - 128) / 128
    sum += v * v
  }
  return Math.min(1, Math.sqrt(sum / buf.length) * 4)
}

export function useVoice(handlers: Handlers) {
  const h = useRef(handlers)
  h.current = handlers

  const levelRef = useRef(0)
  const ctxRef = useRef<AudioContext | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const micAnalyser = useRef<AnalyserNode | null>(null)
  const outAnalyser = useRef<AnalyserNode | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const modeRef = useRef<'idle' | 'listening' | 'speaking'>('idle')
  const simulated = useRef(false)
  const speakToken = useRef(0)
  const interruptRef = useRef<(() => void) | null>(null)
  const vad = useRef({ autoStop: false, heard: false, silenceAt: 0, startedAt: 0, loudAt: 0, bargeIn: false })

  const ensureCtx = useCallback(() => {
    if (typeof window === 'undefined') return null
    if (!ctxRef.current) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      ctxRef.current = new Ctor()
    }
    if (ctxRef.current.state === 'suspended') void ctxRef.current.resume()
    return ctxRef.current
  }, [])

  const releaseMic = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    micAnalyser.current = null
  }, [])

  const stopListening = useCallback(() => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
    recognitionRef.current?.stop()
  }, [])

  useEffect(() => {
    let raf = 0
    const buf = new Uint8Array(new ArrayBuffer(1024))
    const tick = () => {
      const now = performance.now()
      const mic = micAnalyser.current ? rms(micAnalyser.current, buf) : 0
      let out = 0
      if (modeRef.current === 'speaking') {
        out = outAnalyser.current && !simulated.current
          ? rms(outAnalyser.current, buf)
          : 0.25 + 0.25 * Math.abs(Math.sin(now / 140) * Math.sin(now / 310))
      }
      const target = modeRef.current === 'listening' ? (micAnalyser.current ? mic : 0.2 + 0.15 * Math.sin(now / 220)) : out
      levelRef.current += (target - levelRef.current) * 0.3

      const v = vad.current
      if (modeRef.current === 'listening' && v.autoStop && micAnalyser.current) {
        if (mic > 0.08) {
          v.heard = true
          v.silenceAt = 0
        } else if (v.heard) {
          if (!v.silenceAt) v.silenceAt = now
          else if (now - v.silenceAt > 1300) stopListening()
        }
        if (now - v.startedAt > 15_000) stopListening()
      }
      if (modeRef.current === 'speaking' && v.bargeIn && micAnalyser.current) {
        if (mic > 0.22) {
          if (!v.loudAt) v.loudAt = now
          else if (now - v.loudAt > 300) {
            v.loudAt = 0
            h.current.onBargeIn()
          }
        } else v.loudAt = 0
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [stopListening])

  const ensureStream = useCallback(async () => {
    if (streamRef.current) return streamRef.current
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    streamRef.current = stream
    const ctx = ensureCtx()
    if (ctx) {
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 1024
      ctx.createMediaStreamSource(stream).connect(analyser)
      micAnalyser.current = analyser
    }
    return stream
  }, [ensureCtx])

  const startListening = useCallback(
    async ({ lang, useServer, autoStop }: ListenOptions) => {
      ensureCtx()
      vad.current = { ...vad.current, autoStop, heard: false, silenceAt: 0, startedAt: performance.now() }

      if (useServer) {
        let stream: MediaStream
        try {
          stream = await ensureStream()
        } catch {
          h.current.onError('mic-denied')
          return false
        }
        const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/mpeg'].find(
          (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m),
        )
        if (!mime) {
          h.current.onError('unsupported')
          return false
        }
        const recorder = new MediaRecorder(stream, { mimeType: mime })
        const chunks: Blob[] = []
        recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
        recorder.onstop = async () => {
          modeRef.current = 'idle'
          h.current.onListenEnd()
          const blob = new Blob(chunks, { type: mime.split(';')[0] })
          if (blob.size < 1500) {
            h.current.onError('empty')
            return
          }
          try {
            const res = await api.transcribe(blob, lang)
            if (res.transcript?.trim()) h.current.onFinal(res.transcript, res.language_code, res.language_probability)
            else h.current.onError('empty')
          } catch {
            h.current.onError('server')
          }
        }
        recorderRef.current = recorder
        recorder.start()
        modeRef.current = 'listening'
        return true
      }

      const w = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike
        webkitSpeechRecognition?: new () => SpeechRecognitionLike
      }
      const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition
      if (!SR) {
        h.current.onError('unsupported')
        return false
      }
      const rec = new SR()
      rec.lang = speechLangFor(lang)
      rec.interimResults = true
      rec.continuous = false
      let finalText = ''
      rec.onresult = (e) => {
        let interim = ''
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i]
          if (r.isFinal) finalText = r[0].transcript
          else interim += r[0].transcript
        }
        h.current.onLive(finalText || interim)
      }
      rec.onerror = (e) => {
        if (e.error === 'not-allowed') h.current.onError('mic-denied')
      }
      rec.onend = () => {
        modeRef.current = 'idle'
        recognitionRef.current = null
        h.current.onListenEnd()
        if (finalText.trim()) h.current.onFinal(finalText)
        else h.current.onError('empty')
      }
      recognitionRef.current = rec
      try {
        rec.start()
      } catch {
        h.current.onError('unsupported')
        return false
      }
      modeRef.current = 'listening'
      return true
    },
    [ensureCtx, ensureStream],
  )

  const stopSpeaking = useCallback(() => {
    speakToken.current++
    audioRef.current?.pause()
    audioRef.current = null
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
    interruptRef.current?.()
    interruptRef.current = null
    if (modeRef.current === 'speaking') modeRef.current = 'idle'
  }, [])

  const speakBrowser = useCallback(async (token: number, { lang, spoken, onSentence }: SpeakOptions) => {
    simulated.current = true
    const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null
    const voices = synth?.getVoices() ?? []
    const prefix = speechLangFor(lang).slice(0, 2)
    const natural = /natural|google|online/i
    const voice = voices
      .filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith(prefix))
      .sort((a, b) => (natural.test(b.name) ? 1 : 0) - (natural.test(a.name) ? 1 : 0))[0]
    for (let i = 0; i < spoken.length; i++) {
      if (token !== speakToken.current) return 'interrupted' as const
      onSentence(i)
      const s = spoken[i]
      await new Promise<void>((resolve) => {
        const fallback = setTimeout(resolve, Math.max(1800, s.length * 75))
        const done = () => {
          clearTimeout(fallback)
          resolve()
        }
        interruptRef.current = done
        if (synth && voice) {
          const u = new SpeechSynthesisUtterance(s)
          u.voice = voice
          u.lang = voice.lang
          u.rate = 0.95
          u.onend = done
          u.onerror = done
          synth.speak(u)
        }
      })
    }
    return token === speakToken.current ? ('done' as const) : ('interrupted' as const)
  }, [])

  const speak = useCallback(
    async (text: string, opts: SpeakOptions): Promise<SpeakOutcome> => {
      stopSpeaking()
      const token = ++speakToken.current
      modeRef.current = 'speaking'
      vad.current.bargeIn = opts.bargeIn
      simulated.current = false
      const finish = (o: SpeakOutcome) => {
        if (token === speakToken.current) modeRef.current = 'idle'
        return o
      }

      if (opts.useServer) {
        const jobs = opts.spoken.map((t) => api.speak(t, speechLangFor(opts.lang)).catch(() => null))
        let played = 0
        for (let i = 0; i < jobs.length; i++) {
          // A sentence the server cannot voice in time (busy, or not cached yet) is said by the browser's voice, so no
          // sentence is skipped in silence. The first one waits longest; later ones were rendering meanwhile.
          const wait = i === 0 ? 9000 : 6000
          const res = await Promise.race([jobs[i], new Promise<null>((r) => setTimeout(() => r(null), wait))])
          if (token !== speakToken.current) return 'interrupted'
          if (!res) {
            const one = await speakBrowser(token, { ...opts, spoken: [opts.spoken[i]], onSentence: () => opts.onSentence(i) })
            if (one === 'interrupted' || token !== speakToken.current) return 'interrupted'
            played++
            continue
          }
          opts.onSentence(i)
          played++
          const audio = new Audio(`data:audio/${res.codec || 'mpeg'};base64,${res.audio}`)
          audioRef.current = audio
          const ctx = ensureCtx()
          if (ctx) {
            try {
              const analyser = ctx.createAnalyser()
              analyser.fftSize = 1024
              const src = ctx.createMediaElementSource(audio)
              src.connect(analyser)
              analyser.connect(ctx.destination)
              outAnalyser.current = analyser
            } catch {
              /* level meter only */
            }
          }
          const outcome = await new Promise<SpeakOutcome>((resolve) => {
            interruptRef.current = () => resolve('interrupted')
            audio.onended = () => resolve('done')
            audio.onerror = () => resolve('done')
            audio.play().catch(() => resolve('done'))
          })
          if (outcome === 'interrupted' || token !== speakToken.current) return 'interrupted'
        }
        if (played) return finish('done')
        // The speech provider refused (quota, limit, outage): never go silent, use the browser's voice.
        const fallback = await speakBrowser(token, opts)
        finish(fallback)
        return fallback === 'done' ? 'server-failed' : fallback
      }

      return finish(await speakBrowser(token, opts))
    },
    [ensureCtx, speakBrowser, stopSpeaking],
  )

  useEffect(() => () => {
    stopSpeaking()
    releaseMic()
  }, [releaseMic, stopSpeaking])

  return { levelRef, startListening, stopListening, speak, stopSpeaking, releaseMic, ensureStream }
}
