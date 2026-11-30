'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const VOCI = [['/vendite', 'Dashboard'], ['/vendite/pipeline', 'Pipeline']] as const

export function VenditeNav() {
  const qui = usePathname()
  return (
    <nav aria-label="Sezioni vendite" className="flex items-center gap-1">
      {VOCI.map(([href, nome]) => (
        <Link key={href} href={href} aria-current={qui === href ? 'page' : undefined}
          className={`text-sm font-semibold px-3 py-1.5 rounded-lg ${qui === href ? 'bg-gold text-on-gold' : 'text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`}>
          {nome}
        </Link>
      ))}
    </nav>
  )
}
