'use client'

import { cn } from '@/lib/utils'
import { useShesh } from '../shesh-provider'

export function Captions() {
  const { state } = useShesh()
  const { sentences, active, subtitle, gate } = state.reply
  const full = sentences.join(' ')
  const karaoke = state.orb === 'speaking' && active >= 0 && active < sentences.length
  const size = full.length < 90 ? 'text-3xl sm:text-4xl' : full.length < 170 ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'

  return (
    <div className="flex flex-col gap-2">
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {full}
      </p>
      <div className="flex h-44 items-start overflow-y-auto sm:h-48" aria-hidden="true">
        <p className={cn('font-display leading-[1.2] font-medium tracking-normal text-pretty', size)}>
          {sentences.map((s, i) => (
            <span
              key={`${i}-${s.slice(0, 8)}`}
              className={cn(
                'transition-colors duration-300',
                karaoke && i < active && 'text-foreground/45',
                karaoke && i === active && 'mark text-foreground [box-decoration-break:clone]',
                karaoke && i > active && 'text-foreground/70',
                !karaoke && 'text-foreground',
              )}
            >
              {s}{' '}
            </span>
          ))}
        </p>
      </div>
      {(subtitle || gate) && (
        <p className="border-l-[3px] border-marigold pl-3 text-sm leading-relaxed text-muted-foreground">
          {subtitle}
          {gate && (
            <span className={cn('font-mono', gate.tone === 'ok' ? 'text-sage' : 'text-warn')}>
              {subtitle ? ' · ' : ''}
              {gate.text}
            </span>
          )}
        </p>
      )}
    </div>
  )
}
