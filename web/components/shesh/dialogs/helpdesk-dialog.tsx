'use client'

import { Download } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { downloadText, useShesh } from '../shesh-provider'
import { ActionButton, EmptyNote } from '../ui-bits'

function Table({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-sm">
      <caption className="pb-2 text-left text-sm font-semibold text-foreground">{caption}</caption>
      <thead>
        <tr className="border-b border-border text-left text-xs text-muted-foreground">
          {head.map((h, i) => (
            <th key={h} scope="col" className={i === 0 ? 'py-1.5 pr-3 font-normal' : 'py-1.5 text-right font-normal'}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={head.length} className="py-2 text-muted-foreground">
              none yet
            </td>
          </tr>
        ) : (
          rows.map((r, k) => (
            <tr key={`${r[0]}-${k}`} className="border-b border-border/50">
              {r.map((c, i) => (
                <td key={i} className={i === 0 ? 'py-2 pr-3 text-foreground' : 'py-2 text-right font-mono text-foreground tabular-nums'}>
                  {c}
                </td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  )
}

const entries = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1])

export function HelpDeskDialog() {
  const { helpdeskOpen, setHelpdeskOpen, desk } = useShesh()
  const d = helpdeskOpen ? desk() : null
  const s = d?.summary
  return (
    <Dialog open={helpdeskOpen} onOpenChange={setHelpdeskOpen}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto border-border bg-panel-strong text-foreground sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg">Help desk</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            For a union desk or NGO helping several workers on one device. Counts come from the cases saved on this device only. Nothing leaves it; the
            CSV has no names.
          </DialogDescription>
        </DialogHeader>
        {!s || s.total === 0 ? (
          <EmptyNote>No cases on this device yet. Each case opens when a worker&apos;s message is ready.</EmptyNote>
        ) : (
          <>
            <div className="grid gap-6 sm:grid-cols-2">
              <Table
                caption="Overview"
                head={['Metric', 'Cases']}
                rows={[
                  ['Cases on this device', s.total],
                  ['Filed on EPFiGMS', s.filed],
                  ['Name mismatches found', s.names],
                ]}
              />
              <Table caption="Root causes found" head={['Cause', 'Cases']} rows={entries(s.causes)} />
              <Table caption="Passbook verdicts" head={['Verdict', 'Cases']} rows={entries(s.passbook)} />
              <Table caption="Where cases are now" head={['Next step', 'Cases']} rows={entries(s.nextSteps)} />
              <div className="sm:col-span-2">
                <Table caption="Overdue follow-ups" head={['Case', 'Step', 'Due']} rows={s.overdue.map((o) => [o.id, o.step, o.due])} />
              </div>
            </div>
            <ActionButton variant="primary" className="self-start" onClick={() => d && downloadText('shesh-helpdesk.csv', d.csv, 'text/csv')}>
              <Download className="size-4" aria-hidden="true" />
              Export CSV (no names)
            </ActionButton>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
