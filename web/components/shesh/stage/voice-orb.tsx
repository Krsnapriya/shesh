'use client'

import { Mic, Square } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { useShesh } from '../shesh-provider'

const CAPTION = {
  idle: 'tap to talk',
  listening: 'listening…',
  thinking: 'understanding…',
  speaking: 'speaking · talk to interrupt',
} as const


const SPIN: Record<string, number> = { idle: 0.06, listening: 0.12, thinking: 0.9, speaking: 0.22 }

export function VoiceOrb() {
  const { state, levelRef, toggleMic } = useShesh()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const orbRef = useRef(state.orb)
  const flashRef = useRef(state.flash)
  orbRef.current = state.orb
  flashRef.current = state.flash

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const css = getComputedStyle(document.documentElement)
    const read = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback
    const color = {
      marigold: read('--marigold', '#ff5a1f'),
      paper: read('--paper', '#17140f'),
      sage: read('--sage', '#0a7a4a'),
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let raf = 0
    let size = 0
    let angle = 0
    let last = performance.now()
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      size = rect.width
      canvas.width = rect.width * dpr
      canvas.height = rect.height * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const draw = (now: number) => {
      const still = reduced.matches
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const t = still ? 0 : now / 1000
      const orb = orbRef.current
      const level = still ? 0 : levelRef.current
      const flashing = flashRef.current > 0 && Date.now() - flashRef.current < 900
      if (!still) angle += dt * (SPIN[orb] ?? 0.06)

      ctx.clearRect(0, 0, size, size)
      const c = size / 2
      const inner = size * 0.3
      const maxLen = size * 0.17
      const N = 96

      // Outer printed ring + index marks, like a meter dial
      ctx.strokeStyle = color.paper
      ctx.globalAlpha = 1
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(c, c, size * 0.485, 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 0.25
      ctx.setLineDash([1, 6])
      ctx.beginPath()
      ctx.arc(c, c, size * 0.255, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])

      ctx.lineCap = 'butt'
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 - Math.PI / 2
        let len: number
        let hot = false
        if (orb === 'thinking') {
          const head = (angle * 1.4) % (Math.PI * 2)
          let d = (a + Math.PI / 2 - head) % (Math.PI * 2)
          if (d < 0) d += Math.PI * 2
          const tail = Math.max(0, 1 - d / 2.2)
          len = maxLen * (0.18 + 0.82 * tail)
          hot = tail > 0.05
        } else if (orb === 'idle') {
          const breath = still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.3 + i * 0.26)
          len = maxLen * (i % 8 === 0 ? 0.42 : 0.16 + 0.1 * breath)
          hot = i % 8 === 0
        } else {
          const wob = 0.5 + 0.5 * Math.sin(a * 5 + t * 6) * Math.cos(a * 3 - t * 4.2)
          len = maxLen * (0.14 + Math.min(1, level * 1.6 + 0.08) * wob)
          hot = orb === 'speaking'
        }
        const x1 = c + inner * Math.cos(a)
        const y1 = c + inner * Math.sin(a)
        const x2 = c + (inner + len) * Math.cos(a)
        const y2 = c + (inner + len) * Math.sin(a)
        ctx.strokeStyle = flashing ? color.sage : hot ? color.marigold : color.paper
        ctx.globalAlpha = hot || orb === 'listening' || flashing ? 1 : 0.55
        ctx.lineWidth = i % 8 === 0 ? 3 : 2
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [levelRef])

  const listening = state.orb === 'listening'
  const label = state.readOnly
    ? 'Voice is off in helper view'
    : listening
      ? 'Stop listening'
      : state.orb === 'speaking'
        ? 'Interrupt and talk'
        : 'Tap to talk'

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative aspect-square w-64 sm:w-72">
        <canvas ref={canvasRef} className="absolute inset-0 size-full" aria-hidden="true" />
        <button
          type="button"
          onClick={toggleMic}
          disabled={state.readOnly}
          aria-label={label}
          aria-pressed={listening}
          className={cn(
            'absolute top-1/2 left-1/2 flex size-28 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-ink transition-[background-color,transform,box-shadow] duration-200 active:scale-95 disabled:opacity-40',
            listening
              ? 'bg-marigold text-ink shadow-[0_0_0_6px_var(--background),0_0_0_8px_var(--marigold)]'
              : 'bg-ink text-background shadow-[4px_4px_0_var(--marigold)]',
          )}
        >
          {listening ? <Square className="size-8" aria-hidden="true" /> : <Mic className="size-9" aria-hidden="true" />}
        </button>
      </div>
      <p
        className={cn(
          'font-mono text-xs font-semibold tracking-[0.22em] uppercase',
          state.orb === 'listening' && 'text-foreground',
          state.orb === 'thinking' && 'text-warn',
          state.orb === 'speaking' && 'text-warn',
          state.orb === 'idle' && 'text-muted-foreground',
        )}
      >
        {state.readOnly ? 'read-only helper view' : CAPTION[state.orb]}
      </p>
    </div>
  )
}
