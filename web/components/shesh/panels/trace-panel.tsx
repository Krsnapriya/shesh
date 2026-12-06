'use client'

import { ChevronDown } from 'lucide-react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { PanelShell } from '../panel-shell'
import { useShesh } from '../shesh-provider'
import { EmptyNote } from '../ui-bits'

export function TracePanel() {
  const { state } = useShesh()
  return (
    <PanelShell id="p-trace" number="08" title="Decision trace" hint="Every step Shesh took, and why.">
      {state.trace.length === 0 ? (
        <EmptyNote>No decisions yet.</EmptyNote>
      ) : (
        <Collapsible>
          <CollapsibleTrigger className="group flex min-h-12 w-full items-center justify-between rounded-md border border-border px-4 text-sm text-foreground hover:bg-secondary">
            <span>
              Show trace <span className="font-mono text-muted-foreground">({state.trace.length})</span>
            </span>
            <ChevronDown className="size-4 transition-transform group-data-[panel-open]:rotate-180" aria-hidden="true" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ol className="flex flex-col gap-1.5 pt-3 font-mono text-xs leading-relaxed">
              {state.trace.map((t) => (
                <li key={t.id} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 border-b border-border/50 pb-1.5">
                  <span className="break-words text-ink">{t.action}</span>
                  <span className="break-words text-muted-foreground">{t.reason}</span>
                </li>
              ))}
            </ol>
          </CollapsibleContent>
        </Collapsible>
      )}
    </PanelShell>
  )
}
