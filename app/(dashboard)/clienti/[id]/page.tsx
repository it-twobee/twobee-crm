import { createClient } from '@/lib/supabase/server'
import { getSessionProfile } from '@/lib/auth'
import { notFound } from 'next/navigation'
import { ClientPageClient } from '@/components/clients/ClientPageClient'
import { ClientEconomicsTab } from '@/components/clients/tabs/ClientEconomicsTab'
import ClientChainPanel from '@/components/clients/ClientChainPanel'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadChainSources, chainForClient, chainPaymentStatus } from '@/lib/client-chain-load'
import { romeToday } from '@/lib/lab-bank'
import ClientEconomicAlerts from '@/components/clients/ClientEconomicAlerts'
import { hasLabAccess } from '@/lib/lab-guard'
import { Suspense } from 'react'
import { kindFromClientType, rowToPlConfig, type PlConfig } from '@/lib/pl'
import { rfmRaw, type ClientInput, type ClientMonth } from '@/lib/client-economics'
import { loadClientInvoiceHistory } from '@/lib/client-invoice-history'
import { risksFor, type RiskResult, type RiskRows } from '@/lib/risk'
import type { SubItem } from '@/lib/subcontracts'
import { isAdminRole, isSuperAdminRaw } from '@/lib/permissions'
import type { CostActual } from '@/lib/costs'
import { supplierCosts } from '@/lib/project-supplier-costs'
import type { RevenueStream, Installment, Coverage } from '@/lib/revenue'
import type { Client, ClientContact, ClientKpi, Profile, ClientStakeholder, ClientInteraction } from '@/lib/types/database'
import { PROFILE_COLUMNS } from '@/lib/profile-columns'
import { SOCIAL_SERVICE_TYPE } from '@/lib/social'
import { INVOICE_COLUMNS, toInvoices } from '@/lib/invoices-load'
import { riscontri, storicoDaFatture } from '@/lib/client-storico'
import { grandezzeCliente } from '@/lib/client-grandezze'

export const revalidate = 0

interface Props {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string }>
}

export default async function ClientePage({ params, searchParams }: Props) {
  const { id } = await params
  const { tab } = await searchParams
  // Il profilo di chi guarda è già stato letto dal layout: qui si ricicla.
  const currentProfile = await getSessionProfile()
  const supabase = await createClient()

  const [
    { data: client },
    { data: contacts },
    { data: assignments },
    { data: stakeholders },
    { data: allProfiles },
    { data: kpis },
    { count: openTickets },
    { data: intData },
    { count: socialCount },
  ] = await Promise.all([
    supabase.from('clients').select('*').eq('id', id).single(),
    supabase.from('client_contacts').select('*').eq('client_id', id).order('is_primary', { ascending: false }),
    supabase.from('client_assignments').select('profile_id, profiles(*)').eq('client_id', id),
    supabase.from('client_stakeholders').select('*').eq('client_id', id).order('role'),
    supabase.from('profiles').select(PROFILE_COLUMNS).order('full_name'),
    supabase.from('client_kpis').select('*').eq('client_id', id).order('month', { ascending: false }),
    supabase.from('tickets').select('id', { count: 'exact', head: true }).eq('client_id', id).in('status', ['aperto','in_lavorazione']),
    // niente da aspettare: non dipende da nient'altro, va nella stessa ondata
    supabase.from('client_interactions')
      .select('*, conductor:profiles!client_interactions_conducted_by_fkey(id, full_name, avatar_url)')
      .eq('client_id', id).order('date', { ascending: false }),
    // §467 — la tab Social c'è solo dove c'è un progetto social
    supabase.from('projects').select('id', { count: 'exact', head: true })
      .eq('client_id', id).eq('service_type', SOCIAL_SERVICE_TYPE).is('deleted_at', null),
  ])

  if (!client) notFound()

  /* ── Economics: super admin e admin, e nessun altro ────────────────────────
     §194 — qui si scrive quanto vale un cliente e quanto se ne dà via. Il
     controllo passa da `isAdminRole` su `app_role`, che è l'unica fonte dei
     gruppi di ruolo: `role === 'admin'` è la mappatura grossolana per le RLS e
     ci fa cadere dentro chiunque sia stato promosso ad admin di ruolo, non solo
     i soci. Il gate vero è questo, e la pagina non monta nemmeno il componente. */
  const prof = currentProfile as { role?: string; app_role?: string; email?: string } | null
  const isAdmin = isAdminRole(prof?.app_role) || isSuperAdminRaw(prof?.email, prof?.app_role)
  // stato pagamenti dalle fatture vere, per chi vede i conti: la colonna dell'anagrafica è una parola scritta dal cron
  const labAccess = await hasLabAccess()
  let paymentStatus: 'pagato' | 'in_attesa' | 'scaduto' | undefined
  let chainSrc: Awaited<ReturnType<typeof loadChainSources>> | null = null
  if (labAccess) {
    const src = await loadChainSources(romeToday()).catch(() => null)
    chainSrc = src
    const chain = src && src.ok ? chainForClient(src, id) : null
    paymentStatus = (chain && chainPaymentStatus(chain)) ?? undefined
  }
  let economics: React.ReactNode = null
  // serve anche fuori dall'economics: l'intestazione dice da dove esce l'MRR
  let contractsCount: number | null = null
  // §176: il canone dell'intestazione è la somma dei contratti dei progetti,
  // non il residuo d'anagrafica — che non si scrive più da nessuna parte
  let mrrFromContracts: number | null = null
  // §178: senza rate né fatture emesse lo stato pagamenti non è
  // deducibile — e un avviso di scaduto manderebbe a cercare una fattura
  // che nessuno ha emesso
  let hasBilling = false
  // §178: quanti progetti determinano growth / digital / growth+digital
  let projectCount = 0
  /* §197: il rischio si calcola qui, dagli stessi dati che l'economics ha già
     caricato — storico dei mesi, contratti, rate. `clients.risk_score` è ferma
     a zero da quando la 146 ha droppato il motore, e non si legge più. */
  let risk: RiskResult | undefined
  let subItems: SubItem[] = []
  /* le righe di costo del mese sui lavori del cliente: dicono cosa è già
     atterrato nel conto economico, che è l'unica cosa che questa pagina non sa */
  let actuals: CostActual[] = []
  const month = `${new Date().toISOString().slice(0, 7)}-01`

  if (isAdmin) {
    const [{ data: projects }, { data: streams, error: streamErr }, { data: cfg }, { data: catalog }] =
      await Promise.all([
        supabase.from('projects').select('id, name, status, start_date, target_end_date')
          .eq('client_id', id).is('deleted_at', null).order('created_at', { ascending: false }),
        supabase.from('revenue_streams').select('*').eq('client_id', id),
        supabase.from('pl_config').select('*').eq('id', true).maybeSingle(),
        supabase.from('service_catalog')
          .select('id, service_type, service_subtype, label, standard_price, price_unit, area')
          .eq('is_active', true).order('area').order('sort_order'),
      ])

    projectCount = (projects ?? []).length

    /* §192 — i lavori affidati fuori sui progetti di questo cliente. Servono qui
       perché il margine è del cliente, anche se il subappalto sta sul progetto:
       senza, la scheda dice quanto paga e non quanto resta. */
    const projectIds = (projects ?? []).map((p: { id: string }) => p.id)
    const { data: subRows } = projectIds.length
      ? await supabase.from('cost_items')
          .select('id, label, supplier, amount, frequency, is_active, project_id, start_month, end_month')
          .in('project_id', projectIds)
      : { data: [] }
    subItems = (subRows ?? []).map((i: Record<string, unknown>) => ({
      id: String(i.id), label: String(i.label),
      supplier: (i.supplier as string) ?? null,
      amount: Number(i.amount ?? 0), frequency: String(i.frequency),
      is_active: i.is_active !== false,
      project_id: (i.project_id as string) ?? null,
      start_month: (i.start_month as string) ?? null,
      end_month: (i.end_month as string) ?? null,
    }))
    // consuntivo costi: n/d finché le fatture ricevute non si attribuiscono ai progetti (il vecchio conto economico non è più una fonte)
    const [{ data: supplierItems }, { data: receivedRows }] = await Promise.all([
      supabase.from('cost_items').select('id, project_id, supplier, is_active').not('project_id', 'is', null),
      supabase.from('invoices').select('id, number, issued_on, counterparty_name, taxable, sign, paid_on, excluded_reason')
        .eq('direction', 'ricevuta').gte('issued_on', month).lt('issued_on', `${new Date(new Date(month).setMonth(new Date(month).getMonth() + 1)).toISOString().slice(0, 7)}-01`),
    ])
    const received = ((receivedRows ?? []) as Record<string, unknown>[]).map(r => ({ id: String(r.id), number: String(r.number ?? ''), issuedOn: String(r.issued_on), counterparty: String(r.counterparty_name ?? ''), taxable: Number(r.taxable ?? 0), sign: (r.sign === -1 ? -1 : 1) as number, paidOn: (r.paid_on as string) ?? null, excluded: !!r.excluded_reason }))
    actuals = projectIds.flatMap(pid => supplierCosts(pid, month, received, (supplierItems ?? []) as { id: string; project_id: string | null; supplier: string | null; is_active: boolean }[]).actuals)

    // §170: le bozze sono quotazioni, non contratti: non contano nell'etichetta
    if (!streamErr) {
      const sold = (streams ?? []).filter((s: { status: string }) => s.status !== 'bozza')
      contractsCount = sold.length
      mrrFromContracts = sold
        .filter((s: { status: string; billing: string }) => s.status === 'attivo' && s.billing === 'recurring')
        .reduce((n: number, s: { amount: unknown }) => n + Number(s.amount ?? 0), 0)
    }
    const ids = (streams ?? []).map((s: { id: string }) => s.id)
    // rate, storico del cliente e base RFM non dipendono l'una dall'altra:
    // in serie erano tre round-trip, qui è uno
    const [{ data: inst }, storicoFatture, { data: allFattureRows }, { data: fattureRows }, { data: copRows }] = await Promise.all([
      ids.length
        ? supabase.from('revenue_installments').select('*').in('stream_id', ids)
        : Promise.resolve({ data: [] }),
      // il rischio dallo stesso storico delle fatture della lista clienti: le due schermate dicono lo stesso numero
      loadClientInvoiceHistory(new Date().toISOString().slice(0, 10)),
      // base dei quintili RFM: le fatture emesse di tutti i clienti
      supabase.from('invoices').select(INVOICE_COLUMNS).eq('direction', 'emessa').not('client_id', 'is', null),
      // §519 — lo storico si legge dalle fatture emesse e dagli incassi in banca
      supabase.from('invoices').select(INVOICE_COLUMNS).eq('client_id', id).eq('direction', 'emessa'),
      // §531 — quali progetti copre un accordo e con che quota: il margine di ogni progetto parte da qui
      ids.length ? supabase.from('revenue_stream_projects').select('stream_id, project_id, share_pct').in('stream_id', ids) : Promise.resolve({ data: [] }),
    ])

    const soldIds = new Set((streams ?? [])
      .filter((s: { status: string }) => s.status !== 'bozza')
      .map((s: { id: string }) => s.id))
    const oggiIso = new Date().toISOString().slice(0, 10)
    const fatture = toInvoices((fattureRows ?? []) as unknown as Record<string, unknown>[])
    /* l'incasso è quello del raccordo in banca (la stessa prova della catena e della Fatturazione):
       `paid_on` può restare vuoto su una fattura che il raccordo dà per incassata */
    const incassoDi = new Map<string, string>()
    const fuoriBanca = new Map<string, string>()
    if (chainSrc && chainSrc.ok) for (const f of fatture) {
      const p = chainSrc.proofs?.get(f.id)
      if (!p) continue
      if (p.state === 'coperta' && p.entries.length) incassoDi.set(f.id, p.entries.map(e => e.date).sort().at(-1)!)
      else if (p.state === 'pagata_esterna') fuoriBanca.set(f.id, p.mark?.source || 'fonte esterna')
      else if (p.state === 'importo_zero') incassoDi.set(f.id, f.issuedOn)
    }
    /* una fattura chiusa in banca o fuori banca (crediti d'imposta, compensazione) non è aperta, anche se `paid_on` è vuoto:
       storico e riscontri leggono questa copia, le grandezze distinguono ancora «incassata» da «chiusa fuori banca» */
    /* la data di una chiusura fuori banca è quella della cessione dei crediti, se registrata; altrimenti non la si inventa: mese di emissione */
    const cessioneDi = new Map<string, string>()
    if (fuoriBanca.size) {
      const { data: ces } = await createAdminClient().from('tax_credit_invoices').select('invoice_id, tax_credits(assigned_on)').in('invoice_id', Array.from(fuoriBanca.keys()))
      for (const r of (ces ?? []) as unknown as { invoice_id: string; tax_credits: { assigned_on: string } | { assigned_on: string }[] | null }[]) {
        const c = Array.isArray(r.tax_credits) ? r.tax_credits[0] : r.tax_credits
        if (c?.assigned_on) cessioneDi.set(r.invoice_id, c.assigned_on)
      }
    }
    const fattureChiuse = fatture.map(f => f.paidOn ? f : incassoDi.has(f.id) ? { ...f, paidOn: incassoDi.get(f.id)! } : fuoriBanca.has(f.id) ? { ...f, paidOn: cessioneDi.get(f.id) ?? f.issuedOn } : f)
    const mesiFatture = storicoDaFatture(fattureChiuse, oggiIso)
    const history = mesiFatture
    hasBilling = fatture.length > 0
      || (inst ?? []).some((i: { stream_id: string }) => soldIds.has(i.stream_id))
    const storico = {
      /* il fatturato è quello delle fatture emesse, mai del conto economico: quello è precedente
         alla catena accordo → fattura → banca, e un mese dove non c'è fattura è vuoto, non «dal conto economico» */
      fonte: 'fatture' as const,
      mesi: mesiFatture,
      riscontri: riscontri(fattureChiuse, [], oggiIso,
        ((streams ?? []) as { billing: string; status: string; start_date: string | null; end_date: string | null; invoice_every?: number | null }[]),
        ((inst ?? []) as { due_month: string; invoiced: boolean }[]).filter(r => !r.invoiced)),
    }

    /* §532 — contrattualizzato, fatturato e incassato: tre cose diverse, affiancate */
    const copertura: Coverage = new Map()
    for (const r of (copRows ?? []) as { stream_id: string; project_id: string }[]) copertura.set(r.stream_id, [...(copertura.get(r.stream_id) ?? []), r.project_id])
    const grandezze = grandezzeCliente((streams ?? []) as RevenueStream[], (inst ?? []) as Installment[], fatture, oggiIso, copertura, incassoDi, fuoriBanca)

    const config: PlConfig = rowToPlConfig(cfg as Record<string, unknown> | null)

    const input: ClientInput = {
      id, name: (client.display_name || client.company_name) as string,
      contract_start: client.contract_start, contract_end: client.contract_end,
      client_label: client.client_label, lost_at: client.lost_at ?? null,
      history,
      streams: (streams ?? []) as RevenueStream[],
      installments: (inst ?? []) as Installment[],
      projects: (projects ?? []) as ClientInput['projects'],
      lastInteraction: (intData ?? [])[0]?.date ?? null,
    }

    risk = risksFor({
      clients: [client as RiskRows['clients'][number]],
      streams: (streams ?? []) as RiskRows['streams'],
      installments: (inst ?? []) as RiskRows['installments'],
      history: storicoFatture.history,
    })[id]

    // RFM è relativo: serve la fotografia degli altri clienti per i quintili
    const fatturePerCliente = new Map<string, Record<string, unknown>[]>()
    for (const r of (allFattureRows ?? []) as unknown as Record<string, unknown>[]) {
      const cid = r.client_id as string
      fatturePerCliente.set(cid, [...(fatturePerCliente.get(cid) ?? []), r])
    }
    const perClient = new Map<string, ClientMonth[]>()
    for (const [cid, rows] of Array.from(fatturePerCliente.entries()))
      perClient.set(cid, storicoDaFatture(toInvoices(rows), oggiIso))
    const base = Array.from(perClient.entries()).map(([cid, hist]) =>
      rfmRaw({ ...input, id: cid, history: hist, lastInteraction: null }))

    economics = streamErr ? null : (
      <div className="space-y-4">
      <Suspense fallback={<p className="rounded-2xl border border-border bg-surface p-4 text-2xs text-text-tertiary" aria-busy="true">Leggo la catena del cliente…</p>}><ClientChainPanel clientId={client.id} /></Suspense>
      <ClientEconomicsTab
        client={input} base={base} config={config}
        kind={kindFromClientType(client.client_type)}
        catalog={(catalog ?? []) as never}
        basePath="/progetti"
        services={(catalog ?? []) as never}
        profiles={(allProfiles ?? []) as { id: string; full_name: string }[]}
        canEdit
        mrrStored={Number(client.mrr ?? 0)}
        mrrSource={client.mrr_source === 'contratti' ? 'contratti' : 'anagrafica'}
        paymentStatus={paymentStatus ?? String(client.payment_status ?? 'in_attesa')}
        subItems={subItems}
        actuals={actuals}
        month={month}
        storico={storico}
        grandezze={grandezze}
        copertura={(copRows ?? []) as { stream_id: string; project_id: string; share_pct: number | null }[]}
      />
      </div>
    )
  }

  const lab = !!economics && labAccess
  return (
    <ClientPageClient
      client={client as Client}
      contacts={(contacts ?? []) as ClientContact[]}
      kpis={(kpis ?? []) as ClientKpi[]}
      teamMembers={(assignments ?? []).map((a: { profiles: unknown }) => a.profiles).filter(Boolean) as Profile[]}
      stakeholders={(stakeholders ?? []) as ClientStakeholder[]}
      currentProfile={currentProfile as Profile}
      allProfiles={(allProfiles ?? []) as Profile[]}
      interactions={(intData ?? []) as ClientInteraction[]}
      openTickets={openTickets ?? 0}
      hasSocial={(socialCount ?? 0) > 0}
      initialTab={tab ? parseInt(tab) : undefined}
      economics={economics}
      paymentStatus={paymentStatus}
      economicAlerts={lab ? <Suspense fallback={null}><ClientEconomicAlerts clientId={client.id} /></Suspense> : undefined}
      contractsCount={contractsCount}
      mrrFromContracts={mrrFromContracts}
      hasBilling={hasBilling}
      typeCount={projectCount}
      risk={risk}
    />
  )
}
