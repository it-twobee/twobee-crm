import Link from 'next/link'
import { ArrowUpRight, FileText } from 'lucide-react'

/* §508 — la tab Social della scheda cliente porta ai PED di quell'azienda:
   una sola sezione, con i suoi permessi, invece di una seconda copia qui. */
export function ClientSocialTab({ clientId, socialHref }: { clientId: string; socialHref: string }) {
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface p-5">
      <p className="flex items-center gap-2 text-sm font-semibold text-text-primary"><FileText className="h-4 w-4 text-gold-text" aria-hidden />Piani editoriali mensili</p>
      <p className="text-sm text-text-secondary">PED, versioni, feedback e brief stanno nella sezione Social. Li vede chi ha il cliente assegnato, admin e manager.</p>
      <Link href={`${socialHref}?vista=clienti&scheda=${clientId}`} className="inline-flex items-center gap-1.5 rounded-xl bg-gold px-4 py-2 text-sm font-bold text-on-gold">
        Apri i PED di questo cliente <ArrowUpRight className="h-4 w-4" aria-hidden />
      </Link>
    </div>
  )
}
