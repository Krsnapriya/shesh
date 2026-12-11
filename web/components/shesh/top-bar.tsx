'use client'

import { names } from '@/lib/shesh/provider-names'
import { LifeBuoy, RotateCcw, Users } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Switch } from '@/components/ui/switch'
import type { LangCode } from '@/lib/shesh/types'
import { cn } from '@/lib/utils'
import { useShesh } from './shesh-provider'

const LANGS: { value: LangCode; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'hi-IN', label: 'हिंदी' },
  { value: 'te-IN', label: 'తెలుగు' },
  { value: 'ta-IN', label: 'தமிழ்' },
  { value: 'bn-IN', label: 'বাংলা' },
  { value: 'mr-IN', label: 'मराठी' },
  { value: 'kn-IN', label: 'ಕನ್ನಡ' },
  { value: 'gu-IN', label: 'ગુજરાતી' },
  { value: 'ml-IN', label: 'മലയാളം' },
  { value: 'pa-IN', label: 'ਪੰਜਾਬੀ' },
  { value: 'od-IN', label: 'ଓଡ଼ିଆ' },
  { value: 'en-IN', label: 'English' },
]

// One menu on every page (the static pages carry the same links in public/paper.css's .site-nav).
const PAGES = [
  { id: 'desk', href: '/', label: 'Case desk' },
  { id: 'call', href: '/call.html', label: 'Phone call' },
  { id: 'officer', href: '/authority.html', label: 'Officer console' },
  { id: 'breaker', href: '/breaker.html', label: 'Try to break it' },
  { id: 'classic', href: '/classic.html', label: 'Classic' },
]
export function SiteNav({ current }: { current: string }) {
  return (
    <nav aria-label="Shesh pages" className="border-t-[1.5px] border-ink/15">
      <ul className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-3 sm:px-5">
        {PAGES.map((p) => (
          <li key={p.id} className="shrink-0">
            <a
              href={p.href}
              aria-current={p.id === current ? 'page' : undefined}
              className={cn(
                'inline-block border-b-[3px] px-2.5 py-2 font-mono text-[11px] font-semibold tracking-[0.12em] whitespace-nowrap uppercase',
                p.id === current ? 'border-marigold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {p.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export function TopBar() {
  const { state, caps, sarvamLive, setLang, setHandsFree, setHelpdeskOpen, reset } = useShesh()
  const loading = caps === undefined
  const headerRef = useRef<HTMLElement | null>(null)
  // The header's height (it wraps on small screens) as --header-h, so the sticky section tabs sit right under it.
  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const set = () => document.documentElement.style.setProperty('--header-h', `${el.getBoundingClientRect().height}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <header ref={headerRef} className="sticky top-0 z-40 border-b-[1.5px] border-ink bg-background/92 backdrop-blur-md">
      <div className="overflow-hidden bg-ink py-1.5 font-mono text-[11px] font-semibold tracking-[0.18em] text-background uppercase" role="note">
        <span className="sr-only">Fictional demo · Not an official government app</span>
        <div className="ticker" aria-hidden="true">
          {Array.from({ length: 2 }).map((_, k) => (
            <span key={k} className="flex shrink-0">
              {Array.from({ length: 6 }).map((_, i) => (
                <span key={i} className="flex items-center gap-4 pr-4">
                  Fictional demo <span className="text-marigold">■</span> Not an official government app <span className="text-marigold">■</span> Settled ≠ received
                  <span className="text-marigold">■</span>
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 sm:px-5">
        <div className="mr-auto flex items-center gap-3">
          <span className="font-display text-3xl leading-none font-black tracking-tight text-foreground sm:text-4xl">
            shesh<span className="text-marigold">.</span>
          </span>
          <span className="hidden flex-col border-l-[1.5px] border-ink pl-3 leading-tight sm:flex">
            <span className="font-display text-sm italic">शेष — what remains</span>
            <span className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">the missing-PF desk</span>
          </span>
        </div>

        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-sm border-[1.5px] px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wide uppercase',
            loading && 'border-ink/30 text-muted-foreground',
            !loading && sarvamLive && 'border-sage text-sage',
            !loading && !sarvamLive && 'border-warn text-warn',
          )}
          role="status"
        >
          <span
            className={cn('size-2 rounded-full', loading ? 'bg-muted-foreground' : sarvamLive ? 'pulse-dot bg-sage' : 'bg-warn')}
            aria-hidden="true"
          />
          {loading ? 'checking…' : sarvamLive ? `${names.provider} live` : state.speechDowngraded ? 'Browser speech' : `${names.provider} key not set`}
        </span>

        <button
          type="button"
          onClick={reset}
          className="inline-flex size-11 items-center justify-center rounded-md border-[1.5px] border-ink bg-card text-foreground hover:bg-secondary"
          aria-label="Start a new case"
          title="Start a new case"
        >
          <RotateCcw className="size-5" aria-hidden="true" />
        </button>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <label className="sr-only" htmlFor="lang-select">
            Language
          </label>
          <select
            id="lang-select"
            value={state.lang}
            onChange={(e) => setLang(e.target.value as LangCode)}
            className="h-11 min-w-0 flex-1 rounded-md border-[1.5px] border-ink bg-card px-3 text-sm font-semibold text-foreground sm:flex-none"
          >
            {LANGS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>

          <label className="flex h-11 cursor-pointer items-center gap-2 rounded-md border-[1.5px] border-ink bg-card px-3 text-sm font-semibold text-foreground">
            <Switch checked={state.handsFree} onCheckedChange={(v) => setHandsFree(Boolean(v))} aria-label="Hands-free mode" />
            <span>Hands-free</span>
          </label>

          <button
            type="button"
            onClick={() => setHelpdeskOpen(true)}
            className="inline-flex h-11 items-center gap-2 rounded-md border-[1.5px] border-ink bg-ink px-3 text-sm font-semibold text-background hover:bg-ink/85"
          >
            <LifeBuoy className="size-4 text-marigold" aria-hidden="true" />
            <span>Help desk</span>
          </button>
        </div>
      </div>
      <SiteNav current="desk" />
    </header>
  )
}

export function HelperBanner() {
  const { state } = useShesh()
  if (!state.readOnly) return null
  return (
    <div
      className="mx-auto mt-3 flex w-[calc(100%-1.5rem)] max-w-7xl items-center gap-3 rounded-md border-[1.5px] border-ink bg-marigold px-4 py-3 font-semibold shadow-[4px_4px_0_var(--paper)] text-sm text-foreground sm:w-[calc(100%-2.5rem)]"
      role="note"
    >
      <Users className="size-5 shrink-0" aria-hidden="true" />
      <span>
        Helper view · case <span className="font-mono">{state.caseFile?.caseId}</span> shared with you
      </span>
    </div>
  )
}
