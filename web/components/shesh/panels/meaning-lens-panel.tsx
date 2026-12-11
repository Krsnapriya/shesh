'use client'

import { names } from '@/lib/shesh/provider-names'
import { cn } from '@/lib/utils'
import { PanelShell } from '../panel-shell'
import { useShesh } from '../shesh-provider'
import { EmptyNote, MonoNote } from '../ui-bits'

export function MeaningLensPanel() {
  const { state } = useShesh()
  const { readers, agree, why, question, branches, blocked } = state.lens
  // With no language model on this server there is one reader; the card for a second one is not shown at all.
  const dual = readers[1].available
  const shown = dual ? readers : readers.slice(0, 1)

  return (
    <PanelShell
      id="p-lens"
      number="02"
      title="Meaning Lens"
      hint={
        dual
          ? 'Two readers check what you meant. If they disagree, I ask again instead of guessing.'
          : 'I read what you said with fixed rules. If a sentence could mean two things that lead to different actions, I ask instead of guessing.'
      }
    >
      <div className={cn('grid gap-3', dual && 'grid-cols-2')}>
        {shown.map((r) => (
          <div
            key={r.id}
            className={cn(
              'flex min-w-0 flex-col gap-1 rounded-md border-[1.5px] p-3',
              r.kind && agree === true && 'border-sage',
              r.kind && agree === false && 'border-danger',
              !r.kind && 'border-border',
            )}
          >
            <p className="text-xs text-muted-foreground">{r.id === 'llm' ? names.llm : r.label}</p>
            <p className="font-mono text-sm break-words text-foreground">
              {!r.available ? 'not connected' : r.kind ? r.kind : 'waiting…'}
              {r.available && r.kind && r.confidence != null && (
                <span className="text-muted-foreground"> · self-rated {Math.round(r.confidence * 100)}%</span>
              )}
            </p>
          </div>
        ))}
      </div>

      {agree === true && <MonoNote tone="sage">✓ {why || 'both readers agree'}</MonoNote>}
      {agree === false && <MonoNote tone="red">⚠ {why ? `${why}: ` : ''}Shesh asked again instead of guessing</MonoNote>}
      {readers[1].kind && readers[1].confidence != null && (
        <p className="text-xs text-muted-foreground">The model&apos;s self-rated confidence is shown, never used to decide.</p>
      )}
      {agree === null &&
        (readers.some((r) => r.available && r.kind) ? (
          <MonoNote>{why || 'rules reader'}</MonoNote>
        ) : (
          <MonoNote>no reading yet · say something to Shesh</MonoNote>
        ))}

      {question && (
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">Question asked</p>
          <p className="text-base leading-relaxed text-foreground text-pretty">{question}</p>
        </div>
      )}

      {branches.length > 0 ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {branches.map((b) => (
            <li
              key={b.id}
              className={cn(
                'flex items-start gap-3 rounded-md border-[1.5px] p-3 transition-opacity',
                b.state === 'open' && 'border-warn',
                b.state === 'locked' && 'border-sage glow-sage',
                b.state === 'ruled_out' && 'border-danger opacity-35',
              )}
            >
              <span
                className={cn(
                  'mt-1.5 size-2 shrink-0 rounded-full',
                  b.state === 'open' && 'pulse-dot bg-warn',
                  b.state === 'locked' && 'bg-sage',
                  b.state === 'ruled_out' && 'bg-danger',
                )}
                aria-hidden="true"
              />
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className={cn('text-sm text-foreground', b.state === 'ruled_out' && 'line-through decoration-danger')}>
                  {b.label} <span className="text-muted-foreground">→ {b.next}</span>
                </p>
                <p className="font-mono text-xs text-muted-foreground">
                  {b.state === 'open' ? 'open' : b.state === 'locked' ? 'locked' : 'ruled out'}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyNote>Possible meanings appear here once you answer.</EmptyNote>
      )}

      {blocked.length > 0 && (
        <ul className="flex flex-col gap-1">
          {blocked.map((b) => (
            <li key={b}>
              <MonoNote tone="red">{b}</MonoNote>
            </li>
          ))}
        </ul>
      )}
    </PanelShell>
  )
}
