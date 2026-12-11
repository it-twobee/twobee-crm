import { createClient } from '@/lib/supabase/server'
import { getSessionUser, getSessionProfile } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { ClientiList } from '@/components/clients/ClientiList'
import type { Client, Profile } from '@/lib/types/database'
import { SUPER_ADMIN_EMAILS } from '@/lib/permissions'
import { PROFILE_COLUMNS } from '@/lib/profile-columns'
import { monthKey } from '@/lib/pl'
import { risksFor, type RiskResult } from '@/lib/risk'
import { withDueRule, withRectifications, type Invoice } from '@/lib/invoices'
import { clientBilling } from '@/lib/client-billing'
import { loadClientInvoiceHistory } from '@/lib/client-invoice-history'
import { scadenzeMaturate } from '@/lib/client-chain'
import type { Installment, RevenueStream } from '@/lib/revenue'
import type { ClientEconomicsSummary } from '@/components/clients/ClientiList'
import { opportunities, type Opportunity } from '@/lib/opportunita'
import { createAdminClient } from '@/lib/supabase/admin'

export const revalidate = 30

export default async function ClientiPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const supabase = await createClient()

  const profile = await getSessionProfile()
  if (!profile) redirect('/login')

  const isAdminLevel = SUPER_ADMIN_EMAILS.includes(profile.email) || ['admin', 'manager'].includes(profile.app_role ?? '')

  let clients: Client[] = []

  if (isAdminLevel) {
    // Admin e manager vedono tutti i clienti
    const { data } = await supabase.from('clients').select('*').order('company_name')
    clients = (data ?? []) as Client[]
  } else {
    // Senior, junior, viewer: solo i clienti assegnati
    const { data: assignments } = await supabase
      .from('user_client_assignments')
      .select('client_id')
      .eq('user_id', user.id)
    const clientIds = (assignments ?? []).map((a: { client_id: string }) => a.client_id)
    if (clientIds.length > 0) {
      const { data } = await supabase.from('clients').select('*').in('id', clientIds).order('company_name')
      clients = (data ?? []) as Client[]
    }
  }


  /* §176/§177: la lista leggeva `clients.mrr`, che è un residuo d'anagrafica.
     Il canone di un cliente è la somma dei suoi contratti; i lavori a corpo
     sono un'altra cosa ancora e vanno visti a parte, non sommati al canone.
     Tutto calcolato qui, in due query, invece che riga per riga. */
  const eco: Record<string, ClientEconomicsSummary> = {}
  let risks: Record<string, RiskResult> = {}

  if (isAdminLevel && clients.length) {
    /* Le rate si filtrano per cliente attraversando il contratto, e le righe
       per il cliente: nessuna delle due ha bisogno di sapere prima gli id,
       quindi parte tutto insieme invece che in tre ondate.
       Le righe arrivano di **tutti** i mesi, non solo del corrente: il rischio
       si legge sullo storico — tre mesi contro tre, e da quanto un credito è
       scoperto — e su 41 righe filtrare qui costa meno di una query in più. */
    const [{ data: streams }, { data: inst }, storico, { data: invoiceRows }] = await Promise.all([
      supabase.from('revenue_streams').select('id, client_id, label, kind, amount, billing, status, project_id, end_date'),
      supabase.from('revenue_installments').select('stream_id, amount, paid, due_month'),
      loadClientInvoiceHistory(new Date().toISOString().slice(0, 10)),
      /* §326 — le fatture emesse, tutte. Lo scaduto di un cliente è cumulativo:
         una fattura di luglio è dovuta anche a settembre, e filtrarla per mese
         la farebbe sparire proprio dalla colonna che esiste per mostrarla.
         Le colonne, non `*`: qui l'XML non serve. */
      supabase.from('invoices')
        .select('id, direction, doc_type, number, issued_on, counterparty_name, counterparty_vat, '
          + 'client_id, taxable, vat_amount, total, sign, due_date, paid_on, excluded_reason, rectifies_id')
        .eq('direction', 'emessa'),
    ])

    type S = { id: string; client_id: string | null; amount: unknown; billing: string; status: string; end_date: string | null }
    type I = { stream_id: string; amount: unknown; paid: boolean; due_month: string }
    const byStream = new Map((streams ?? []).map((x: S) => [x.id, x]))
    const n = (v: unknown) => Number(v ?? 0)

    risks = risksFor({ clients, streams: (streams ?? []) as S[], installments: (inst ?? []) as I[], history: storico.history })

    /* §326 — lo stesso motore della Fatturazione (`lib/invoices.ts`), non una
       seconda somma scritta qui: se questa colonna dicesse un numero diverso
       dal «da incassare» di Fatturazione, una delle due pagine starebbe
       mentendo e non si saprebbe quale. `withRectifications` perché una fattura
       che una nota di credito ha annullato non è un credito da inseguire. */
    // §443 — le nostre senza scadenza scadono per regola (§177): lo stesso scaduto di Fatturazione
    const fatture: Invoice[] = withDueRule(withRectifications(
      ((invoiceRows ?? []) as unknown as Record<string, unknown>[]).map(r => ({
        id: String(r.id), direction: 'emessa' as const, docType: String(r.doc_type ?? 'TD01'),
        number: String(r.number ?? '—'), issuedOn: String(r.issued_on),
        counterpartyName: String(r.counterparty_name ?? ''),
        counterpartyVat: (r.counterparty_vat as string) ?? null,
        clientId: (r.client_id as string) ?? null,
        taxable: n(r.taxable), vatAmount: n(r.vat_amount), total: n(r.total),
        sign: r.sign === -1 ? -1 as const : 1 as const,
        dueDate: (r.due_date as string) ?? null, paidOn: (r.paid_on as string) ?? storico.closedOn[String(r.id)] ?? null,
        excludedReason: (r.excluded_reason as string) ?? null,
        rectifiesId: (r.rectifies_id as string) ?? null,
      }))))
    const today = new Date().toISOString().slice(0, 10)

    for (const c of clients) {
      const own = ((streams ?? []) as S[]).filter(x => x.client_id === c.id)
      const sold = own.filter(x => x.status !== 'bozza')
      const openInst = ((inst ?? []) as I[])
        .filter(i => !i.paid && byStream.get(i.stream_id)?.client_id === c.id)
      const ownFatture = fatture.filter(i => i.clientId === c.id)
      // §519 — le scadenze maturate dagli accordi e le fatture che le coprono, non le righe del conto economico
      const scoperte = scadenzeMaturate(sold as unknown as RevenueStream[], ((inst ?? []) as unknown as Installment[]).filter(i => byStream.get(i.stream_id)?.client_id === c.id),
        ownFatture.filter(i => i.sign > 0 && !i.excludedReason).map(i => ({ issuedOn: i.issuedOn, taxable: i.taxable })), today).senzaFattura
      const unpaid = openInst
      const ownInst = ((inst ?? []) as I[])
        .filter(i => byStream.get(i.stream_id)?.client_id === c.id)

      /* §326 — il ciclo di fatturazione: pagato / da emettere / non pagato, e
         lo scaduto cumulativo che la colonna Pagamenti mostra. */
      const fatt = clientBilling(
        ownFatture,
        scoperte.map(s => ({ clientId: c.id, month: s.month, amountNet: s.amount, invoiceId: null })),
        today)

      eco[c.id] = {
        billing: fatt,
        recurring: own.filter(x => x.status === 'attivo' && x.billing === 'recurring').reduce((t, x) => t + n(x.amount), 0),
        oneOff: sold.filter(x => x.billing === 'one_off').reduce((t, x) => t + n(x.amount), 0),
        // di quel lavoro a corpo, quanto deve ancora entrare
        oneOffOpen: openInst.reduce((t, i) => t + n(i.amount), 0),
        // §586 — un brand di un Cliente che ha un accordo non è «da quotare»: l'accordo copre anche i suoi progetti
        contracts: sold.length || (() => {
          const fratelli = new Set(clients.filter(f => f.account_id && f.account_id === c.account_id && f.id !== c.id).map(f => f.id))
          return ((streams ?? []) as S[]).filter(x => x.client_id && fratelli.has(x.client_id) && x.status !== 'bozza').length
        })(),
        quoted: sold.filter(x => x.billing === 'one_off').length,
        // §177: senza rate e senza righe di mese lo stato pagamenti non è
        // calcolabile — il valore in colonna è un residuo, e va detto
        hasBilling: storico.hasInvoices.has(c.id) || ownInst.length > 0,
        unpaidCount: unpaid.length,
        unpaidAmount: unpaid.reduce((t, i) => t + n(i.amount), 0),
        unpaidLabels: [],
      }
    }
  }

  /* Agente opportunità: dai dati dei clienti che si vedono, solo per chi legge i conti (i numeri non partono per gli altri) */
  let opportunita: Opportunity[] | undefined
  if (isAdminLevel && clients.length) {
    const ids = clients.map(c => c.id)
    const [{ data: prj }, { data: links }, { data: stm }, { data: inv }] = await Promise.all([
      supabase.from('projects').select('id, client_id, name, status').in('client_id', ids).is('deleted_at', null),
      supabase.from('revenue_stream_projects').select('stream_id, project_id'),
      supabase.from('revenue_streams').select('id, client_id, label, kind, amount, billing, status, project_id, end_date').in('client_id', ids),
      supabase.from('invoices').select('id, client_id, taxable, total, issued_on, paid_on, sign, excluded_reason, rectifies_id').eq('direction', 'emessa'),
    ])
    /* l'ultimo pagamento è il movimento in banca raccordato a una fattura del cliente; dove non c'è
       raccordo si ripiega sulla data d'incasso scritta sulla fattura. Le tabelle dei raccordi sono
       chiuse agli utenti: si leggono col service role, dentro questo gate (`isAdminLevel`). */
    const admin = createAdminClient()
    const [{ data: heads }, { data: items }, { data: direct }, { data: liberi }, { data: segni }] = await Promise.all([
      admin.from('bank_invoice_reconciliations').select('id').eq('status', 'active'),
      admin.from('bank_invoice_reconciliation_items').select('reconciliation_id, tx_id, invoice_id'),
      admin.from('bank_transactions').select('id, invoice_id').not('invoice_id', 'is', null),
      // incassi arrivati in banca e non ancora agganciati a nessuna fattura: servono a non gridare «recupero credito» su un pagamento già arrivato
      admin.from('bank_transactions').select('id, booked_on, amount').is('invoice_id', null).gt('amount', 0),
      // fatture chiuse fuori banca (cessione di crediti d'imposta, compensazione…): non sono un credito da recuperare
      admin.from('invoice_bank_marks').select('invoice_id').eq('status', 'pagata_esterna'),
    ])
    const attive = new Set((heads ?? []).map((h: { id: string }) => String(h.id)))
    const txOfInvoice = new Map<string, string[]>()
    for (const it of (items ?? []) as { reconciliation_id: string; tx_id: string; invoice_id: string }[]) {
      if (attive.has(String(it.reconciliation_id))) txOfInvoice.set(it.invoice_id, [...(txOfInvoice.get(it.invoice_id) ?? []), it.tx_id])
    }
    for (const d of (direct ?? []) as { id: string; invoice_id: string }[]) txOfInvoice.set(d.invoice_id, [...(txOfInvoice.get(d.invoice_id) ?? []), d.id])
    const txIds = Array.from(new Set(Array.from(txOfInvoice.values()).flat()))
    const dateOfTx = new Map<string, string>()
    for (let k = 0; k < txIds.length; k += 200) {
      const { data: tx } = await admin.from('bank_transactions').select('id, booked_on, amount').in('id', txIds.slice(k, k + 200))
      for (const t of (tx ?? []) as { id: string; booked_on: string | null; amount: unknown }[]) if (t.booked_on && Number(t.amount) > 0) dateOfTx.set(t.id, t.booked_on)
    }
    const chiuseFuoriBanca = new Set(((segni ?? []) as { invoice_id: string }[]).map(m => m.invoice_id))
    const legati = new Set(Array.from(txOfInvoice.values()).flat())
    const incassiLiberi = ((liberi ?? []) as { id: string; booked_on: string | null; amount: unknown }[])
      .filter(t => t.booked_on && !legati.has(t.id)).map(t => ({ id: t.id, date: t.booked_on as string, amount: Math.round(Number(t.amount) * 100) })).sort((a, b) => a.date.localeCompare(b.date))
    type IR = { id: string; client_id: string | null; taxable: unknown; total: unknown; issued_on: string; paid_on: string | null; sign: number; excluded_reason: string | null; rectifies_id: string | null }
    const righe = (inv ?? []) as IR[]
    const dal = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10)
    const stornato = new Map<string, number>()
    for (const r of righe) if (r.sign === -1 && !r.excluded_reason && r.rectifies_id) stornato.set(r.rectifies_id, (stornato.get(r.rectifies_id) ?? 0) + Number(r.taxable ?? 0))
    const lastPayment: Record<string, string> = {}
    const openInvoices: Record<string, { oldest: string; count: number; amount: number }> = {}
    const invoices12: Record<string, number> = {}
    const usati = new Set<string>()
    for (const r of righe.slice().sort((a, b) => a.issued_on.localeCompare(b.issued_on))) {
      if (!r.client_id || r.excluded_reason) continue
      if (r.issued_on >= dal) invoices12[r.client_id] = (invoices12[r.client_id] ?? 0) + Number(r.taxable ?? 0) * (r.sign === -1 ? -1 : 1)
      if (r.sign === -1) continue
      const date = (txOfInvoice.get(r.id) ?? []).map(t => dateOfTx.get(t)).filter(Boolean).sort().at(-1) ?? r.paid_on
      if (chiuseFuoriBanca.has(r.id)) continue
      if (date) { if (!lastPayment[r.client_id] || date > lastPayment[r.client_id]) lastPayment[r.client_id] = date; continue }
      const residuo = Number(r.taxable ?? 0) - (stornato.get(r.id) ?? 0)
      if (residuo <= 0.5) continue
      /* un incasso in banca con lo stesso importo lordo, dopo l'emissione e non agganciato a niente, è
         quasi certamente questa fattura: va raccordata (lo dice la catena), non recuperata. Ogni
         movimento copre una fattura sola. */
      const lordo = Math.round(Number(r.total ?? 0) * 100)
      const gia = incassiLiberi.find(t => !usati.has(t.id) && t.amount === lordo && t.date >= r.issued_on)
      if (gia) { usati.add(gia.id); if (!lastPayment[r.client_id] || gia.date > lastPayment[r.client_id]) lastPayment[r.client_id] = gia.date; continue }
      const cur = openInvoices[r.client_id]
      openInvoices[r.client_id] = { oldest: cur && cur.oldest < r.issued_on ? cur.oldest : r.issued_on, count: (cur?.count ?? 0) + 1, amount: Math.round(((cur?.amount ?? 0) + residuo) * 100) / 100 }
    }
    opportunita = opportunities({
      clients: clients.map(c => ({ id: c.id, name: c.display_name || c.company_name, label: c.client_label, paused_at: c.paused_at ?? null, is_internal: c.is_internal, lost_at: c.lost_at ?? null, client_type: c.client_type })),
      streams: ((stm ?? []) as { id: string; client_id: string | null; label: string; kind: string | null; amount: unknown; billing: string; status: string; project_id: string | null; end_date: string | null }[]).map(s => ({ ...s, amount: Number(s.amount ?? 0) })),
      projects: (prj ?? []) as { id: string; client_id: string | null; name: string; status: string }[],
      links: (links ?? []) as { stream_id: string; project_id: string }[],
      invoices12, lastPayment, openInvoices, today: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date()),
    })
  }

  return <ClientiList clients={clients} currentProfile={profile as Profile} economics={eco} risks={risks} opportunita={opportunita} />
}
