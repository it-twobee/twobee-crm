import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSalesAccess, leadDi, vedeTutto } from '@/lib/sales-guard'
import { createAdminClient } from '@/lib/supabase/admin'
import { leggiFasi } from '@/lib/sales-fasi'
import { codeOggi, FERMO_DOPO_GIORNI, type LeadOggi } from '@/lib/sales-oggi'
import { ETICHETTA_PASSO, PASSI, type VoceFlusso } from '@/lib/sales-flusso'
import { quandoContatto, titoloVoce, type Voce } from '@/lib/sales-timeline'

export const dynamic = 'force-dynamic'

const CAMPI = 'id,company_name,contact_name,contact_phone,stage,created_at,last_interaction_at,next_followup_at'
const PAGINA = 1000

function Coda({ titolo, vuoto, lead, nota }: {
  titolo: string; vuoto: string; lead: LeadOggi[]; nota?: (l: LeadOggi) => string
}) {
  return (
    <section className="bg-surface border border-border rounded-2xl overflow-hidden">
      <h2 className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border text-sm font-bold text-text-primary font-heading">
        {titolo}<span className="text-text-tertiary tabular">{lead.length}</span>
      </h2>
      {lead.length === 0 ? <p className="px-4 py-5 text-xs text-text-tertiary">{vuoto}</p> : (
        <ul className="divide-y divide-border max-h-80 overflow-y-auto">
          {lead.map(l => (
            <li key={l.id}>
              <Link href={`/vendite/pipeline?lead=${l.id}`} className="flex items-baseline gap-3 px-4 py-2.5 hover:bg-surface-hover">
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-sm font-semibold text-text-primary">{l.company_name || 'Senza nome'}</span>
                  <span className="block truncate text-xs text-text-secondary">{[l.contact_name, l.contact_phone].filter(Boolean).join(' · ')}</span>
                </span>
                {nota && <span className="text-2xs text-text-tertiary whitespace-nowrap">{nota(l)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const giorno = (iso: string | null, ora = false) => iso
  ? new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', ...(ora ? { hour: '2-digit', minute: '2-digit' } : {}), timeZone: 'Europe/Rome' })
  : ''

export default async function OggiPage() {
  const contesto = await getSalesAccess()
  if (!contesto) redirect('/vendite')
  const db = createAdminClient()
  const fasi = await leggiFasi()
  /* §430 — il service role legge tutto: il perimetro si taglia qui, sul server */
  const suoi = vedeTutto(contesto.access) ? null : await leadDi(contesto.actor)

  const lead: LeadOggi[] = []
  const voci = new Map<string, VoceFlusso[]>()
  for (let da = 0; ; da += PAGINA) {
    const { data, error } = await db.from('deals').select(CAMPI).order('id').range(da, da + PAGINA - 1)
    if (error) return <p role="alert" className="p-6 text-warning">Area commerciale non disponibile in questo momento.</p>
    lead.push(...((data ?? []) as unknown as LeadOggi[]).filter(l => !suoi || suoi.has(l.id)))
    if ((data ?? []).length < PAGINA) break
  }
  // un diario letto a metà farebbe richiamare chi è già stato chiamato: tutte le pagine, o niente
  for (let da = 0; ; da += PAGINA) {
    const { data, error } = await db.from('deal_activities').select('deal_id,type,stato,direction,occurred_at')
      .in('type', ['chiamata', 'contatto', 'email', 'whatsapp']).eq('stato', 'fatta').order('id').range(da, da + PAGINA - 1)
    if (error) return <p role="alert" className="p-6 text-warning">Il diario dei lead non si legge: riprova.</p>
    for (const v of (data ?? []) as (VoceFlusso & { deal_id: string })[]) voci.set(v.deal_id, [...(voci.get(v.deal_id) ?? []), v])
    if ((data ?? []).length < PAGINA) break
  }

  const { followup, flusso, fermi } = codeOggi(fasi, lead, voci, new Date())
  const nomeLead = new Map(lead.map(l => [l.id, l.company_name || 'Senza nome']))

  const movimentiQuery = db.from('deal_activities')
    .select('id,deal_id,type,outcome,direction,stato,occurred_at,has_time,created_by')
    .eq('stato', 'fatta').order('occurred_at', { ascending: false }).limit(15)
  const { data: movimenti } = await (suoi ? movimentiQuery.in('deal_id', Array.from(suoi)) : movimentiQuery)
  const ultimi = (movimenti ?? []) as unknown as (Voce & { deal_id: string; created_by: string | null })[]
  const autori = Array.from(new Set(ultimi.map(v => v.created_by).filter((x): x is string => !!x)))
  const { data: profili } = autori.length ? await db.from('profiles').select('id,full_name').in('id', autori) : { data: [] }
  const nomi = new Map((profili ?? []).map(p => [p.id as string, p.full_name as string]))

  const perFase = fasi.filter(f => f.ruolo !== 'vinto' && f.ruolo !== 'perso')
    .map(f => ({ ...f, n: lead.filter(l => l.stage === f.chiave).length })).filter(f => f.n > 0)

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
      <div>
        <h1 className="text-2xl font-semibold text-text-primary">Oggi</h1>
        <p className="text-sm text-text-secondary">Per ogni lead nuovo: chiamata, email di presentazione, WhatsApp. Poi si tiene aggiornata la pipeline.</p>
      </div>

      {lead.length === 0 && (
        <p className="text-sm text-text-secondary bg-surface border border-border rounded-2xl px-4 py-3">
          Non hai ancora lead. Quando te ne viene assegnato uno compare qui.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {PASSI.map((p, i) => (
          <Coda key={p} titolo={`${i + 1}. ${ETICHETTA_PASSO[p]}`} vuoto="Nessuno in attesa."
            lead={flusso[p]} nota={l => giorno(l.created_at)} />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Coda titolo="Follow-up di oggi e scaduti" vuoto="Niente in scadenza." lead={followup} nota={l => giorno(l.next_followup_at, true)} />
        <Coda titolo={`Fermi da più di ${FERMO_DOPO_GIORNI} giorni`} vuoto="Nessuna trattativa ferma." lead={fermi}
          nota={l => l.last_interaction_at ? giorno(l.last_interaction_at) : 'mai sentito'} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <section className="bg-surface border border-border rounded-2xl overflow-hidden">
          <h2 className="px-4 py-3 border-b border-border text-sm font-bold text-text-primary font-heading">Pipeline aperta</h2>
          <ul className="divide-y divide-border">
            {perFase.map(f => (
              <li key={f.chiave}>
                <Link href={`/vendite/pipeline?f.stage=${encodeURIComponent(f.chiave)}`} className="flex justify-between gap-3 px-4 py-2.5 text-sm hover:bg-surface-hover">
                  <span className="text-text-primary">{f.etichetta}</span><span className="tabular text-text-secondary">{f.n}</span>
                </Link>
              </li>
            ))}
            {!perFase.length && <li className="px-4 py-5 text-xs text-text-tertiary">Nessuna trattativa aperta.</li>}
          </ul>
        </section>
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
    </div>
  )
}
