'use client'

import type { FactSource } from '@/lib/shesh/types'
import { cn } from '@/lib/utils'
import { PanelShell } from '../panel-shell'
import { useShesh } from '../shesh-provider'
import { EmptyNote, TagPill, type Tone } from '../ui-bits'

const SOURCE: Record<FactSource, { tag: string; tone: Tone; rule: string; order: number }> = {
  document: { tag: 'Document says', tone: 'ink', rule: 'border-l-ink', order: 0 },
  worker: { tag: 'You said', tone: 'marigold', rule: 'border-l-marigold', order: 1 },
  unknown: { tag: 'Not known yet', tone: 'warn', rule: 'border-l-warn', order: 2 },
}

export function FactsPanel() {
  const { state } = useShesh()
  const facts = [...state.facts].sort((a, b) => SOURCE[a.source].order - SOURCE[b.source].order)
  const now = Date.now()

  return (
    <PanelShell id="p-facts" number="04" title="Facts, not assumptions" hint="Every claim Shesh makes points to one of these.">
      {facts.length === 0 ? (
        <EmptyNote>Nothing known yet. Facts appear as you show documents or talk.</EmptyNote>
      ) : (
        <ul className="flex flex-col gap-2">
          {facts.map((f) => {
            const s = SOURCE[f.source]
            return (
              <li
                key={f.id}
                className={cn(
                  'flex flex-wrap items-center justify-between gap-2 rounded-r-lg border-l-2 bg-secondary/40 py-2 pr-2 pl-3',
                  s.rule,
                  now - f.addedAt < 1600 && 'fact-flash',
                )}
              >
                <span className="min-w-0 flex-1 text-sm leading-relaxed text-foreground">{f.text}</span>
                <TagPill tone={s.tone}>{s.tag}</TagPill>
              </li>
            )
          })}
        </ul>
      )}
    </PanelShell>
  )
}
