'use client'

import { AlertTriangle, Headphones, Mic } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useShesh } from '../shesh-provider'
import { ActionButton } from '../ui-bits'

export function ConsentDialog() {
  const { consentOpen, grantConsent, declineConsent, sarvamLive } = useShesh()
  return (
    <Dialog open={consentOpen} onOpenChange={(o) => !o && declineConsent()}>
      <DialogContent className="border-border bg-panel-strong text-foreground sm:max-w-md" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="text-lg">Turn on the microphone?</DialogTitle>
          <DialogDescription className="text-base leading-relaxed text-foreground">
            {sarvamLive
              ? 'Shesh sends your voice to Sarvam AI to understand it. Nothing is stored on our server.'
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
