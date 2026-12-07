/* Opportunità sui clienti, dai dati e non a sentimento (agente di /clienti).
   Ogni voce porta la **prova** (perché esiste) e un valore solo se si deduce da un numero scritto:
   dove manca si dice «n/d» e la voce va in coda, mai uno zero. */
import { countsInStats } from '@/lib/clients'

export type OClient = { id: string; name: string; label: string; paused_at: string | null; is_internal?: boolean | null; lost_at?: string | null; client_type?: string | null }
export type OStream = { id: string; client_id: string | null; label: string; project_id: string | null; status: string; billing: string; amount: number; end_date: string | null; kind: string | null }
export type OProject = { id: string; client_id: string | null; name: string; status: string }
export type OLink = { stream_id: string; project_id: string }

export type OpportunityKind = 'da_quotare' | 'rinnovo' | 'riattivare' | 'recupero_credito' | 'cross_sell'
export type Opportunity = {
  id: string; kind: OpportunityKind; clientId: string; client: string
  title: string; why: string
  /** valore annuo deducibile da un numero scritto, IVA esclusa; null = n/d */
  value: number | null; valueNote: string | null
  prompt: string
}

const SOGLIA_GIORNI = 20
const KIND_ORDER: Record<OpportunityKind, number> = { da_quotare: 0, recupero_credito: 1, rinnovo: 2, riattivare: 3, cross_sell: 4 }
const days = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000)
const eur = (n: number) => `${Math.round(n).toLocaleString('it-IT')} €`
const list = (xs: string[]) => xs.length <= 2 ? xs.join(' e ') : `${xs.slice(0, 2).join(', ')} e altri ${xs.length - 2}`

export function opportunities(i: { clients: OClient[]; streams: OStream[]; projects: OProject[]; links: OLink[]; invoices12: Record<string, number>; lastPayment?: Record<string, string>; openInvoices?: Record<string, { oldest: string; count: number; amount: number }>; today: string }): Opportunity[] {
  const out: Opportunity[] = []
  const ask = (c: string, t: string, why: string) =>
    `Approfondisci questa opportunità sul cliente ${c}: ${t}. Dati certi: ${why}. Usa gli strumenti per verificare la situazione (economics, progetti, task) e proponimi 2-3 mosse concrete con il perché. Non inventare numeri: dove manca un dato dillo.`

  for (const c of i.clients) {
    if (c.is_internal || (!countsInStats({ client_label: c.label, is_internal: c.is_internal, lost_at: c.lost_at } as never) && c.label !== 'pending')) continue
    const streams = i.streams.filter(s => s.client_id === c.id && s.status !== 'bozza')
    const projects = i.projects.filter(p => p.client_id === c.id)
    const push = (o: Omit<Opportunity, 'clientId' | 'client' | 'prompt' | 'id'>, key: string) =>
      out.push({ ...o, id: `${key}:${c.id}`, clientId: c.id, client: c.name, prompt: ask(c.name, o.title, o.why) })

    // 1 · lavoro in corso che nessun accordo paga
    if (c.label !== 'pending') {
      const covered = new Set<string>()
      for (const s of streams) { if (s.project_id) covered.add(s.project_id); for (const l of i.links) if (l.stream_id === s.id) covered.add(l.project_id) }
      const open = projects.filter(p => p.status === 'active' && !covered.has(p.id))
      if (open.length) push({ kind: 'da_quotare', title: `${open.length} ${open.length === 1 ? 'progetto attivo senza accordo' : 'progetti attivi senza accordo'}`,
        why: `${list(open.map(p => p.name))}: si lavora ma nessun accordo lo paga`, value: null, valueNote: null }, 'quotare')
    }

    // 2 · accordi ricorrenti attivi in scadenza (o già scaduti)
    for (const s of streams) {
      if (s.status !== 'attivo' || s.billing !== 'recurring' || !s.end_date) continue
      const left = days(i.today, s.end_date)
      if (left > 60) continue
      push({ kind: 'rinnovo', title: left < 0 ? `Accordo «${s.label}» scaduto da ${-left} giorni` : `Accordo «${s.label}» scade fra ${left} giorni`,
        why: `canone ${eur(s.amount)}/mese fino al ${s.end_date.slice(0, 10)}`, value: s.amount * 12, valueNote: 'canone × 12 se rinnovato' }, `rinnovo-${s.id}`)
    }

    /* 3 · recupero credito: i giorni si contano dall'emissione della fattura **più vecchia ancora non
       pagata** (nessun movimento in banca raccordato, nessuna nota di credito che la annulli). Oltre
       i 20 giorni, per un cliente stabile o in pending, è da recuperare. Un cliente senza fatture
       aperte non compare per questo: il pagamento ha chiuso la fattura. */
    const open = i.openInvoices?.[c.id]
    const aperta = open ? days(open.oldest, i.today) : null
    const recuperoCredito = (c.label === 'stabile' || c.label === 'pending') && open != null && aperta != null && aperta > SOGLIA_GIORNI
    if (recuperoCredito && open) {
      push({ kind: 'recupero_credito', title: `Fattura emessa da ${aperta} giorni senza pagamento: recupero credito`,
        why: `${open.count === 1 ? '1 fattura aperta' : `${open.count} fatture aperte`}, la più vecchia del ${open.oldest.slice(0, 10)}; ${eur(open.amount)} IVA esclusa da incassare`,
        value: open.amount, valueNote: 'credito aperto, IVA esclusa' }, 'recupero')
    }
    // pending: i giorni dall'ultimo pagamento incassato (movimento in banca raccordato)
    const lastPay = i.lastPayment?.[c.id]
    const since = lastPay ? days(lastPay, i.today) : null
    if (c.label === 'pending' && !recuperoCredito && (since == null || since > SOGLIA_GIORNI)) {
      const rec = streams.filter(s => s.billing === 'recurring').sort((a, b) => b.amount - a.amount)[0]
      const last12 = i.invoices12[c.id]
      const value = rec ? rec.amount * 12 : last12 > 0 ? last12 : null
      push({ kind: 'riattivare', title: since != null ? `Ultimo pagamento ${since} giorni fa: da riattivare` : 'In pending: da riattivare',
        why: rec ? `ultimo canone ${eur(rec.amount)}/mese («${rec.label}»)` : last12 > 0 ? `fatturato ultimi 12 mesi ${eur(last12)} IVA esclusa` : 'nessun canone né fatturato recente registrato',
        value, valueNote: rec ? 'canone × 12' : last12 > 0 ? 'fatturato ultimi 12 mesi' : null }, 'riattivare')
    }

    // 4 · cliente attivo che compra un'area sola
    if (['stabile', 'in_bilico'].includes(c.label) && streams.length) {
      const kinds = new Set(streams.map(s => s.kind).filter(Boolean))
      if (kinds.size === 1) {
        const have = Array.from(kinds)[0] as string, want = have === 'growth' ? 'digital' : 'growth'
        const last12 = i.invoices12[c.id]
        push({ kind: 'cross_sell', title: `Compra solo ${have === 'growth' ? 'Growth' : 'Digital'}: proponi ${want === 'digital' ? 'Digital' : 'Growth'}`,
          why: last12 > 0 ? `fatturato ultimi 12 mesi ${eur(last12)} IVA esclusa, tutto ${have}` : `tutti i suoi accordi sono ${have}`, value: null, valueNote: null }, 'cross')
      }
    }
  }
  // il lavoro che nessuno paga viene prima di tutto: è un buco di adesso, non un'occasione
  return out.sort((a, b) => (a.kind === 'da_quotare' ? 0 : 1) - (b.kind === 'da_quotare' ? 0 : 1) || (a.value == null ? 1 : 0) - (b.value == null ? 1 : 0) || (b.value ?? 0) - (a.value ?? 0) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.client.localeCompare(b.client))
}
