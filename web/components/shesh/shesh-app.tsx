'use client'

import { Toaster } from '@/components/ui/sonner'
import { ConsentDialog } from './dialogs/consent-dialog'
import { HelpDeskDialog } from './dialogs/helpdesk-dialog'
import { TextDialog } from './dialogs/text-dialog'
import { EvidenceColumn } from './evidence-column'
import { MobileBottomBar } from './mobile-bottom-bar'
import { SheshProvider } from './shesh-provider'
import { Stage } from './stage/stage'
import { HelperBanner, TopBar } from './top-bar'

export function SheshApp() {
  return (
    <SheshProvider>
      <div className="cloth-backdrop" aria-hidden="true" />
      <TopBar />
      <HelperBanner />
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-3 pt-6 pb-36 sm:px-5 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10 lg:items-start lg:gap-6 lg:pb-12">
        <Stage />
        <EvidenceColumn />
      </main>
      <footer className="mx-auto w-full max-w-7xl px-3 pb-40 text-sm text-muted-foreground sm:px-5 lg:pb-12">
        <p className="flex flex-wrap gap-x-4 gap-y-2 border-t-[1.5px] border-ink pt-4">
          <span>Fictional demo · not an official government app.</span>
          <span>We count anonymous page views and button presses (never what you type).</span>
          <a className="underline" href="/account.html">Your account</a>
          <a className="underline" href="/privacy.html">Privacy, terms and delete my data</a>
          <a className="underline" href="/breaker.html#report">Report a problem</a>
          <span>Voice here uses your browser’s own speech service (in Chrome, Google processes the audio). Typing always works; the phone line uses Sarvam.</span>
          <a className="underline decoration-marigold decoration-2 underline-offset-4" href="/breaker.html">
            How we test it: try to break it
          </a>
          <a className="underline decoration-marigold decoration-2 underline-offset-4" href="https://github.com/Krsnapriya/shesh/blob/main/docs/WORKFLOW.md" rel="noopener noreferrer" target="_blank">
            How it works, step by step
          </a>
          <a className="underline decoration-marigold decoration-2 underline-offset-4" href="https://github.com/Krsnapriya/shesh" rel="noopener noreferrer" target="_blank">
            Source code
          </a>
        </p>
      </footer>
      <MobileBottomBar />
      <ConsentDialog />
      <HelpDeskDialog />
      <TextDialog />
      <Toaster theme="light" position="bottom-center" toastOptions={{ className: 'toast-paper' }} offset={96} mobileOffset={96} />
    </SheshProvider>
  )
}
