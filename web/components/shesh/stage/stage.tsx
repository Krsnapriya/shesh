'use client'

import { ChevronDown } from 'lucide-react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useShesh } from '../shesh-provider'
import { Captions } from './captions'
import { Composer } from './composer'
import { VoiceOrb } from './voice-orb'

export function Stage() {
  const { state, send } = useShesh()
  const chips = state.chips

  return (
    <section
      aria-label="Talk to Shesh"
      className="glass relative flex flex-col gap-6 p-5 sm:p-7 lg:sticky lg:top-[calc(var(--header-h,8rem)+1.25rem)] lg:max-h-[calc(100dvh-var(--header-h,8rem)-2.5rem)] lg:overflow-y-auto"
    >
      <div className="flex items-center justify-between border-b-[1.5px] border-ink pb-3">
        <p className="font-mono text-[11px] font-semibold tracking-[0.2em] uppercase">Case desk · talk</p>
        <span className={state.orb === 'idle' ? 'stamp text-muted-foreground' : 'stamp text-warn'}>
          {state.orb === 'idle' ? 'standby' : state.orb === 'listening' ? '● on air' : state.orb}
        </span>
      </div>
      <VoiceOrb />
      <Captions />

      {state.orb === 'listening' && (
        <p className="self-start rounded-sm border-[1.5px] border-ink bg-marigold px-3 py-1.5 font-mono text-sm text-ink" aria-live="polite">
          {state.live || 'listening… speak in any language'}
        </p>
      )}

      {!state.readOnly && chips.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="font-mono text-[11px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">Shortcuts · same as saying it</p>
          <div className="flex flex-wrap gap-2">
            {chips.map(([label, value]) => (
              <button
                key={label}
                type="button"
                title="Typed shortcut, same as saying it"
                onClick={() => send(value)}
                className="min-h-12 rounded-md border-[1.5px] border-ink bg-card px-3.5 py-2 text-left text-sm leading-snug text-foreground shadow-[2px_2px_0_var(--paper)] hover:bg-marigold active:translate-y-px active:shadow-none"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      <Composer id="shesh-composer-desktop" className="hidden lg:flex" />

      {state.log.length > 0 && (
        <Collapsible>
          <CollapsibleTrigger className="group flex min-h-12 w-full items-center justify-between rounded-md border-[1.5px] border-ink px-4 text-sm font-semibold text-foreground hover:bg-secondary">
            <span>
              Conversation <span className="font-mono text-muted-foreground">({state.log.length})</span>
            </span>
            <ChevronDown className="size-4 transition-transform group-data-[panel-open]:rotate-180" aria-hidden="true" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ol className="flex flex-col gap-2 pt-3">
              {state.log.map((l) => (
                <li key={l.id} className={l.role === 'worker' ? 'flex flex-col items-end gap-1' : 'flex flex-col items-start gap-1'}>
                  <p
                    className={
                      l.role === 'worker'
                        ? 'max-w-[85%] rounded-lg rounded-br-md bg-ink px-3.5 py-2 text-sm leading-relaxed text-background'
                        : 'max-w-[85%] rounded-lg rounded-bl-md border-[1.5px] border-ink bg-card px-3.5 py-2 text-sm leading-relaxed text-foreground'
                    }
                  >
                    <span className="sr-only">{l.role === 'worker' ? 'You: ' : 'Shesh: '}</span>
                    {l.text}
                  </p>
                  {l.gloss && <p className="max-w-[85%] font-mono text-xs text-muted-foreground">meaning: {l.gloss}</p>}
                </li>
              ))}
            </ol>
          </CollapsibleContent>
        </Collapsible>
      )}
    </section>
  )
}
