import Link from 'next/link'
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
function Coda({ titolo, lead, nota }: { titolo: string; lead: LeadOggi[]; nota: (l: LeadOggi) => string }) {
  return (
    <details className="group bg-surface border border-border rounded-2xl overflow-hidden open:col-span-full">
      <summary className="flex items-baseline gap-2 px-4 py-3 cursor-pointer select-none hover:bg-surface-hover">
        <span className="text-2xl font-bold text-text-primary tabular">{lead.length}</span>
        <span className="text-xs font-semibold text-text-secondary">{titolo}</span>
      </summary>
      {lead.length === 0 ? <p className="px-4 py-3 text-xs text-text-tertiary border-t border-border">Niente in attesa.</p> : (
        <ul className="divide-y divide-border border-t border-border max-h-80 overflow-y-auto">
          {lead.map(l => (
            <li key={l.id}>
              <Link href={`/vendite/pipeline?lead=${l.id}`} className="flex items-baseline gap-3 px-4 py-2.5 hover:bg-surface-hover">
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-sm font-semibold text-text-primary">{l.company_name || 'Senza nome'}</span>
                  <span className="block truncate text-xs text-text-secondary">{[l.contact_name, l.contact_phone].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="text-2xs text-text-tertiary whitespace-nowrap">{nota(l)}</span>
              </Link>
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
    <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
      <h1 className="text-2xl font-semibold text-text-primary">Dashboard</h1>

      {lead.length === 0 && (
        <p className="text-sm text-text-secondary bg-surface border border-border rounded-2xl px-4 py-3">
          Non hai ancora lead. Quando te ne viene assegnato uno compare qui.
        </p>
      )}

      <section aria-label="Da fare adesso" className="space-y-2">
        <h2 className="text-sm font-bold text-text-primary font-heading">Da fare adesso</h2>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 items-start">
          {PASSI.map(p => <Coda key={p} titolo={ETICHETTA_PASSO[p]} lead={flusso[p]} nota={l => giorno(l.created_at)} />)}
          <Coda titolo="Follow-up in scadenza" lead={followup} nota={l => giorno(l.next_followup_at, true)} />
          <Coda titolo={`Fermi da oltre ${FERMO_DOPO_GIORNI} giorni`} lead={fermi}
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
