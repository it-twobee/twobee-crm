'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BookOpen, CalendarDays, KanbanSquare, LayoutDashboard, MessageCircleQuestion, UserPlus } from 'lucide-react'

/* [percorso, nome intero, nome corto per la barra del telefono, icona] */
const VOCI = [
  ['/vendite', 'Dashboard', 'Home', LayoutDashboard], ['/vendite/pipeline', 'Pipeline', 'Pipeline', KanbanSquare], ['/vendite/calendario', 'Calendario', 'Agenda', CalendarDays],
  ['/vendite/obiezioni', 'Obiezioni', 'Obiezioni', MessageCircleQuestion], ['/vendite/know-how', 'Know-how', 'Know-how', BookOpen],
] as const

/**
 * §507 — le porte della sezione, sempre tutte visibili. Mobile first: sul telefono stanno **in basso**, dove
 * arriva il pollice, in una barra a tutta larghezza con icona e nome; da `md` in su tornano in testata, come
 * le tab del resto del tool. Una sola definizione, due posti: il layout monta la variante giusta per ciascuno.
 */
export function VenditeNav({ puoInvitare = false, variante }: { puoInvitare?: boolean; variante: 'alto' | 'basso' }) {
  const qui = usePathname()
  const voci = [...VOCI, ...(puoInvitare ? [['/vendite/inviti', 'Inviti', 'Inviti', UserPlus] as const] : [])]
  const attiva = (href: string) => href === '/vendite' ? qui === href : qui === href || qui.startsWith(`${href}/`)

  if (variante === 'basso') {
    return (
      <nav aria-label="Sezioni vendite" className="md:hidden shrink-0 border-t border-border bg-surface pb-safe">
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${voci.length}, minmax(0, 1fr))` }}>
          {voci.map(([href, nome, corto, Icona]) => (
            <li key={href}>
              <Link href={href} aria-current={attiva(href) ? 'page' : undefined} aria-label={nome}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-2xs font-semibold transition-colors press ${attiva(href) ? 'text-gold-text' : 'text-text-secondary active:bg-surface-active'}`}>
                {attiva(href) && <span aria-hidden className="absolute inset-x-3 top-0 h-0.5 rounded-b bg-gold" />}
                <Icona className="h-6 w-6 shrink-0" aria-hidden />
                <span className="max-w-full truncate">{corto}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    )
  }

  return (
    <nav aria-label="Sezioni vendite" className="hidden min-w-0 items-center gap-1.5 overflow-x-auto py-1 md:flex">
      {voci.map(([href, nome, , Icona]) => (
        <Link key={href} href={href} aria-current={attiva(href) ? 'page' : undefined}
          className={`flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-colors press lg:px-4 ${
            attiva(href) ? 'border-gold bg-gold text-on-gold shadow-soft' : 'border-border bg-surface text-text-secondary hover:bg-surface-hover hover:text-text-primary'}`}>
          <Icona className="h-5 w-5 shrink-0" aria-hidden />{nome}
        </Link>
      ))}
    </nav>
  )
}
