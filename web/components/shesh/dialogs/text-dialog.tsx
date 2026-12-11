'use client'

import { Copy, Download, Printer, Send, Share2, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { downloadText, useShesh } from '../shesh-provider'
import { ActionButton, actionClass } from '../ui-bits'

/** RTI draft, HR message, SMS summary and the helper link: text the worker sends themselves. Shesh never sends anything. */
export function TextDialog() {
  const { state, closeArtifact, shareNow, voiceNote, serverVoice } = useShesh()
  const a = state.artifact
  const [busy, setBusy] = useState(false)
  if (!a) return null
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(a.body)
      toast.success('Copied')
    } catch {
      toast.error('Could not copy. Select the text and copy it.')
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && closeArtifact()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto border-border bg-panel-strong text-foreground sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg">{a.title}</DialogTitle>
          {a.note && <DialogDescription className="text-muted-foreground">{a.note}</DialogDescription>}
        </DialogHeader>
        {a.kind?.startsWith('sheet') && (
          <pre data-print-sheet className="hidden whitespace-pre-wrap font-mono text-xs print:block">
            {a.body}
          </pre>
        )}
        <textarea
          readOnly
          value={a.body}
          rows={a.kind === 'share' || a.kind === 'sms' ? 4 : a.kind?.startsWith('sheet') ? 18 : 14}
          className={`w-full rounded-md border-[1.5px] border-ink/70 bg-card p-3 font-mono text-sm leading-relaxed text-foreground ${a.kind === 'share' ? 'break-all' : 'break-words'}`}
          aria-label={a.title}
        />
        <div className="flex flex-wrap gap-2">
          {a.kind === 'share' ? (
            <ActionButton
              variant="primary"
              onClick={() => {
                shareNow()
                closeArtifact()
              }}
            >
              <Share2 className="size-4" aria-hidden="true" />
              Share this link
            </ActionButton>
          ) : (
            <a href={`https://wa.me/?text=${encodeURIComponent(a.body)}`} target="_blank" rel="noopener noreferrer" className={actionClass('primary')}>
              <Send className="size-4" aria-hidden="true" />
              WhatsApp
            </a>
          )}
          {a.kind === 'sms' && (
            <a href={`sms:?&body=${encodeURIComponent(a.body)}`} className={actionClass('outline')}>
              <Smartphone className="size-4" aria-hidden="true" />
              Open in SMS
            </a>
          )}
          {a.kind === 'sms' && serverVoice && (
            <ActionButton
              disabled={busy}
              aria-busy={busy}
              onClick={async () => {
                setBusy(true)
                await voiceNote()
                setBusy(false)
              }}
            >
              {busy ? 'Making voice note…' : 'Voice note of the next step (MP3)'}
            </ActionButton>
          )}
          {a.kind?.startsWith('sheet') && (
            <ActionButton onClick={() => window.print()}>
              <Printer className="size-4" aria-hidden="true" />
              Print
            </ActionButton>
          )}
          <ActionButton onClick={copy}>
            <Copy className="size-4" aria-hidden="true" />
            Copy
          </ActionButton>
          {a.kind !== 'share' && (
            <ActionButton onClick={() => downloadText(a.filename, a.body)}>
              <Download className="size-4" aria-hidden="true" />
              Download
            </ActionButton>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
