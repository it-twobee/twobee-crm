import Link from 'next/link'
import { Activity, FolderKanban, LockKeyhole, ShieldCheck, GitBranch, History, KeyRound, Lightbulb, Megaphone, UserCog } from 'lucide-react'
import { SoloTu } from '@/components/shared/SoloTu'

type Voce = { href: string; icona: typeof Activity; titolo: string; testo: string; soloTu?: boolean }

const GRUPPI: { titolo: string; voci: Voce[] }[] = [
  { titolo: 'Accessi', voci: [
    { href: '/social?vista=clienti', icona: Megaphone, titolo: 'Accessi Social', testo: 'Account «solo Social», inviti e clienti assegnati' },
    { href: '/impostazioni/commerciale', icona: UserCog, titolo: 'Accessi Vendite', testo: 'Inviti «solo Commerciale» e chi lavora i lead' },
  ] },
  { titolo: 'Configurazione', voci: [
    { href: '/impostazioni/tracking', icona: KeyRound, titolo: 'Chiavi tracking', testo: 'Le chiavi dei servizi di tracciamento' },
    { href: '/impostazioni/commerciale', icona: GitBranch, titolo: 'Fasi del commerciale', testo: 'Fasi, motivi del perso, campi e messaggi' },
    { href: '/impostazioni/catalogo', icona: FolderKanban, titolo: 'Catalogo servizi', testo: 'I servizi e i modelli da cui nascono i progetti', soloTu: true },
    { href: '/impostazioni/privacy', icona: ShieldCheck, titolo: 'Privacy e consensi', testo: 'Genera e pubblica l’informativa: tutti la accettano all’accesso', soloTu: true },
    { href: '/impostazioni/sicurezza', icona: LockKeyhole, titolo: 'Sicurezza dell’accesso', testo: 'Il codice a due passaggi: a chi chiederlo, e chi lo ha attivo', soloTu: true },
    { href: '/feedback', icona: Lightbulb, titolo: 'Feedback e IT Manager', testo: 'Chi riceve i feedback e li trasforma in task' },
  ] },
  { titolo: 'Controllo', voci: [
    { href: '/impostazioni/cronologia', icona: History, titolo: 'Cronologia', testo: 'Chi ha cambiato cosa, e come ripristinarlo' },
    { href: '/impostazioni/utilizzo', icona: Activity, titolo: 'Utilizzo', testo: 'Chi usa il tool, quanto e da quando manca', soloTu: true },
  ] },
]

/** §522 — la porta unica: tutto ciò che si configura sta qui, o è a un click da qui */
export function HubImpostazioni({ superAdmin }: { superAdmin: boolean }) {
  return (
    <nav aria-label="Configurazione" className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
      {GRUPPI.map(g => {
        const voci = g.voci.filter(v => !v.soloTu || superAdmin)
        if (!voci.length) return null
        return (
          <section key={g.titolo} className="space-y-1.5">
            <h2 className="px-1 text-2xs font-semibold uppercase tracking-[0.12em] text-text-tertiary">{g.titolo}</h2>
            {voci.map(v => (
              <Link key={v.href + v.titolo} href={v.href}
                className="flex items-start gap-3 rounded-xl border border-border bg-surface px-3 py-2.5 transition-colors hover:bg-surface-hover">
                <v.icona className="mt-0.5 h-4 w-4 shrink-0 text-gold-text" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-text-primary">{v.titolo}{v.soloTu && <SoloTu className="h-3 w-3" />}</span>
                  <span className="block text-2xs text-text-secondary">{v.testo}</span>
                </span>
              </Link>
            ))}
          </section>
        )
      })}
    </nav>
  )
}
