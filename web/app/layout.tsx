import type { Metadata, Viewport } from 'next'
import {
  Anek_Bangla,
  Anek_Devanagari,
  Anek_Gujarati,
  Anek_Kannada,
  Anek_Tamil,
  Anek_Telugu,
  Fraunces,
  Hanken_Grotesk,
  JetBrains_Mono,
} from 'next/font/google'
import './globals.css'

const fraunces = Fraunces({ subsets: ['latin'], axes: ['opsz', 'SOFT'], variable: '--font-fraunces', display: 'swap' })
const hanken = Hanken_Grotesk({ subsets: ['latin'], variable: '--font-hanken', display: 'swap' })
const anekDeva = Anek_Devanagari({ subsets: ['devanagari'], variable: '--font-anek-deva', display: 'swap' })
const anekTelugu = Anek_Telugu({ subsets: ['telugu'], variable: '--font-anek-telugu', display: 'swap', preload: false })
const anekTamil = Anek_Tamil({ subsets: ['tamil'], variable: '--font-anek-tamil', display: 'swap', preload: false })
const anekBangla = Anek_Bangla({ subsets: ['bengali'], variable: '--font-anek-bangla', display: 'swap', preload: false })
const anekKannada = Anek_Kannada({ subsets: ['kannada'], variable: '--font-anek-kannada', display: 'swap', preload: false })
const anekGujarati = Anek_Gujarati({ subsets: ['gujarati'], variable: '--font-anek-gujarati', display: 'swap', preload: false })
const jet = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jet', display: 'swap' })

const fontVars = [fraunces, hanken, anekDeva, anekTelugu, anekTamil, anekBangla, anekKannada, anekGujarati, jet]
  .map((f) => f.variable)
  .join(' ')

export const metadata: Metadata = {
  title: 'shesh. · शेष · what remains',
  description:
    'A voice-first helper for EPFO members whose PF withdrawal shows "Settled" but the money never reached the bank. Fictional demo, not an official government app.',
  icons: {
    icon: [
      { url: '/icon-light-32x32.png', media: '(prefers-color-scheme: light)' },
      { url: '/icon-dark-32x32.png', media: '(prefers-color-scheme: dark)' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#f2ecdf',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="hi" className={`bg-background ${fontVars}`}>
      <body className="font-sans antialiased">
        {children}
        <script type="module" src="/activity.js" />
      </body>
    </html>
  )
}
