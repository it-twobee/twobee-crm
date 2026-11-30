'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { KanbanSquare, LayoutDashboard } from 'lucide-react'

const VOCI = [['/vendite', 'Dashboard', LayoutDashboard], ['/vendite/pipeline', 'Pipeline', KanbanSquare]] as const

/** §507 — le due porte della sezione: grandi, e sempre tutte e due visibili */
export function VenditeNav() {
  const qui = usePathname()
  return (
    <nav aria-label="Sezioni vendite" className="flex items-center gap-2">
      {VOCI.map(([href, nome, Icona]) => (
        <Link key={href} href={href} aria-current={qui === href ? 'page' : undefined}
          className={`flex items-center justify-center gap-2 h-11 px-3 sm:px-6 sm:min-w-44 text-sm sm:text-base font-bold rounded-xl border-2 transition-colors press ${
            qui === href
              ? 'bg-gold border-gold text-on-gold shadow-soft'
              : 'border-[color:color-mix(in_srgb,var(--color-gold)_55%,transparent)] text-text-primary hover:bg-gold-dim'}`}>
          <Icona className="w-5 h-5 shrink-0" aria-hidden />{nome}
        </Link>
      ))}
    </nav>
  )
}
