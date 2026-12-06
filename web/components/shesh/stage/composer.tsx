'use client'

import { SendHorizonal } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import { useShesh } from '../shesh-provider'

export function Composer({ id, className }: { id: string; className?: string }) {
  const { send, state } = useShesh()
  const [text, setText] = useState('')

  const submit = () => {
    if (!text.trim()) return
    send(text)
    setText('')
  }

  return (
    <form
      className={cn('flex items-center gap-2', className)}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <label htmlFor={id} className="sr-only">
        Type your message
      </label>
      <input
        id={id}
        data-composer=""
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault()
        }}
        disabled={state.readOnly}
        placeholder="या यहाँ लिखिए · or type here"
        autoComplete="off"
        className="h-12 min-w-0 flex-1 rounded-md border-[1.5px] border-ink/70 bg-card px-4 text-base text-foreground placeholder:text-muted-foreground disabled:opacity-50"
      />
      <button
        type="submit"
        disabled={!text.trim() || state.readOnly}
        aria-label="Send message"
        className="inline-flex size-12 shrink-0 items-center justify-center rounded-md border-[1.5px] border-ink bg-marigold text-ink shadow-[3px_3px_0_var(--paper)] disabled:opacity-40 disabled:shadow-none"
      >
        <SendHorizonal className="size-5" aria-hidden="true" />
      </button>
    </form>
  )
}
