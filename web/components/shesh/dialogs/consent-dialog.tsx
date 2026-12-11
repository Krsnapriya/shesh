'use client'

import { names } from '@/lib/shesh/provider-names'
import { AlertTriangle, Headphones, Mic } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useShesh } from '../shesh-provider'
import { ActionButton } from '../ui-bits'

export function ConsentDialog() {
  const { consentOpen, grantConsent, declineConsent, serverVoice } = useShesh()
  return (
    <Dialog open={consentOpen} onOpenChange={(o) => !o && declineConsent()}>
      <DialogContent className="border-border bg-panel-strong text-foreground sm:max-w-md" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="text-lg">Turn on the microphone?</DialogTitle>
          <DialogDescription className="text-base leading-relaxed text-foreground">
            {serverVoice
              ? `Shesh sends your voice to ${names.provider} to understand it. Nothing is stored on our server.${names.trainsOnData ? ` On this demo's free plan, ${names.provider} may keep it and people at ${names.provider === 'Google Gemini' ? 'Google' : names.provider} may read it to improve their AI: use only fictional details.` : ''}`
              : "Your browser's own speech service (Google, in Chrome) hears your voice. Nothing is stored on our server."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-3 rounded-md border border-warn bg-warn/10 p-3">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden="true" />
          <p className="text-sm leading-relaxed text-foreground">
            <strong className="text-warn">Fictional demo:</strong> don&apos;t say real account numbers, OTPs or passwords.
          </p>
        </div>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Headphones className="size-4" aria-hidden="true" />
          Best with headphones.
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <ActionButton variant="ghost" onClick={declineConsent}>
            Type instead
          </ActionButton>
          <ActionButton variant="primary" onClick={grantConsent} autoFocus>
            <Mic className="size-4" aria-hidden="true" />
            Turn on the mic
          </ActionButton>
        </div>
      </DialogContent>
    </Dialog>
  )
}
