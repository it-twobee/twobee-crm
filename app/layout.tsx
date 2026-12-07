import type { Metadata } from 'next'
import { Inter, League_Spartan } from 'next/font/google'
import { ThemeProvider } from '@/components/theme/ThemeProvider'
import { ThemedToaster } from '@/components/theme/ThemedToaster'
import { SCRIPT_TEMA } from '@/lib/tema'
import { eTest } from '@/lib/ambiente'
import { MemoriaPagine } from '@/components/shared/MemoriaPagine'
import { RecuperoChunk } from '@/components/shared/RecuperoChunk'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700', '800', '900'],
  variable: '--font-inter',
  display: 'swap',
})

const leagueSpartan = League_Spartan({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800', '900'],
  variable: '--font-league',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'TWO BEE Gestionale',
  description: 'Piattaforma operativa interna TWO BEE S.R.L.',
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
    shortcut: '/favicon.svg',
    apple: '/favicon.svg',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="it" className={`${inter.variable} ${leagueSpartan.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: SCRIPT_TEMA,
          }}
        />
      </head>
      <body className="bg-background antialiased">
        <ThemeProvider>
          <RecuperoChunk />
          {eTest() && (
            <div role="status" className="pointer-events-none fixed bottom-2 left-1/2 z-[100] -translate-x-1/2 rounded-full bg-error-dim px-4 py-1 text-xs font-bold uppercase tracking-wider text-error shadow-pop">
              Ambiente di test
            </div>
          )}
          {children}
          <ThemedToaster />
          <MemoriaPagine />
        </ThemeProvider>
      </body>
    </html>
  )
}
