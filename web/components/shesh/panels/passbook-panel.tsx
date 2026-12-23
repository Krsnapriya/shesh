'use client'

import { BookOpen, Camera, MessageSquareText } from 'lucide-react'
import { useState } from 'react'
import { formatINR, shortDate } from '@/lib/shesh/speech-text'
import type { Credit, CreditLabel, PassbookTone } from '@/lib/shesh/types'
import { cn } from '@/lib/utils'
import { PanelShell } from '../panel-shell'
import { useShesh } from '../shesh-provider'
import { ActionButton, ErrorNote, MonoNote, SkeletonRows, TagPill, type Tone } from '../ui-bits'
import { ScanThumb, UploadButton } from './upload-button'

const VERDICT_TONE: Record<PassbookTone, { cls: string; text: string }> = {
  found: { cls: 'border-sage bg-sage/10 glow-sage', text: 'text-sage' },
  partial: { cls: 'border-warn bg-warn/10 glow-warn', text: 'text-warn' },
  probable: { cls: 'border-warn bg-warn/10 glow-warn', text: 'text-warn' },
  none: { cls: 'border-danger bg-danger/10 glow-red', text: 'text-danger' },
}

// Tags for the two-ledger verdicts the engine returns (reconcile.js: reconcileLedger).
type LedgerTone = 'sage' | 'red' | 'warn' | 'ink'
const LEDGER_TAG: Record<string, { text: string; tone: LedgerTone }> = {
  MATCH_FULL: { text: 'arrived', tone: 'sage' },
  MATCH_TDS: { text: 'arrived · after TDS', tone: 'sage' },
  MATCH_SPLIT: { text: 'arrived in parts', tone: 'sage' },
  LIKELY: { text: 'probably · confirm', tone: 'warn' },
  AMBIGUOUS: { text: 'unclear · ask bank', tone: 'warn' },
  PARTIAL: { text: 'only part', tone: 'warn' },
  INSUFFICIENT: { text: 'page too short', tone: 'warn' },
  NOT_FOUND: { text: 'NOT in account', tone: 'red' },
  NOT_SETTLED: { text: 'not paid yet', tone: 'ink' },
}

const LABEL_TAG: Record<CreditLabel, { text: string; tone: Tone }> = {
  pf: { text: 'PF', tone: 'sage' },
  'pf-part': { text: 'PF part', tone: 'sage' },
  salary: { text: 'salary', tone: 'ink' },
  other: { text: 'other', tone: 'muted' },
}

export function PassbookPanel() {
  const { state, loadPassbook, caps } = useShesh()
  const [smsOpen, setSmsOpen] = useState(false)
  const [sms, setSms] = useState('')
  const { status, image, result, error, note } = state.passbook
  const disabled = state.readOnly || status === 'loading'

  return (
    <PanelShell id="p-passbook" number="03" title="Where did the money go?" hint="Show your bank passbook or SMS. I look for the PF credit, and tell salary apart.">
      {!state.readOnly && (
        <div className="flex flex-wrap gap-2">
          <ActionButton variant="primary" disabled={disabled} onClick={() => loadPassbook('sample')}>
            <BookOpen className="size-4" aria-hidden="true" />
            Try the sample passbook
          </ActionButton>
          <UploadButton
            label={caps?.documentsConfigured ? 'Photo of passbook' : 'Sample passbook file'}
            icon={<Camera className="size-4" aria-hidden="true" />}
            disabled={disabled}
            onImage={(img) => loadPassbook({ image: img })}
          />
          <ActionButton disabled={disabled} onClick={() => setSmsOpen((v) => !v)} aria-expanded={smsOpen} aria-controls="sms-box">
            <MessageSquareText className="size-4" aria-hidden="true" />
            Paste bank SMS
          </ActionButton>
        </div>
      )}

      {smsOpen && !state.readOnly && (
        <form
          id="sms-box"
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            loadPassbook({ sms })
          }}
        >
          <label htmlFor="sms-text" className="text-sm text-muted-foreground">
            Paste one or more bank SMS messages
          </label>
          <textarea
            id="sms-text"
            value={sms}
            onChange={(e) => setSms(e.target.value)}
            rows={3}
            placeholder="Rs 31,200.00 credited to A/c XX4521 on 13-11-26 by NEFT EPFO…"
            className="rounded-md border-[1.5px] border-ink/70 bg-card p-3 font-mono text-sm text-foreground placeholder:text-muted-foreground"
          />
          <ActionButton type="submit" variant="outline" className="self-start" disabled={!sms.trim()}>
            Check this SMS
          </ActionButton>
        </form>
      )}

      {status === 'loading' && (
        <div className="flex gap-4" aria-busy="true">
          {image && <ScanThumb src={image} alt="Passbook being read" scanning />}
          <div className="flex flex-1 flex-col gap-3 pt-1">
            <MonoNote tone="ink">reading every line…</MonoNote>
            <SkeletonRows rows={5} />
          </div>
        </div>
      )}

      {status === 'error' && <ErrorNote>{error}</ErrorNote>}

      {status === 'empty' && state.readOnly && <MonoNote>No passbook shared.</MonoNote>}

      {status === 'done' && result && (
        <div className="flex flex-col gap-4">
          <div className={cn('flex flex-col gap-1 rounded-md border-[1.5px] p-3', VERDICT_TONE[result.tone].cls)}>
            <p className={cn('text-base font-semibold text-pretty', VERDICT_TONE[result.tone].text)}>{result.headline}</p>
            {result.explain && <p className="text-sm leading-relaxed text-foreground text-pretty">{result.explain}</p>}
            {result.bank && <p className="text-sm text-muted-foreground">{result.bank}</p>}
          </div>

          {result.noticed && (
            <div className="flex flex-col gap-1.5 rounded-md border border-ink/40 bg-ink/5 p-3">
              <p className="text-sm text-foreground">
                The payment you noticed:{' '}
                <span className="font-mono tabular-nums">{formatINR(result.noticed.credit.credit)}</span> on{' '}
                {shortDate(result.noticed.credit.date)} looks like <strong className="text-ink">{result.noticed.looksLike}</strong>
              </p>
              <ul className="flex flex-col gap-0.5">
                {result.noticed.reasons.map((r) => (
                  <li key={r} className="text-sm text-muted-foreground">
                    · {r}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <MonoNote>{result.coverage}</MonoNote>
          {note && <MonoNote tone={/sample/i.test(note) ? 'warn' : 'sage'}>{note}</MonoNote>}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Transactions in the passbook</caption>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="hidden py-2 pr-3 font-normal sm:table-cell">Date</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Description</th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">Amount</th>
                  <th scope="col" className="py-2 font-normal">
                    <span className="sr-only">Type</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.credits.map((c) => (
                  <TxnRow key={c.id} c={c} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <TwoLedger />
    </PanelShell>
  )
}

function TxnRow({ c }: { c: Credit }) {
  const isDebit = !c.credit
  const tag = LABEL_TAG[c.label]
  return (
    <tr className={cn('border-b border-border/60 align-top', isDebit && 'opacity-[0.38]')}>
      <td className="hidden py-2.5 pr-3 font-mono whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">{shortDate(c.date)}</td>
      <td className="py-2.5 pr-3">
        <p className="font-mono text-xs text-muted-foreground tabular-nums sm:hidden">{shortDate(c.date)}</p>
        <p className="[overflow-wrap:anywhere] text-foreground">{c.description}</p>
        {!isDebit && c.reasons.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{c.reasons.join(' · ')}</p>}
        {!isDebit && (
          <div className="mt-1.5 h-1 w-full max-w-40 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${Math.round(c.pPF * 100)}% likely PF`}>
            <div className="h-full rounded-full bg-sage" style={{ width: `${Math.max(2, c.pPF * 100)}%` }} />
          </div>
        )}
      </td>
      <td className={cn('py-2.5 pr-3 text-right font-mono whitespace-nowrap tabular-nums', isDebit ? 'text-muted-foreground' : 'text-sage')}>
        {isDebit ? `−${formatINR(c.debit)}` : `+${formatINR(c.credit)}`}
      </td>
      <td className="py-2.5">{!isDebit && <TagPill tone={tag.tone}>{tag.text}</TagPill>}</td>
    </tr>
  )
}

const LEDGER_GLOW = { sage: 'glow-sage', red: 'glow-red', warn: 'glow-warn', ink: 'glow-ink' } as const

function TwoLedger() {
  const { state, loadLedger, caps } = useShesh()
  const { status, result, error, note } = state.ledger
  const disabled = state.readOnly || status === 'loading'

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <h3 className="text-sm font-semibold text-foreground">Two-ledger check — EPFO passbook ↔ bank passbook</h3>
      {!state.readOnly && (
        <div className="flex flex-wrap gap-2">
          <ActionButton disabled={disabled} onClick={() => loadLedger('sample')}>
            Try the two-ledger sample
          </ActionButton>
          <UploadButton
            label={caps?.documentsConfigured ? 'Photo of EPFO passbook / claims' : 'Sample EPFO passbook file'}
            icon={<Camera className="size-4" aria-hidden="true" />}
            disabled={disabled}
            onImage={(img) => loadLedger({ image: img })}
          />
        </div>
      )}

      {status === 'loading' && <SkeletonRows rows={3} />}
      {status === 'error' && <ErrorNote>{error}</ErrorNote>}
      {status === 'empty' && <MonoNote>Match every EPFO payout (PF, pension) against your bank account.</MonoNote>}
      {status === 'empty' && <p className="text-xs text-muted-foreground">No EPFO passbook on the UAN portal? If your employer runs its own PF trust (an exempted establishment), the passbook is not shown there: ask the employer for the PF statement (EPFO booklet, Q39).</p>}

      {status === 'done' && result && (
        <>
          <p className={cn('text-base font-semibold text-pretty', result.missingAmount > 0 ? 'text-danger' : 'text-sage')}>{result.headline}</p>
          {result.explain && <p className="text-sm leading-relaxed text-foreground text-pretty">{result.explain}</p>}
          {note && <MonoNote tone={/sample/i.test(note) ? 'warn' : 'sage'}>{note}</MonoNote>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">EPFO payouts matched against the bank passbook</caption>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-normal">EPFO says it paid</th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">Amount</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Bank match</th>
                  <th scope="col" className="py-2 font-normal">
                    <span className="sr-only">Result</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.parts.map((p, i) => {
                  const tag = LEDGER_TAG[p.verdict] ?? { text: p.verdict, tone: 'warn' as const }
                  return (
                    <tr key={p.id} className="reveal-row border-b border-border/60 align-top" style={{ animationDelay: `${i * 700}ms` }}>
                      <td className="py-2.5 pr-3">
                        <p className="text-foreground">{p.label}</p>
                        <p className="font-mono text-xs text-muted-foreground">settled {shortDate(p.settledDate)}</p>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono whitespace-nowrap text-foreground tabular-nums">{formatINR(p.amount)}</td>
                      <td className="py-2.5 pr-3">
                        {p.bankMatch ? (
                          <span className="font-mono text-foreground tabular-nums">
                            {shortDate(p.bankMatch.date)} · {formatINR(p.bankMatch.amount)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-2.5">
                        <TagPill tone={tag.tone} className={LEDGER_GLOW[tag.tone]}>
                          {tag.text}
                        </TagPill>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
