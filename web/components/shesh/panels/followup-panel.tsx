'use client'

import { Copy, Download, ExternalLink, Languages, Landmark, Send, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { PanelShell } from '../panel-shell'
import { downloadText, useShesh } from '../shesh-provider'
import { ActionButton, EmptyNote, actionClass } from '../ui-bits'

export function FollowupPanel() {
  const { state, send, speakText, explain, editDraft, serverVoice, sendToHelpDesk } = useShesh()
  const [deskId, setDeskId] = useState<string | null>(null)
  const { text: draft, lang, short, reportedFull } = state.draft
  const [value, setValue] = useState(draft ?? '')
  useEffect(() => setValue(draft ?? ''), [draft])
  const canEdit = !state.readOnly && state.phase === 'review'

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success('Copied')
    } catch {
      toast.error('Could not copy. Select the text and copy it.')
    }
  }

  // The language and length switches are spoken commands; the buttons send the same words through the conversation.
  const tab = (label: string, active: boolean, said: string) => (
    <button
      type="button"
      aria-pressed={active}
      disabled={!canEdit}
      onClick={() => send(said)}
      className={cn(
        'min-h-10 rounded-sm border-[1.5px] border-ink px-4 text-sm font-semibold disabled:opacity-50',
        active ? 'bg-ink text-background' : 'bg-card text-foreground hover:bg-secondary',
      )}
    >
      {label}
    </button>
  )

  return (
    <PanelShell id="p-followup" number="05" title="Your follow-up" hint="Ready to send to EPFO. Edit anything before you send. Nothing is sent by Shesh.">
      {!draft ? (
        <EmptyNote>
          {reportedFull
            ? 'You said the full amount arrived, so Shesh will not draft a non-payment complaint.'
            : 'Your message appears here once Shesh understands what happened and you say “haan, bana do”.'}
        </EmptyNote>
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Message language and length">
            {tab('हिंदी', lang === 'hi', 'Hindi mein')}
            {tab('English', lang === 'en', 'English mein')}
            {tab('Shorter', short, 'short karo')}
          </div>

          <label htmlFor="followup-text" className="sr-only">
            Follow-up message
          </label>
          <textarea
            id="followup-text"
            value={value}
            readOnly={!canEdit}
            onChange={(e) => setValue(e.target.value)}
            onBlur={() => {
              if (canEdit && value !== draft) editDraft(value)
            }}
            rows={short ? 5 : 11}
            lang={lang}
            className="w-full rounded-md border-[1.5px] border-ink/70 bg-card p-3 text-sm leading-relaxed text-foreground"
          />

          <div className="flex flex-wrap gap-2">
            <ActionButton onClick={() => speakText(value, lang === 'en' ? 'en-IN' : 'hi-IN')}>
              <Volume2 className="size-4" aria-hidden="true" />
              Listen
            </ActionButton>
            {serverVoice && !['hi-IN', 'en-IN'].includes(state.replyLang) && (
              <ActionButton onClick={() => explain(value)}>
                <Languages className="size-4" aria-hidden="true" />
                Explain in my language
              </ActionButton>
            )}
            <ActionButton onClick={copy}>
              <Copy className="size-4" aria-hidden="true" />
              Copy
            </ActionButton>
            <ActionButton onClick={() => downloadText(`epfigms-complaint-${state.caseFile?.caseId || 'draft'}-${lang}.txt`, value)}>
              <Download className="size-4" aria-hidden="true" />
              Download
            </ActionButton>
            <ActionButton onClick={async () => { const id = await sendToHelpDesk(); if (id) setDeskId(id) }} disabled={!!deskId}>
              <Landmark className="size-4" aria-hidden="true" />
              {deskId ? `Sent: ${deskId}` : 'Send to help desk'}
            </ActionButton>
            <a href={`https://wa.me/?text=${encodeURIComponent(value)}`} target="_blank" rel="noopener noreferrer" className={actionClass('primary')}>
              <Send className="size-4" aria-hidden="true" />
              Share on WhatsApp
            </a>
          </div>
          <a
            href="https://epfigms.gov.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 items-center gap-1.5 self-start text-sm font-semibold text-foreground underline decoration-marigold decoration-2 underline-offset-4"
          >
            Open EPFO&apos;s grievance portal (EPFiGMS)
            <ExternalLink className="size-3.5" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </>
      )}
    </PanelShell>
  )
}
