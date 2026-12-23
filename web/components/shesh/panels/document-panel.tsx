'use client'

import { AlertTriangle, FileImage, MessageCircle, Upload } from 'lucide-react'
import { formatINR, shortDate } from '@/lib/shesh/speech-text'
import { PanelShell } from '../panel-shell'
import { useShesh } from '../shesh-provider'
import { ActionButton, EmptyNote, ErrorNote, MonoNote, SkeletonRows } from '../ui-bits'
import { ScanThumb, UploadButton } from './upload-button'

export function DocumentPanel() {
  const { state, loadDocument, caps } = useShesh()
  const sampleOnly = !caps?.documentsConfigured
  const { status, image, fields, error, note } = state.doc
  // Only what the document itself says: a worker's spoken "it bounced" is shown in the case, labelled as theirs.
  const returned = (!!state.doc.returned && !state.doc.returned.said) || /return/i.test(fields?.status ?? '')
  const disabled = state.readOnly || status === 'loading'

  const actions = (
    <div className="flex flex-wrap gap-2">
      <ActionButton variant="primary" disabled={disabled} onClick={() => loadDocument('sample')}>
        <FileImage className="size-4" aria-hidden="true" />
        Try the sample screenshot
      </ActionButton>
      <UploadButton
        label={sampleOnly ? 'Upload a sample file' : 'Upload a screenshot'}
        icon={<Upload className="size-4" aria-hidden="true" />}
        disabled={disabled}
        onImage={(img) => loadDocument({ image: img })}
      />
      <ActionButton variant="ghost" disabled={disabled} onClick={() => loadDocument('none')}>
        <MessageCircle className="size-4" aria-hidden="true" />
        No screenshot, just talk
      </ActionButton>
    </div>
  )

  return (
    <PanelShell id="p-doc" number="01" title="What the document says" hint="Show me the EPFO claim status screen. I read it, you confirm.">
      {(status === 'empty' || status === 'skipped') && (
        <>
          {status === 'skipped' && <EmptyNote>No screenshot. Tell me what the screen said; I will only use what you say.</EmptyNote>}
          {!state.readOnly && actions}
          {!state.readOnly && sampleOnly && (
            <EmptyNote>
              Beta: this server cannot read real screenshots. Use the sample, a file from{' '}
              <a className="underline" href="/samples.html">the fictional samples page</a>, or just talk. Please do not upload real documents.
            </EmptyNote>
          )}
          {state.readOnly && <EmptyNote>No document was shared in this case.</EmptyNote>}
        </>
      )}

      {status === 'loading' && (
        <div className="flex gap-4" aria-busy="true">
          {image && <ScanThumb src={image} alt="Screenshot being read" scanning />}
          <div className="flex flex-1 flex-col gap-3 pt-1">
            <MonoNote tone="ink">reading the screen…</MonoNote>
            <SkeletonRows rows={4} />
          </div>
        </div>
      )}

      {status === 'error' && <ErrorNote action={!state.readOnly && actions}>{error}</ErrorNote>}

      {status === 'done' && fields && (
        <div className="flex flex-col gap-4">
          {returned && (
            <div role="alert" className="flex gap-3 rounded-md border border-warn bg-warn/10 p-3 glow-warn">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden="true" />
              <p className="text-sm leading-relaxed text-foreground">
                <strong className="text-warn">EPFO says the payment was RETURNED — not lost.</strong> The bank sent it back, usually because of a
                wrong account number or IFSC. Fix the bank details in UAN first, then ask EPFO on EPFiGMS to pay it again.
              </p>
            </div>
          )}
          <div className="flex gap-4">
            {image && <ScanThumb src={image} alt="Your claim status screenshot" scanning={false} />}
            <dl className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] content-start gap-x-4 gap-y-2.5 text-sm">
              <Field label="Amount" value={formatINR(fields.amount)} mono />
              <Field label="Status" value={fields.status ?? '—'} />
              <Field label="Settled" value={fields.settledDate ?? '—'} mono />
              <Field
                label="Grievance"
                value={`${fields.grievanceStatus ?? '—'}${fields.disposedDate ? ` ${fields.disposedDate}` : ''}`}
              />
              {fields.claimId && <Field label="Claim ID" value={fields.claimId} mono />}
            </dl>
          </div>
          {note && <MonoNote tone={/sample/i.test(note) ? 'warn' : 'sage'}>{note}</MonoNote>}
          {fields.settledDate && (
            <p className="sr-only">Settled on {shortDate(fields.settledDate)}</p>
          )}
        </div>
      )}
    </PanelShell>
  )
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={mono ? 'font-mono [overflow-wrap:anywhere] text-foreground tabular-nums' : '[overflow-wrap:anywhere] text-foreground'}>{value}</dd>
    </>
  )
}
