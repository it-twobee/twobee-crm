'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

/** §517 — le poche sezioni di un accesso a sezione unica, nell'intestazione */
export function NavSezioni({ voci, etichetta }: { voci: readonly (readonly [string, string])[]; etichetta: string }) {
  const qui = usePathname()
  return (
    <nav aria-label={etichetta} className="flex min-w-0 items-center gap-1 overflow-x-auto">
      {voci.map(([href, nome]) => {
        const attiva = qui === href || (href !== voci[0][0] && qui.startsWith(`${href}/`))
        return (
          <Link key={href} href={href} aria-current={attiva ? 'page' : undefined}
            className={`shrink-0 rounded-xl px-3 py-2 text-sm font-semibold ${attiva ? 'bg-gold text-on-gold' : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'}`}>{nome}</Link>
        )
      })}
    </nav>
  )
}
