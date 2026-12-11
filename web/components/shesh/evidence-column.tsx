'use client'

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { SHOW_PANEL_EVENT } from '@/lib/shesh/show-panel'
import { DocumentPanel } from './panels/document-panel'
import { FactsPanel } from './panels/facts-panel'
import { FollowupPanel } from './panels/followup-panel'
import { LadderPanel } from './panels/ladder-panel'
import { MeaningLensPanel } from './panels/meaning-lens-panel'
import { PassbookPanel } from './panels/passbook-panel'
import { StuckPanel } from './panels/stuck-panel'
import { TracePanel } from './panels/trace-panel'

// The eight panels as five tabs, so the desk reads like an app, not one long page. Every panel stays mounted (its
// state and ids survive); a tab whose content changes while hidden gets a dot until it is opened.
const TABS = [
  { id: 'doc', label: 'Document', nums: '01–02', panels: ['p-doc', 'p-lens'] },
  { id: 'money', label: 'Money trail', nums: '03–04', panels: ['p-passbook', 'p-facts'] },
  { id: 'stuck', label: 'Why stuck', nums: '06', panels: ['p-stuck'] },
  { id: 'next', label: 'Complaint', nums: '05 · 07', panels: ['p-followup', 'p-ladder'] },
  { id: 'trace', label: 'Trace', nums: '08', panels: ['p-trace'] },
] as const
type TabId = (typeof TABS)[number]['id']
const tabOf = (panelId: string): TabId | undefined => TABS.find((t) => (t.panels as readonly string[]).includes(panelId))?.id


export function EvidenceColumn() {
  const [active, setActive] = useState<TabId>('doc')
  const [fresh, setFresh] = useState<Set<TabId>>(new Set())
  const activeRef = useRef(active)
  activeRef.current = active
  const panesRef = useRef<Record<string, HTMLDivElement | null>>({})

  useEffect(() => {
    const onShow = (e: Event) => {
      const id = String((e as CustomEvent).detail || '')
      const tab = tabOf(id)
      if (!tab) return
      setActive(tab)
      setFresh((f) => { const n = new Set(f); n.delete(tab); return n })
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
    window.addEventListener(SHOW_PANEL_EVENT, onShow)
    // A dot on a hidden tab whose content changed (a document read, a draft written, a case opened).
    const observers = TABS.map((t) => {
      const el = panesRef.current[t.id]
      if (!el) return null
      const o = new MutationObserver(() => {
        if (activeRef.current !== t.id) setFresh((f) => (f.has(t.id) ? f : new Set(f).add(t.id)))
      })
      o.observe(el, { childList: true, subtree: true, characterData: true })
      return o
    })
    return () => { window.removeEventListener(SHOW_PANEL_EVENT, onShow); observers.forEach((o) => o?.disconnect()) }
  }, [])

  const open = (id: TabId) => {
    setActive(id)
    setFresh((f) => { const n = new Set(f); n.delete(id); return n })
  }
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const next = TABS[(i + d + TABS.length) % TABS.length]
    open(next.id)
    document.getElementById(`tab-${next.id}`)?.focus()
  }

  return (
    <div className="flex min-w-0 flex-col gap-4" aria-label="Evidence">
      <div
        role="tablist"
        aria-label="Case sections"
        className="sticky top-[var(--header-h,7rem)] z-30 -mx-1 flex gap-1.5 overflow-x-auto bg-background/95 px-1 py-2 backdrop-blur-md"
      >
        {TABS.map((t, i) => {
          const on = t.id === active
          return (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`pane-${t.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => open(t.id)}
              onKeyDown={(e) => onKey(e, i)}
              className={cn(
                'relative inline-flex shrink-0 items-baseline gap-2 rounded-md border-[1.5px] border-ink px-3 py-2 text-sm font-semibold whitespace-nowrap transition-transform',
                on ? 'bg-marigold text-ink shadow-[3px_3px_0_var(--paper)]' : 'bg-card text-foreground hover:-translate-y-px hover:bg-secondary',
              )}
            >
              <span className="font-mono text-[10px] tracking-wider text-ink/70">{t.nums}</span>
              {t.label}
              {fresh.has(t.id) && !on && (
                <span className="absolute -top-1 -right-1 size-2.5 rounded-full border-[1.5px] border-ink bg-marigold" aria-label="updated" />
              )}
            </button>
          )
        })}
      </div>
      {TABS.map((t) => (
        <div
          key={t.id}
          id={`pane-${t.id}`}
          role="tabpanel"
          aria-labelledby={`tab-${t.id}`}
          hidden={t.id !== active}
          ref={(el) => { panesRef.current[t.id] = el }}
          className="flex min-w-0 flex-col gap-5"
        >
          {t.id === 'doc' && (<><DocumentPanel /><MeaningLensPanel /></>)}
          {t.id === 'money' && (<><PassbookPanel /><FactsPanel /></>)}
          {t.id === 'stuck' && <StuckPanel />}
          {t.id === 'next' && (<><FollowupPanel /><LadderPanel /></>)}
          {t.id === 'trace' && <TracePanel />}
        </div>
      ))}
    </div>
  )
}
