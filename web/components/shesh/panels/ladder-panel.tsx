'use client'

import { ClipboardList, BellPlus, CheckCircle2, FileText, Hash, MessageSquare, NotebookPen, Phone, Share2, Smartphone } from 'lucide-react'
import { useState } from 'react'
import type { Rung } from '@/lib/shesh/types'
import { cn } from '@/lib/utils'
import { PanelShell } from '../panel-shell'
import { useShesh } from '../shesh-provider'
import { ActionButton, EmptyNote, MonoNote, TagPill, actionClass } from '../ui-bits'

type Open = null | 'filed' | 'utr' | 'diary'

const inputCls = 'h-12 w-full rounded-md border-[1.5px] border-ink/70 bg-card px-4 text-base text-foreground placeholder:text-muted-foreground'

export function LadderPanel() {
  const { state, send, addDiary, openArtifact, downloadIcs } = useShesh()
  const caseFile = state.caseFile
  const [open, setOpen] = useState<Open>(null)
  const [reg, setReg] = useState('')
  const [utr, setUtr] = useState('')
  const [who, setWho] = useState('')
  const [what, setWhat] = useState('')
  const toggle = (o: Open) => setOpen((cur) => (cur === o ? null : o))

  if (!caseFile)
    return (
      <PanelShell id="p-ladder" number="07" title="Where your complaint goes" hint="One step at a time. The glowing step is what to do next.">
        <EmptyNote>Your case opens when your message is ready. Then every step shows where it goes, who reads it, and when to move up.</EmptyNote>
      </PanelShell>
    )

  return (
    <PanelShell
      id="p-ladder"
      number="07"
      title="Where your complaint goes"
      hint="One step at a time. The glowing step is what to do next."
      aside={<TagPill tone="ink">{caseFile.caseId}</TagPill>}
    >
      {state.readOnly && state.helperShares.length > 0 && (
        <MonoNote tone="ink">Helper view. This link carries: {state.helperShares.join(', ')}. No names.</MonoNote>
      )}
      <ol className="flex flex-col">
        {caseFile.rungs.map((r, i) => (
          <RungItem key={r.id} rung={r} last={i === caseFile.rungs.length - 1} />
        ))}
      </ol>

      {caseFile.regNo && <MonoNote tone="sage">Grievance no. on file: {caseFile.regNo}</MonoNote>}

      <div className="flex flex-wrap items-center gap-2">
        <ActionButton variant={state.readOnly ? 'primary' : 'outline'} onClick={() => openArtifact('sheet')}>
          <ClipboardList className="size-4" aria-hidden="true" />
          Helper sheet: how to fill each step
        </ActionButton>
        <span className="text-sm text-muted-foreground">For a CSC operator, union desk or family member. The worker stays beside them for the OTP.</span>
      </div>
      {caseFile.utr && <MonoNote tone="sage">UTR on file: {caseFile.utr}</MonoNote>}

      {!state.readOnly && (
        <div className="flex flex-wrap gap-2">
          <ActionButton onClick={() => toggle('filed')} aria-expanded={open === 'filed'}>
            <CheckCircle2 className="size-4 text-sage" aria-hidden="true" />I filed it
          </ActionButton>
          <ActionButton onClick={() => toggle('utr')} aria-expanded={open === 'utr'}>
            <Hash className="size-4" aria-hidden="true" />I got a UTR
          </ActionButton>
          <ActionButton onClick={() => openArtifact('rti')}>
            <FileText className="size-4" aria-hidden="true" />
            RTI draft
          </ActionButton>
          <ActionButton onClick={downloadIcs}>
            <BellPlus className="size-4" aria-hidden="true" />
            Add reminders (.ics)
          </ActionButton>
          <ActionButton onClick={() => openArtifact('hr')}>
            <MessageSquare className="size-4" aria-hidden="true" />
            Message HR
          </ActionButton>
          <ActionButton onClick={() => toggle('diary')} aria-expanded={open === 'diary'}>
            <NotebookPen className="size-4" aria-hidden="true" />
            What they told me
          </ActionButton>
          <ActionButton onClick={() => openArtifact('sms')}>
            <Smartphone className="size-4" aria-hidden="true" />
            Send to a basic phone
          </ActionButton>
          <ActionButton variant="primary" onClick={() => openArtifact('share')}>
            <Share2 className="size-4" aria-hidden="true" />
            Share with a helper
          </ActionButton>
        </div>
      )}

      {open === 'filed' && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            send(`file kar diya${reg.trim() ? `, number ${reg.trim()}` : ''}`)
            setReg('')
            setOpen(null)
          }}
        >
          <label htmlFor="reg-input" className="text-sm text-muted-foreground">
            Registration number from the EPFiGMS SMS (optional). Shesh reads it back before saving.
          </label>
          <div className="flex gap-2">
            <input id="reg-input" value={reg} onChange={(e) => setReg(e.target.value)} placeholder="e.g. EPFIGMS/E/2026/0012345" className={cn(inputCls, 'font-mono')} />
            <ActionButton type="submit" variant="primary">
              Save
            </ActionButton>
          </div>
        </form>
      )}

      {open === 'utr' && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!utr.trim()) return
            send(`UTR mila ${utr.trim().toUpperCase()}`)
            setUtr('')
            setOpen(null)
          }}
        >
          <label htmlFor="utr-input" className="text-sm text-muted-foreground">
            UTR from EPFO. Shesh reads it back before saving.
          </label>
          <div className="flex gap-2">
            <input id="utr-input" value={utr} onChange={(e) => setUtr(e.target.value)} placeholder="UTR e.g. N326261234567890" className={cn(inputCls, 'font-mono')} />
            <ActionButton type="submit" variant="primary" disabled={!utr.trim()}>
              Save
            </ActionButton>
          </div>
        </form>
      )}

      {(open === 'diary' || caseFile.diary.length > 0) && (
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <h3 className="text-sm font-semibold text-foreground">What they told me</h3>
          {open === 'diary' && !state.readOnly && (
            <form
              className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]"
              onSubmit={(e) => {
                e.preventDefault()
                if (!who.trim() || !what.trim()) return
                addDiary(who.trim(), what.trim())
                setWho('')
                setWhat('')
              }}
            >
              <label htmlFor="diary-who" className="sr-only">
                Who
              </label>
              <input id="diary-who" value={who} onChange={(e) => setWho(e.target.value)} placeholder="Who (14470, bank, HR)" className={inputCls} />
              <label htmlFor="diary-what" className="sr-only">
                What they said
              </label>
              <input id="diary-what" value={what} onChange={(e) => setWhat(e.target.value)} placeholder="What they said" className={inputCls} />
              <ActionButton type="submit" variant="primary" disabled={!who.trim() || !what.trim()}>
                Add
              </ActionButton>
            </form>
          )}
          {caseFile.diary.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {caseFile.diary.map((d) => (
                <li key={d.id} className="flex flex-col gap-0.5 rounded-lg bg-secondary/40 px-3 py-2">
                  <p className="font-mono text-xs text-muted-foreground">
                    {d.date} · {d.who}
                  </p>
                  <p className="text-sm leading-relaxed text-foreground">“{d.what}”</p>
                </li>
              ))}
            </ul>
          ) : (
            <MonoNote>Write down every call: who you spoke to and what they promised. You can also just say it: “14470 ne bola ki…”.</MonoNote>
          )}
        </div>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">
        This case is kept on this phone only. Nothing is stored on Shesh&apos;s server. A helper sees it only through a link you choose to share.
      </p>
    </PanelShell>
  )
}

function RungItem({ rung, last }: { rung: Rung; last: boolean }) {
  const isNext = rung.state === 'next'
  const isDone = rung.state === 'done'
  return (
    <li className={cn('relative flex gap-4 pb-5', last && 'pb-0', isDone && 'opacity-60')} aria-current={isNext ? 'step' : undefined}>
      {!last && <span className="absolute top-5 bottom-0 left-[9px] w-px bg-border" aria-hidden="true" />}
      <span
        className={cn(
          'relative mt-1 size-[19px] shrink-0 rounded-full border-2',
          isNext && 'border-marigold bg-marigold glow-marigold',
          isDone && 'border-sage bg-sage',
          rung.state === 'upcoming' && 'border-muted-foreground/60 bg-background',
        )}
        aria-hidden="true"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className={cn('font-semibold text-foreground', isNext && 'text-marigold')}>
          {rung.title}
          <span className="sr-only"> ({isNext ? 'next step' : isDone ? 'done' : 'upcoming'})</span>
        </p>
        {(isNext || rung.state === 'upcoming') && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Where</dt>
            <dd className="text-foreground">{rung.where}</dd>
            <dt className="text-muted-foreground">Who sees it</dt>
            <dd className="text-foreground">{rung.who}</dd>
            <dt className="text-muted-foreground">What</dt>
            <dd className="text-foreground">{rung.what}</dd>
            <dt className="text-muted-foreground">When</dt>
            <dd className="text-foreground">{rung.when}</dd>
          </dl>
        )}
        {(isNext || rung.state === 'upcoming') && rung.source && (
          <a href={rung.source.href} target="_blank" rel="noopener noreferrer" className="self-start text-xs text-muted-foreground underline underline-offset-2">
            Source: {rung.source.label} ↗<span className="sr-only">(opens in a new tab)</span>
          </a>
        )}
        {isNext && (rung.link || rung.call) && (
          <div className="flex flex-wrap gap-2">
            {rung.link && (
              <a href={rung.link.href} target="_blank" rel="noopener noreferrer" className={actionClass('outline')}>
                {rung.link.label} ↗<span className="sr-only">(opens in a new tab)</span>
              </a>
            )}
            {rung.call && (
              <a href={`tel:${rung.call}`} className={actionClass('outline')}>
                <Phone className="size-4 text-ink" aria-hidden="true" />
                Call {rung.call}
              </a>
            )}
          </div>
        )}
      </div>
    </li>
  )
}
