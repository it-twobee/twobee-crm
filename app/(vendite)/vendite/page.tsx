import Link from 'next/link'
import { ArrowUpRight, BookOpen, KanbanSquare, MessageCircleQuestion, Phone } from 'lucide-react'
import { redirect } from 'next/navigation'
import { getSalesAccess, leadDi, vedeTutto } from '@/lib/sales-guard'
import { createAdminClient } from '@/lib/supabase/admin'
import { leggiCampi, leggiFasi, leggiMotiviPerso, leggiScelte } from '@/lib/sales-fasi'
import { DashboardVendite, type LeadAnalisi } from '@/components/vendite/DashboardVendite'
import type { VoceDash } from '@/lib/sales-dashboard'
import { codeOggi, FERMO_DOPO_GIORNI, type LeadOggi } from '@/lib/sales-oggi'
import { ETICHETTA_PASSO, PASSI, type VoceFlusso } from '@/lib/sales-flusso'
import { quandoContatto, titoloVoce, type Voce } from '@/lib/sales-timeline'

export const dynamic = 'force-dynamic'

const CAMPI = 'id,company_name,contact_name,contact_phone,stage,created_at,last_interaction_at,next_followup_at,closed_at,source,lead_origine,qualifica'
const PAGINA = 1000

/* una coda chiusa è un numero; aperta, la lista di chi chiamare */
function Coda({ titolo, lead, nota, attenzione = false }: { titolo: string; lead: LeadOggi[]; nota: (l: LeadOggi) => string; attenzione?: boolean }) {
  return (
    <details className="group bg-surface border border-border rounded-2xl overflow-hidden open:col-span-full">
      <summary className="flex min-h-14 items-center gap-2 px-4 py-3 cursor-pointer select-none hover:bg-surface-hover active:bg-surface-active list-none [&::-webkit-details-marker]:hidden">
        <span className={`text-2xl font-bold tabular ${attenzione && lead.length > 0 ? 'text-warning' : 'text-text-primary'}`}>{lead.length}</span>
        <span className="min-w-0 text-xs font-semibold leading-tight text-text-secondary">{titolo}</span>
      </summary>
      {lead.length === 0 ? <p className="px-4 py-3 text-xs text-text-tertiary border-t border-border">Niente in attesa.</p> : (
        <ul className="divide-y divide-border border-t border-border max-h-80 overflow-y-auto">
          {lead.map(l => (
            <li key={l.id} className="flex items-stretch">
              <Link href={`/vendite/pipeline?lead=${l.id}`} className="flex min-h-14 flex-1 min-w-0 items-center gap-3 px-4 py-2.5 hover:bg-surface-hover active:bg-surface-active">
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-sm font-semibold text-text-primary">{l.company_name || 'Senza nome'}</span>
                  <span className="block truncate text-xs text-text-secondary">{[l.contact_name, l.contact_phone].filter(Boolean).join(' · ') || 'Nessun recapito'}</span>
                </span>
                <span className="text-2xs text-text-tertiary whitespace-nowrap">{nota(l)}</span>
              </Link>
              {l.contact_phone && (
                <a href={`tel:${String(l.contact_phone).replace(/[^\d+]/g, '')}`} aria-label={`Chiama ${l.company_name || 'il lead'}`}
                  className="flex w-14 shrink-0 items-center justify-center border-l border-border text-gold-text hover:bg-surface-hover active:bg-surface-active">
                  <Phone className="h-5 w-5" aria-hidden />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

const giorno = (iso: string | null, ora = false) => iso
  ? new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', ...(ora ? { hour: '2-digit', minute: '2-digit' } : {}), timeZone: 'Europe/Rome' })
  : ''

export default async function DashboardPage() {
  const contesto = await getSalesAccess()
  if (!contesto) redirect('/vendite')
  const db = createAdminClient()
  const fasi = await leggiFasi()
  /* §430 — il service role legge tutto: il perimetro si taglia qui, sul server */
  const suoi = vedeTutto(contesto.access) ? null : await leadDi(contesto.actor)

  const lead: (LeadOggi & LeadAnalisi)[] = []
  const voci = new Map<string, VoceFlusso[]>()
  const diario: VoceDash[] = []
  const visibili = new Set<string>()
  for (let da = 0; ; da += PAGINA) {
    const { data, error } = await db.from('deals').select(CAMPI).order('id').range(da, da + PAGINA - 1)
    if (error) return <p role="alert" className="p-6 text-warning">Area commerciale non disponibile in questo momento.</p>
    lead.push(...((data ?? []) as unknown as (LeadOggi & LeadAnalisi)[]).filter(l => !suoi || suoi.has(l.id)))
    if ((data ?? []).length < PAGINA) break
  }
  lead.forEach(l => visibili.add(l.id))
  // un diario letto a metà farebbe richiamare chi è già stato chiamato: tutte le pagine, o niente
  for (let da = 0; ; da += PAGINA) {
    const { data, error } = await db.from('deal_activities').select('deal_id,type,stato,direction,occurred_at,has_time,created_by')
      .in('type', ['chiamata', 'contatto', 'email', 'whatsapp', 'meeting']).eq('stato', 'fatta').order('id').range(da, da + PAGINA - 1)
    if (error) return <p role="alert" className="p-6 text-warning">Il diario dei lead non si legge: riprova.</p>
    for (const v of (data ?? []) as VoceDash[]) {
      if (!visibili.has(v.deal_id)) continue
      diario.push(v)
      voci.set(v.deal_id, [...(voci.get(v.deal_id) ?? []), v])
    }
    if ((data ?? []).length < PAGINA) break
  }

  const { followup, flusso, fermi } = codeOggi(fasi, lead, voci, new Date())
  const nomeLead = new Map(lead.map(l => [l.id, l.company_name || 'Senza nome']))

  const movimentiQuery = db.from('deal_activities')
    .select('id,deal_id,type,outcome,direction,stato,occurred_at,has_time,created_by')
    .eq('stato', 'fatta').order('occurred_at', { ascending: false }).limit(15)
  const { data: movimenti } = await (suoi ? movimentiQuery.in('deal_id', Array.from(suoi)) : movimentiQuery)
  const ultimi = (movimenti ?? []) as unknown as (Voce & { deal_id: string; created_by: string | null })[]
  const { data: legami, error: eOwner } = await db.from('deal_owners').select('deal_id,profile_id')
  if (eOwner) return <p role="alert" className="p-6 text-warning">Gli owner dei lead non si leggono: riprova.</p>
  const owners = new Map<string, string[]>()
  for (const l of (legami ?? []) as { deal_id: string; profile_id: string }[]) owners.set(l.deal_id, [...(owners.get(l.deal_id) ?? []), l.profile_id])
  const persone = Array.from(new Set([
    ...[...ultimi, ...diario].map(v => v.created_by),
    ...lead.flatMap(l => owners.get(l.id) ?? []),
  ].filter((x): x is string => !!x)))
  const { data: profili } = persone.length ? await db.from('profiles').select('id,full_name').in('id', persone) : { data: [] }
  const nomi = new Map((profili ?? []).map(p => [p.id as string, (p.full_name as string | null) ?? 'Senza nome']))
  const [motivi, scelte, campi] = await Promise.all([leggiMotiviPerso(), leggiScelte(), leggiCampi()])
  const adesso = new Date().toISOString()

  return (
    <div className="p-3 sm:p-6 space-y-5 sm:space-y-6 max-w-6xl mx-auto">
      <header className="space-y-4">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary font-heading">Dashboard</h1>
          <p className="mt-1 text-sm text-text-secondary">Chi chiamare oggi e come sta andando il lavoro commerciale.</p>
        </div>
        <nav aria-label="Scorciatoie" className="hidden gap-3 sm:grid sm:grid-cols-3">
          {([
            ['/vendite/pipeline', 'Pipeline', 'Tutti i lead, con le fasi e le schede', KanbanSquare],
            ['/vendite/obiezioni', 'Domande e obiezioni', 'Cosa chiedere e come rispondere a un no', MessageCircleQuestion],
            ['/vendite/know-how', 'Know-how TwoBee', 'Cosa facciamo, spiegato da zero', BookOpen],
          ] as const).map(([href, nome, nota, Icona]) => (
            <Link key={href} href={href} className="group flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-hover">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold-dim text-gold-text"><Icona className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-text-primary">{nome}</span><span className="block truncate text-2xs text-text-secondary">{nota}</span></span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-text-tertiary transition-colors group-hover:text-text-primary" aria-hidden />
            </Link>
          ))}
        </nav>
      </header>

      {lead.length === 0 && (
        <p className="text-sm text-text-secondary bg-surface border border-border rounded-2xl px-4 py-3">
          Non hai ancora lead. Quando te ne viene assegnato uno compare qui.
        </p>
      )}

      <section aria-label="Da fare adesso" className="space-y-2">
        <div>
          <h2 className="text-sm font-bold text-text-primary font-heading">Da fare adesso</h2>
          <p className="text-2xs text-text-tertiary">Apri una colonna per vedere chi è. In giallo, quello che aspetta da troppo.</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-3 items-start">
          {PASSI.map(p => <Coda key={p} titolo={ETICHETTA_PASSO[p]} lead={flusso[p]} nota={l => giorno(l.created_at)} />)}
          <Coda titolo="Follow-up in scadenza" lead={followup} nota={l => giorno(l.next_followup_at, true)} attenzione />
          <Coda titolo={`Fermi da oltre ${FERMO_DOPO_GIORNI} giorni`} lead={fermi} attenzione
            nota={l => l.last_interaction_at ? giorno(l.last_interaction_at) : 'mai sentito'} />
        </div>
      </section>

      <DashboardVendite adesso={adesso} voci={diario} nomi={Array.from(nomi)}
        fasi={{ fasi, motivi, scelte, campi }}
        lead={lead.map(l => ({
          id: l.id, stage: l.stage ?? '', source: l.source, created_at: l.created_at, closed_at: l.closed_at,
          lead_origine: l.lead_origine, qualifica: l.qualifica, owners: owners.get(l.id) ?? [],
        }))} />

      <section className="bg-surface border border-border rounded-2xl overflow-hidden">
        <h2 className="px-4 py-3 border-b border-border text-sm font-bold text-text-primary font-heading">Ultimi movimenti</h2>
        <ul className="divide-y divide-border">
          {ultimi.map(v => (
            <li key={v.id}>
              <Link href={`/vendite/pipeline?lead=${v.deal_id}`} className="block px-4 py-2.5 hover:bg-surface-hover">
                <span className="block truncate text-sm text-text-primary">{nomeLead.get(v.deal_id) ?? 'Lead'} · {titoloVoce(v)}</span>
                <span className="block text-2xs text-text-tertiary">
                  {quandoContatto(v.occurred_at, v.has_time, Date.now())}{v.created_by && nomi.get(v.created_by) ? ` · ${nomi.get(v.created_by)}` : ''}
                </span>
              </Link>
            </li>
          ))}
          {!ultimi.length && <li className="px-4 py-5 text-xs text-text-tertiary">Ancora nessuna attività registrata.</li>}
        </ul>
      </section>
    </div>
  )
}
