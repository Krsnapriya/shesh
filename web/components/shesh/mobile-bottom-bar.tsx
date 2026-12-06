'use client'

import { Mic, Square } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useShesh } from './shesh-provider'
import { Composer } from './stage/composer'

export function MobileBottomBar() {
  const { state, toggleMic } = useShesh()
  const listening = state.orb === 'listening'
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t-[1.5px] border-ink bg-background/95 px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
      <div className="mx-auto flex max-w-xl items-center gap-2">
        <button
          type="button"
          onClick={toggleMic}
          disabled={state.readOnly}
          aria-label={listening ? 'Stop listening' : 'Tap to talk'}
          aria-pressed={listening}
          className={cn(
            'inline-flex size-12 shrink-0 items-center justify-center rounded-full border-2 disabled:opacity-40',
            listening ? 'border-ink bg-marigold text-ink' : 'border-ink bg-ink text-background',
          )}
        >
          {listening ? <Square className="size-5" aria-hidden="true" /> : <Mic className="size-5" aria-hidden="true" />}
        </button>
        <Composer id="shesh-composer" className="flex-1" />
      </div>
    </div>
  )
}
