'use client'

import { useState } from 'react'
import type { BankCheck, NameCheck, NameToken } from '@/lib/shesh/types'
import { cn } from '@/lib/utils'
import { PanelShell } from '../panel-shell'
import { useShesh } from '../shesh-provider'
import { ActionButton, EmptyNote, TagPill, type Tone } from '../ui-bits'

const BANK_TONE: Record<BankCheck['tone'], { cls: string; text: string }> = {
  merged: { cls: 'border-danger bg-danger/10 glow-red', text: 'text-danger' },
  ok: { cls: 'border-sage bg-sage/10', text: 'text-sage' },
  unknown: { cls: 'border-warn bg-warn/10', text: 'text-warn' },
}
const NAME_TONE: Record<NameCheck['tone'], { cls: string; text: string }> = {
  same: { cls: 'border-sage bg-sage/10 glow-sage', text: 'text-sage' },
  probable: { cls: 'border-warn bg-warn/10 glow-warn', text: 'text-warn' },
  different: { cls: 'border-danger bg-danger/10 glow-red', text: 'text-danger' },
}
const TOKEN_TONE: Record<NameToken['match'], Tone> = { same: 'sage', initial: 'sage', close: 'warn', different: 'red' }

const inputCls = 'h-12 w-full rounded-md border-[1.5px] border-ink/70 bg-card px-4 text-base text-foreground placeholder:text-muted-foreground'

export function StuckPanel() {
  const { state, diagnose } = useShesh()
  const [bank, setBank] = useState('')
  const [bankName, setBankName] = useState('')
  const [epfoName, setEpfoName] = useState('')
  const { bank: b, name: n } = state.diagnosis

  return (
    <PanelShell id="p-stuck" number="06" title="Why the money may be stuck" hint="Two common reasons: your bank merged, or your name is spelled differently.">
      {!state.readOnly && (
        <form
          className="grid gap-3 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault()
            diagnose(bank, bankName, epfoName)
          }}
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor="d-bank" className="text-sm text-muted-foreground">
              Bank name or IFSC
            </label>
            <input id="d-bank" value={bank} onChange={(e) => setBank(e.target.value)} placeholder="e.g. Vijaya Bank" className={inputCls} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="d-bname" className="text-sm text-muted-foreground">
              Name on bank passbook
            </label>
            <input id="d-bname" value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="R. Kumar / रमेश कुमार" className={inputCls} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="d-ename" className="text-sm text-muted-foreground">
              Name in EPFO / UAN
            </label>
            <input id="d-ename" value={epfoName} onChange={(e) => setEpfoName(e.target.value)} placeholder="Ramesh Kumar" className={inputCls} />
          </div>
          <ActionButton type="submit" variant="primary" className="sm:col-span-3 sm:justify-self-start" disabled={!bank.trim() && !(bankName.trim() && epfoName.trim())}>
            Check
          </ActionButton>
        </form>
      )}

      {!b && !n && <EmptyNote>Enter your bank and both names, then tap Check. Any script works.</EmptyNote>}

      {b && (
        <div className={cn('flex flex-col gap-1 rounded-md border-[1.5px] p-3', BANK_TONE[b.tone].cls)}>
          <p className={cn('font-semibold', BANK_TONE[b.tone].text)}>{b.title}</p>
          <p className="text-sm leading-relaxed text-foreground">{b.detail}</p>
        </div>
      )}
      {n && (
        <div className={cn('flex flex-col gap-2 rounded-md border-[1.5px] p-3', NAME_TONE[n.tone].cls)}>
          <p className={cn('font-semibold', NAME_TONE[n.tone].text)}>{n.title}</p>
          <p className="text-sm leading-relaxed text-foreground">{n.detail}</p>
          <ul className="flex flex-wrap gap-1.5" aria-label="Name parts compared">
            {n.tokens.map((t, i) => (
              <li key={`${t.a}-${t.b}-${i}`}>
                <TagPill tone={TOKEN_TONE[t.match]}>
                  {t.a} {t.match === 'different' ? '≠' : t.match === 'close' ? '≈' : '='} {t.b}
                </TagPill>
              </li>
            ))}
          </ul>
        </div>
      )}
    </PanelShell>
  )
}
