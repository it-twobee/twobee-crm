import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, Check, Hourglass, Rocket } from 'lucide-react'
import { ChiudiSeNonAttivo } from './ChiudiSeNonAttivo'

export const metadata: Metadata = { title: 'Ci siamo quasi · TwoBee' }

const PASSI = [
  { icona: Check, titolo: 'Registrazione', testo: 'Fatta', stile: 'bg-gold text-on-gold' },
  { icona: Hourglass, titolo: 'Approvazione', testo: 'In corso', stile: 'border border-gold text-gold-text' },
  { icona: Rocket, titolo: 'Si parte', testo: 'Tra poco', stile: 'border border-border-strong text-text-tertiary' },
]

const ESAGONO = 'M28 0 56 16v32L28 64 0 48V16Z'

/** la pagina di chi si è registrato e aspetta il via: sempre scura, come www.twobee.it */
export default function AttesaPage() {
  return (
    <main data-theme="dark" className="relative min-h-screen overflow-hidden bg-background text-text-primary">
      <ChiudiSeNonAttivo />
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full text-border [mask-image:radial-gradient(ellipse_at_center,transparent_25%,black_85%)]">
        <defs>
          <pattern id="alveare" width="56" height="96" patternUnits="userSpaceOnUse">
            <path d={ESAGONO} fill="none" stroke="currentColor" />
            <path d={ESAGONO} fill="none" stroke="currentColor" transform="translate(28 48)" />
            <path d={ESAGONO} fill="none" stroke="currentColor" transform="translate(-28 48)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#alveare)" />
      </svg>

      <div className="relative mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center px-5 py-12 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-white.webp" alt="TwoBee" width={328} height={160} className="h-12 w-auto" />

        <p className="mt-10 rounded-full border border-gold px-4 py-1.5 text-2xs font-bold uppercase tracking-[0.2em] text-gold-text">
          Richiesta ricevuta, grazie!
        </p>
        <h1 className="mt-6 font-heading text-5xl font-extrabold leading-[1.02] tracking-tight sm:text-7xl">
          Sei quasi<br /><span className="text-gold-text">nell’alveare!</span>
        </h1>
        <p className="mt-6 max-w-xl text-balance text-base text-text-secondary">
          Il tuo account c’è: manca solo il via di un amministratore di TwoBee.
          Intanto scalda la voce, perché i «ci devo pensare» non si smontano da soli.
        </p>

        <ol className="mt-10 grid w-full max-w-xl grid-cols-3 gap-3">
          {PASSI.map(({ icona: Icona, titolo, testo, stile }) => (
            <li key={titolo} className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-surface px-2 py-4">
              <span className={`flex h-10 w-10 items-center justify-center rounded-full ${stile}`}><Icona className="h-5 w-5" aria-hidden /></span>
              <span className="text-2xs font-bold sm:text-sm">{titolo}</span>
              <span className="text-2xs uppercase tracking-wider text-text-tertiary">{testo}</span>
            </li>
          ))}
        </ol>

        <Link href="/login" className="mt-10 inline-flex items-center gap-2 rounded-full bg-gold px-8 py-4 text-sm font-bold uppercase tracking-wide text-on-gold hover:brightness-110">
          Ho il via libera: accedi <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
        <a href="https://www.twobee.it" className="mt-5 text-sm text-text-secondary underline-offset-4 hover:text-gold-text hover:underline">
          Nel frattempo, scopri chi siamo
        </a>
      </div>
    </main>
  )
}
