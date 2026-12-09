import { labViewGroup, labViewItem } from '@/components/lab/labViewStyles'
import LabPageHeader from '@/components/lab/LabPageHeader'
import { LabRecordScope } from '@/components/lab/LabJourney'
import LabSectionGuide from '@/components/lab/LabSectionGuide'
import { LabReturnFields } from '@/components/lab/LabJourney'
import LabChart from '@/components/lab/LabChart'
import { chartValue } from '@/lib/lab-chart'
import LabSourceActions from '@/components/lab/LabSourceActions'
import LabMonthPicker from '@/components/lab/LabMonthPicker'
import Link from '@/components/lab/LabLink'
import { requireLabAdmin } from '@/lib/lab-guard'
import { loadLabResources } from '@/lib/lab-resources-load'
import { resourceCost, resourceGroup, salaryEvidence, resourceF24, type ResourceRow, type ResourceTx } from '@/lib/lab-resources'
import { knownAmount } from '@/lib/lab-deals'
import { labMonth, romeToday } from '@/lib/lab-bank'
import { monthLabel } from '@/lib/pl'
import { nextMonth20 } from '@/lib/cash-calendar'
import { CONTRACTS } from '@/lib/payroll'
import LabChecksPanel from '@/components/lab/LabChecksPanel'
import LabDownloadBar from '@/components/lab/LabDownloadBar'
import LabResourcesAnalytics, { AREAS, type AnalyticsArea } from '@/components/lab/LabResourcesAnalytics'
import { extras, externalRows, internalRows, personTaxes, taxMonths } from '@/lib/lab-resources-analytics'
import { resourceChecks } from '@/lib/lab-resources-audit'
import { externalInvoiceDocs, f24Docs, parseArchiveFilter, payslipDocs } from '@/lib/lab-resources-archive'
import { eur2 } from '@/lib/money'
import LabRisorseInBreve from '@/components/lab/LabRisorseInBreve'
import LabSchedaRisorsa from '@/components/lab/LabSchedaRisorsa'
import LabF24Scheda from '@/components/lab/LabF24Scheda'
import LabRecap from '@/components/lab/LabRecap'
import LabAggiungiRiepilogo from '@/components/lab/LabAggiungiRiepilogo'
import { schedaRisorsa } from '@/lib/lab-risorse-scheda'
import { saldoAssenze } from '@/lib/lab-assenze'
import { f24Vista } from '@/lib/lab-f24-vista'
import { ivaRiepilogo } from '@/lib/lab-iva-riepilogo'
import { azioniRisorse } from '@/lib/lab-risorse-azioni'
import { recapEsterni, recapInterni, recapTasse } from '@/lib/lab-recap'
import { vatQuarters } from '@/lib/lab-resources-analytics'

export const dynamic = 'force-dynamic'
const money = (value: unknown) => { const n = knownAmount(value); return n == null ? 'n/d' : eur2(n) }
const download = (id: unknown, kind: string) => `/api/economics/risorse/documenti/${encodeURIComponent(String(id))}?tipo=${kind}`

export default async function LabResourcesPage({ searchParams }: { searchParams: { m?: string; tipo?: string; q?: string; vista?: string; persona?: string; f24?: string; ordina?: string; ordine?: string; stato?: string; anno?: string; mesi?: string; area?: string } }) {
  await requireLabAdmin()
  const today = romeToday()
  const month = labMonth(searchParams.m, today)
  const due = nextMonth20(month)
  const group = ['dipendenti', 'professionisti'].includes(searchParams.tipo ?? '') ? searchParams.tipo! : ''
  const query = (searchParams.q ?? '').trim().slice(0, 200)
  const view = searchParams.f24 ? 'versamenti' : searchParams.persona ? 'risorse' : searchParams.vista === 'versamenti' ? 'versamenti' : searchParams.vista === 'analytics' ? 'analytics' : 'risorse'
  const area: AnalyticsArea = (Object.keys(AREAS) as AnalyticsArea[]).find(a => a === searchParams.area) ?? 'interni'
  const sortKey = (searchParams.ordina ?? '').slice(0, 30), desc = searchParams.ordine === 'desc'
  const stato = searchParams.stato === 'pagato' || searchParams.stato === 'da_pagare' ? searchParams.stato : ''
  const anno = /^\d{4}$/.test(searchParams.anno ?? '') ? searchParams.anno! : ''
  const allMonths = searchParams.mesi === 'tutti'
  const extra: Record<string, string> = Object.fromEntries(Object.entries({ ordina: sortKey, ordine: desc ? 'desc' : '', stato, anno, mesi: allMonths ? 'tutti' : '', area: view === 'analytics' ? area : '' }).filter(([, v]) => v))
  const href = (m: string, tipo = group, vista = view) => {
    const params = new URLSearchParams({ m, tipo, vista, q: query, ...extra })
    if (vista === 'risorse' && searchParams.persona) params.set('persona', searchParams.persona)
    if (vista === 'versamenti' && searchParams.f24) params.set('f24', searchParams.f24)
    return `/economics/risorse?${params}`
  }
  const data = await loadLabResources(today)
  return <div className="min-h-full min-w-0 break-words max-w-7xl mx-auto px-4 py-4 sm:px-6 space-y-4">
    <LabPageHeader section="risorse" title="Risorse & tasse"><p className="text-sm text-text-secondary">Per questo mese: costo, documenti e pagamenti, senza confonderli.</p><p className="text-2xs text-text-tertiary mt-1">Sola lettura · dati riservati · ogni numero si riscontra col documento e si scarica · in verifica</p></LabPageHeader>
    {data.ok && <LabSectionGuide section="risorse" />}
    <LabMonthPicker month={month} action="/economics/risorse" parameters={{ tipo: group, vista: view, q: query, ...extra, ...(searchParams.persona && view === 'risorse' ? { persona: searchParams.persona } : {}), ...(searchParams.f24 && view === 'versamenti' ? { f24: searchParams.f24 } : {}) }} label="Mese di competenza" />
    <nav aria-label="Area risorse e tasse" className={labViewGroup}>
      {(['risorse', 'versamenti', 'analytics'] as const).map(v => <Link key={v} href={`/economics/risorse?${new URLSearchParams({ m: month, tipo: group, vista: v, q: query })}`} aria-current={view === v ? 'page' : undefined} className={labViewItem}>{v === 'risorse' ? 'Risorse' : v === 'versamenti' ? 'F24 e versamenti' : 'Analytics'}</Link>)}
      <Link href="/economics/iva" className={labViewItem}>IVA</Link>
      <Link href="/economics/crediti-imposta" className={labViewItem}>Crediti d’imposta</Link>
    </nav>
    {!data.ok ? <p role="alert" className="rounded-xl bg-warning-dim p-4 text-sm text-warning">{data.message}</p> : (() => {
      const personRows = data.people.filter(p => searchParams.persona ? p.id === searchParams.persona : (!group || resourceGroup(p.contract_kind) === group)
        && (!query || String(p.full_name ?? '').toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it'))))
        .map(person => ({ person, cost: resourceCost(person, data.slips, data.collab, data.invoices, data.params, month),
          salary: salaryEvidence(person, data.people, data.pdfs, data.slips, data.salaryLinks, data.txs, data.allocations, month, today) }))
      const ordered = view === 'risorse' && (sortKey === 'nome' || sortKey === 'costo') ? [...personRows].sort((a, b) => (desc ? -1 : 1) * (sortKey === 'nome' ? String(a.person.full_name ?? '').localeCompare(String(b.person.full_name ?? ''), 'it') : (a.cost.value ?? -Infinity) - (b.cost.value ?? -Infinity))) : personRows
      const audit = resourceChecks({ people: data.people, params: data.params, slips: data.slips, hrInvoices: data.collab, pdfs: data.pdfs, originals: data.originals, f24: data.f24, f24Lines: data.f24Lines, hrF24: data.hrF24, allocations: data.allocations, txs: data.txs, invoices: data.invoices, paidByInvoice: data.paidByInvoice, today })
      const archiveInput = { people: data.people, slips: data.slips, hrInvoices: data.collab, pdfs: data.pdfs, originals: data.originals, f24: data.f24, f24Lines: data.f24Lines, invoices: data.invoices, paidByInvoice: data.paidByInvoice }
      const dlParams = (v: typeof view) => ({ tipo: group, q: query, ...(v === 'risorse' && !allMonths ? { m: month } : { mesi: 'tutti' }), ...(anno && (v !== 'risorse' || allMonths) ? { anno } : {}), ...(stato ? { stato } : {}), ordina: v === 'risorse' ? (sortKey === 'nome' ? 'persona' : sortKey === 'costo' ? 'importo' : 'periodo') : (['periodo', 'persona', 'importo'].includes(sortKey) ? sortKey : sortKey === 'importo' ? 'importo' : 'periodo'), ...(desc ? { ordine: 'desc' } : {}), ...(v === 'analytics' ? { anno: anno || today.slice(0, 4) } : {}) })
      const filt = (v: typeof view) => parseArchiveFilter(new URLSearchParams(dlParams(v)))
      const resDocs = view === 'risorse' ? [...payslipDocs(archiveInput, filt('risorse')), ...externalInvoiceDocs(archiveInput, filt('risorse'))] : []
      const f24Count = view === 'versamenti' ? f24Docs(archiveInput, filt('versamenti')).length : 0
      const analyticsHref = (patch: Record<string, string>) => `/economics/risorse?${new URLSearchParams(Object.fromEntries(Object.entries({ m: month, tipo: group, vista: 'analytics', q: query, ...extra, ...patch }).filter(([, v]) => v)))}`
      const knownCosts = personRows.filter(p => p.cost.value != null)
      const cost = knownCosts.length ? knownCosts.reduce((n, p) => n + Math.round(p.cost.value! * 100), 0) / 100 : null
      const paymentLink = (tx: ResourceTx) => `/economics/banca?m=${tx.date.slice(0, 7)}-01&conto=${encodeURIComponent(tx.accountId)}&movimento=${encodeURIComponent(tx.id)}#movimento-${encodeURIComponent(tx.id)}`
      const originalLinks = (records: ResourceRow[], kind: string) => <ul className="space-y-1">{records.map(doc => <li key={String(doc.id)}>{doc.has_file
        ? <a className="text-gold-text underline" href={download(doc.id, kind)}>Scarica {String(doc.file_name ?? doc.filename ?? 'documento')}</a>
        : <span>Documento registrato, file da acquisire: {String(doc.file_name ?? doc.filename ?? 'documento')}</span>}</li>)}</ul>
      const linkedModels = data.f24.filter(doc => data.f24Lines.some(line => line.doc_id === doc.id && ['ritenute', 'inps', 'inail', 'credito'].includes(String(line.kind))
        && (String(line.period ?? '').slice(0, 7) === month.slice(0, 7) || data.hrF24.some(f => f.id === line.hr_f24_id && f.month === month))))
      const viste = data.f24.map(head => f24Vista(head, data.f24Lines, data.allocations, data.txs, today))
      const iva = ivaRiepilogo(vatQuarters(data.invoices, data.f24, data.f24Lines, today), today)
      const monthEnd = `${month.slice(0, 7)}-31`
      const senzaCedolino = data.people.filter(p => resourceGroup(p.contract_kind) === 'dipendenti' && p.is_active !== false && p.status !== 'cessata'
        && String(p.hired_on ?? p.start_date ?? '0000') <= monthEnd && (!p.end_date || String(p.end_date).slice(0, 7) >= month.slice(0, 7))
        && !data.slips.some(sl => sl.person_id === p.id && String(sl.month).slice(0, 7) === month.slice(0, 7))).map(p => String(p.full_name ?? 'Risorsa'))
      const azioni = azioniRisorse({ f24: viste, iva, senzaCedolino, mese: month })
      return <>
        {(searchParams.persona || searchParams.f24) && <p className="rounded-xl border border-border bg-surface p-3 text-sm text-text-secondary">{searchParams.f24 ? 'Modello aperto dal collegamento.' : 'Risorsa aperta dal collegamento: i valori riguardano la persona selezionata.'} <Link className="text-gold-text underline" href={`/economics/risorse?m=${month}&vista=${view}`}>Mostra {view === 'versamenti' ? 'tutti i modelli' : 'tutte le risorse'}</Link></p>}
        <span id="sintesi" className="block scroll-mt-6" />
        <aside className="bg-surface border border-border rounded-xl p-4 text-sm text-text-secondary space-y-2">
          <p>Competenza: {monthLabel(month)}. Obiettivo di pagamento delle risorse: entro il <strong className="text-text-primary">{due}</strong>. È il termine operativo concordato; le scadenze fiscali restano quelle dei modelli.</p>
          <p>Netto concordato, netto da registro cedolini e quota bancaria sono tre riscontri distinti. L’F24 aggregato non prova da solo il costo individuale. Un importo mancante resta n/d.</p>
        </aside>
        <LabRisorseInBreve mese={monthLabel(month)} azioni={azioni} />
        {view === 'risorse' ? <>
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[['Risorse nella selezione', String(personRows.length)], ['Costo noto dai registri', money(cost)], ['Residuo da pagare certificato', 'n/d']].map(([label, value]) => <div key={label} className="bg-surface border border-border rounded-xl p-4"><dt className="text-2xs text-text-secondary">{label}</dt><dd className="text-xl font-semibold text-text-primary tabular-nums">{value}</dd></div>)}
          </dl>
          <p className="text-2xs text-text-secondary">Costo noto per {knownCosts.length} di {personRows.length} risorse: {knownCosts.length !== personRows.length ? 'lettura parziale, non totale completo del mese.' : 'fonti del registro, non certificazione del pagamento.'} {personRows.some(p => p.cost.estimated) && 'Include oneri stimati.'}</p>
          <nav aria-label="Tipo risorsa" className="flex flex-wrap gap-2 text-sm">{[['', 'Tutte'], ['dipendenti', 'Dipendenti e assimilati'], ['professionisti', 'Professionisti']].map(([key, label]) => <Link key={key} href={href(month, key)} aria-current={group === key ? 'page' : undefined} className={`px-3 py-2 rounded-xl border ${group === key ? 'bg-surface-active border-border-strong text-text-primary' : 'border-border text-text-secondary'}`}>{label}</Link>)}</nav>
          <form method="get" className="flex gap-2"><LabReturnFields /><input type="hidden" name="m" value={month} /><input type="hidden" name="tipo" value={group} /><input name="q" defaultValue={query} aria-label="Cerca risorsa" maxLength={200} placeholder="Cerca risorsa" className="min-w-0 flex-1 rounded-xl border border-border-interactive bg-surface px-3 py-2 text-sm text-text-primary" /><select name="ordina" defaultValue={sortKey} aria-label="Ordina" className="min-h-11 rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary"><option value="">Ordine di default</option><option value="nome">Nome</option><option value="costo">Costo</option></select><select name="ordine" defaultValue={desc ? 'desc' : 'asc'} aria-label="Verso" className="min-h-11 rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary"><option value="asc">Crescente</option><option value="desc">Decrescente</option></select><label className="inline-flex min-h-11 items-center gap-2 text-2xs text-text-secondary"><input type="checkbox" name="mesi" value="tutti" defaultChecked={allMonths} className="h-5 w-5" />Documenti di tutti i mesi</label><button className="rounded-xl bg-gold px-4 py-2 text-sm text-on-gold" type="submit">Cerca</button></form>
          <LabChart chartId="analisi" key={`risorse-${month}-${group}-${query}-${searchParams.persona ?? ''}`} title="Costo e pagamenti per risorsa" note="Costo noto, netto da registro e quote bancarie sono misure distinte. Il costo può includere oneri stimati. n/d non equivale a zero o a una somma da pagare." context={`Competenza ${month} · osservazione ${today}`} series={[{ key: 'cost', label: 'Costo noto · registro/stima' }, { key: 'net', label: 'Netto da registro' }, { key: 'paid', label: 'Quote bancarie note' }]} rows={personRows.map(({ person, cost, salary }) => ({ id: String(person.id), label: String(person.full_name ?? 'Risorsa'), group: resourceGroup(person.contract_kind), href: `/economics/risorse?m=${month}&persona=${encodeURIComponent(String(person.id))}`, values: { cost: cost.value, net: resourceGroup(person.contract_kind) === 'professionisti' ? null : cost.net, paid: resourceGroup(person.contract_kind) === 'professionisti' ? null : salary.paid } }))} />
          <LabDownloadBar params={dlParams('risorse')} ambito="tutto" tabella="interni" count={resDocs.length} />
          <LabAggiungiRiepilogo righe={externalRows(data.people, data.invoices, data.collab, data.paidByInvoice).filter(e => !e.hrRow).map(e => ({ invoiceId: e.invoiceId, persona: e.person, numero: e.number, data: e.issuedOn, totale: money(e.total) }))} />
          <LabChecksPanel checks={audit.filter(c => c.area === 'cedolini' || c.area === 'esterni')} title="Riscontri · cedolini e fatture dei professionisti" />
          <ul id="dati-prove" className="space-y-3 scroll-mt-6">{ordered.map(({ person: p, cost: c, salary }) => {
            const freelancer = resourceGroup(p.contract_kind) === 'professionisti'
            const slips = data.slips.filter(s => s.person_id === p.id && s.month === month)
            const invoices = data.collab.filter(i => i.person_id === p.id && i.month === month)
            const originals = data.originals.filter(d => d.person_id === p.id && d.period === month && d.kind === 'cedolino')
            const personal = p.profile_id ? data.personal.filter(d => d.profile_id === p.profile_id) : []
            const documents = freelancer ? invoices.length : slips.length
            return <LabRecordScope key={String(p.id)} anchor={`risorsa-${String(p.id)}`}><li id={`risorsa-${String(p.id)}`} className="rounded-2xl border border-border bg-surface p-4 space-y-3">
              <header><div className="flex flex-col gap-2 sm:flex-row sm:justify-between sm:gap-3"><h2 className="text-base font-semibold text-text-primary">{String(p.full_name ?? 'Risorsa n/d')}</h2><span className="text-sm text-text-primary font-semibold tabular-nums whitespace-nowrap">{money(c.value)}</span></div><p className="text-2xs text-text-secondary">{CONTRACTS.find(x => x.kind === p.contract_kind)?.label ?? 'Rapporto da verificare'} · stato registrato {String(p.status ?? 'n/d')}{p.is_active === false && ' · non attiva in organico'}</p></header>
              {!freelancer && <LabSchedaRisorsa mese={month} scheda={schedaRisorsa(p, data.slips, data.params, data.tfrMovements, month, { people: data.people, hrF24: data.hrF24, f24Lines: data.f24Lines, f24Docs: data.f24 })}
                assenze={p.profile_id && data.requests ? saldoAssenze((data.contracts?.find(k => k.profile_id === p.profile_id && k.is_active !== false) ?? null) as never, data.requests.filter(r => r.profile_id === p.profile_id) as never, month, today) : null} />}
              <p className="text-2xs text-text-secondary">Costo: {c.why}. {documents} {freelancer ? 'righe fattura HR' : 'cedolini nel registro'} per la competenza selezionata.</p>
              {!freelancer ? <>
                <dl className="grid gap-3 sm:grid-cols-3">{[['Netto concordato attuale', money(p.agreed_net)], ['Netto del mese · registro', money(c.net)], ['Quote bancarie note · competenza', money(salary.paid)]].map(([label, value]) => <div key={label} className="rounded-xl bg-surface-hover p-3"><dt className="text-2xs text-text-secondary">{label}</dt><dd className="mt-1 text-base font-semibold tabular-nums text-text-primary">{value}</dd></div>)}</dl>
                <p className="text-2xs text-text-tertiary">La validità storica del netto concordato va verificata: il valore attuale non riscrive gli accordi dei mesi precedenti.</p>
                <p className="text-2xs text-text-secondary">Le quote bancarie note non equivalgono al residuo da pagare certificato, che resta n/d.</p>
                {salary.paid != null && c.net != null && Math.round(salary.paid * 100) !== Math.round(c.net * 100) && <p className="text-2xs text-warning">Le quote note non coincidono con il netto del registro: verificare acconti, competenza o scostamenti. Nessun pagamento aggiuntivo automatico.</p>}
                {salary.issue && <p className="text-2xs text-warning">{salary.issue}.</p>}
                {salary.entries.map(e => <p key={e.tx.id} className="text-2xs text-text-secondary">Quota {money(e.amount)} nella distinta del <Link className="underline text-gold-text" href={paymentLink(e.tx)}>{e.tx.date} · {data.accountNames.get(e.tx.accountId)}</Link>.</p>)}
                {!salary.entries.length && <p className="text-2xs text-text-secondary">Pagamento da raccordare: né la spunta né il netto nel cedolino dimostrano il bonifico.</p>}
              </> : <>
                <p className="text-sm text-text-primary">Pagato al professionista: n/d. Nessun netto personale calcolato.</p>
                <p className="text-2xs text-text-secondary">Accordo della risorsa da collegare in modo verificabile. <Link className="underline text-gold-text" href={`/economics/accordi?q=${encodeURIComponent(String(p.full_name ?? ''))}`}>Cerca negli accordi</Link>: la ricerca non conferma un’identità o una quota.</p>
                {invoices.map(i => <p key={String(i.id)} className="text-2xs text-text-secondary">Fattura nel registro risorsa {String(i.invoice_number ?? 'n/d')} · saldo indicato {money(i.amount_to_pay)} · {i.invoice_id ? <Link className="underline text-gold-text" href={`/economics/fatturazione?documento=${encodeURIComponent(String(i.invoice_id))}`}>Apri documento e movimenti in Fatturazione</Link> : 'fattura da collegare in Fatturazione'}.</p>)}
              </>}
              <details open={searchParams.persona === p.id}><summary className="text-sm text-gold-text cursor-pointer py-1">Rapporto, documenti e costo</summary><div className="mt-2 space-y-2 text-2xs text-text-secondary">
                <p>Inizio: {String(p.hired_on ?? p.start_date ?? 'n/d')} · fine: {String(p.end_date ?? 'non registrata')}. Stato del rapporto distinto dai pagamenti.</p>
                {slips.map(s => <p key={String(s.id)}>Registro cedolino: competenze {money(s.total_earnings)} · oneri datore {money(s.employer_contrib)} · INAIL {money(s.inail)} · TFR maturato {money(s.tfr_accrued)}. Il TFR non è un’uscita bancaria finché non viene pagato.</p>)}
                {!!salary.pdfs.length && originalLinks(salary.pdfs, 'cedolino')}
                {!!originals.length && originalLinks(originals, 'economico')}
                {!!personal.length && originalLinks(personal, 'personale')}
                {!salary.pdfs.length && !originals.length && <p>Originale del documento economico da acquisire o collegare; il registro non lo sostituisce.</p>}
                {!personal.length && <p>Nessun documento personale collegato tramite il profilo della risorsa.</p>}
                <p>Oneri: {linkedModels.length} modelli con componenti riferite al periodo, da verificare separatamente. Nessun F24 attribuito per intero alla risorsa.</p>
              </div></details>
            </li></LabRecordScope>
          })}</ul>
          {!personRows.length && <p className="text-sm text-text-secondary">Nessuna risorsa disponibile per questa selezione. Costi e pagamenti n/d.</p>}
          <details className="rounded-xl border border-border p-4"><summary className="text-sm text-gold-text cursor-pointer">Uscite risorse registrate nel mese civile</summary><p className="text-2xs text-text-secondary mt-2">Date bancarie di {monthLabel(month)}, anche per competenze precedenti. Non sono il pagato del mese di lavoro selezionato. Solo movimenti classificati o collegati: l’assenza non dimostra pagamento zero.</p><ul className="space-y-2 mt-3">{data.txs.filter(t => t.source === 'banca' && t.amount < 0 && t.date.slice(0, 7) === month.slice(0, 7) && (t.kind === 'stipendio' || t.payslipId || t.hrInvoiceId || data.salaryLinks.some(l => l.tx_id === t.id) || data.collab.some(i => i.invoice_id && i.invoice_id === t.invoiceId))).map(t => <li key={t.id} className="text-sm text-text-secondary"><Link className="text-gold-text underline" href={paymentLink(t)}>{t.date} · {data.accountNames.get(t.accountId)} · {t.currency === 'EUR' ? money(t.amount) : `${t.amount} ${t.currency}`}</Link></li>)}</ul></details>
        </> : view === 'versamenti' ? <>
          <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-3"><input type="hidden" name="vista" value="versamenti" /><input type="hidden" name="m" value={month} /><input type="hidden" name="tipo" value={group} />
            <label className="text-2xs text-text-secondary">Stato<select name="stato" defaultValue={stato} className="mt-1 block min-h-11 rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary"><option value="">Tutti</option><option value="pagato">Pagati</option><option value="da_pagare">Da pagare</option></select></label>
            <label className="text-2xs text-text-secondary">Anno<input name="anno" defaultValue={anno} inputMode="numeric" maxLength={4} placeholder="2026" className="mt-1 block min-h-11 w-24 rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary" /></label>
            <label className="text-2xs text-text-secondary">Ordina per<select name="ordina" defaultValue={sortKey || 'periodo'} className="mt-1 block min-h-11 rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary"><option value="periodo">Competenza</option><option value="importo">Importo</option></select></label>
            <label className="text-2xs text-text-secondary">Verso<select name="ordine" defaultValue={desc ? 'desc' : 'asc'} className="mt-1 block min-h-11 rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary"><option value="asc">Crescente</option><option value="desc">Decrescente</option></select></label>
            <button className="min-h-11 rounded-xl bg-gold px-4 text-sm text-on-gold" type="submit">Filtra</button></form>
          <LabDownloadBar params={dlParams('versamenti')} ambito="f24" tabella="tasse" count={f24Count} />
          <LabChecksPanel checks={audit.filter(c => c.area === 'f24')} title="Riscontri · F24 e versamenti" />
          <p className="text-sm text-text-secondary">{linkedModels.length} modelli con componenti collegate alla competenza selezionata. Gli altri modelli restano consultabili; la data del versamento non decide la competenza.</p>
          <LabChart chartId="analisi" key={`f24-${month}-${searchParams.f24 ?? ''}`} title="Modelli F24 e riscontri bancari" note="Un modello è una sola uscita netta. Quote bancarie note distinte dal totale; nessuna ripartizione arbitraria per risorsa o IVA." context={`Archivio modelli · competenza di contesto ${month} · osservazione ${today}`} series={[{ key: 'total', label: 'Totale modello' }, { key: 'paid', label: 'Quote bancarie note' }]} rows={data.f24.filter(head => !searchParams.f24 || head.id === searchParams.f24).map(head => ({ id: String(head.id), label: `F24 · ${String(head.due_date ?? 'scadenza n/d')}`, date: typeof head.due_date === 'string' ? head.due_date : undefined, href: `/economics/risorse?vista=versamenti&f24=${encodeURIComponent(String(head.id))}`, values: { total: chartValue(head.total), paid: resourceF24(head, data.f24Lines, data.allocations, data.txs, today).moved } }))} />
          <ul id="dati-prove" className="space-y-3 scroll-mt-6">{[...data.f24].filter(head => !searchParams.f24 ? (!stato || (stato === 'pagato') === !!head.paid_on) && (!anno || String(head.due_date ?? '').startsWith(anno)) : head.id === searchParams.f24).sort((a, b) => (desc ? -1 : 1) * (sortKey === 'importo' ? (Number(a.total) || 0) - (Number(b.total) || 0) : String(a.due_date ?? '').localeCompare(String(b.due_date ?? '')))).map(head => {
            const result = resourceF24(head, data.f24Lines, data.allocations, data.txs, today)
            const related = linkedModels.some(d => d.id === head.id)
            const originals = data.originals.filter(d => d.f24_id === head.id)
            return <LabRecordScope key={String(head.id)} anchor={`f24-${String(head.id)}`}><li id={`f24-${String(head.id)}`} className="rounded-2xl border border-border bg-surface p-4 space-y-2">
              <h2 className="text-base font-semibold text-text-primary">Modello F24</h2>
              <LabF24Scheda v={f24Vista(head, data.f24Lines, data.allocations, data.txs, today)} oggi={today} />
              <details><summary className="cursor-pointer text-sm text-gold-text">Dettagli tecnici e prove</summary><div className="mt-2 space-y-2">
              <dl className="grid gap-3 sm:grid-cols-3">{[['Scadenza del modello', String(head.due_date ?? 'n/d')], ['Totale del modello', money(head.total)], ['Quote bancarie note', money(result.moved)]].map(([label, value]) => <div key={label} className="rounded-xl bg-surface-hover p-3"><dt className="text-2xs text-text-secondary">{label}</dt><dd className="mt-1 text-base font-semibold tabular-nums text-text-primary">{value}</dd></div>)}</dl>
              <p className="text-2xs text-text-secondary">{related ? 'Componenti collegate al periodo selezionato' : 'Altro periodo o competenza da collegare'} · data pagato nel registro: {String(head.paid_on ?? 'n/d')}.</p>
              <p className="text-2xs text-text-secondary">{result.checked?.ok ? 'Componenti coerenti secondo il motore F24.' : result.checked && !result.checked.ok ? result.checked.why : 'Componenti del modello incomplete.'} Quote bancarie note: {money(result.moved)}. Residuo certificato n/d.</p>
              {result.overpaid && <p className="text-2xs text-warning">Le quote superano il totale del modello: da verificare.</p>}
              <ul className="space-y-1 text-2xs text-text-secondary">{result.doc?.lines.map((line, index) => <li key={line.id ?? index}>{line.codice} · {line.label} · {line.kind === 'credito' ? 'credito da compensare' : line.kind} · {money(line.amount)} · periodo {line.period ?? 'n/d'}{data.f24Lines.find(raw => raw.id === line.id)?.vat_settlement_id ? <Link className="ml-2 text-gold-text underline" href={`/economics/iva?liquidazione=${encodeURIComponent(String(data.f24Lines.find(raw => raw.id === line.id)!.vat_settlement_id))}`}>Apri liquidazione IVA</Link> : null}</li>)}</ul>
              {result.entries.map(e => <p key={e.tx.id} className="text-2xs text-text-secondary">Quota {money(e.amount)} · <Link className="underline text-gold-text" href={paymentLink(e.tx)}>{e.tx.date} · movimento bancario</Link>.</p>)}
              {originalLinks(originals, 'economico')}
              </div></details>
              <p className="text-2xs text-text-tertiary">Il saldo netto del modello è una sola uscita. IVA, contributi, ritenute e crediti lo spiegano: non sono altri bonifici e non certificano il costo di ogni persona.</p>
            </li></LabRecordScope>
          })}</ul>
          {!data.f24.some(head => !searchParams.f24 || head.id === searchParams.f24) && <p className="text-sm text-text-secondary">Nessun modello disponibile per questa selezione: versamenti n/d.</p>}
        </> : (() => {
          const all = internalRows(data.people, data.slips), yr = anno || today.slice(0, 4)
          const rowsF = all.filter(r => (!query || r.person.toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it'))) && (allMonths ? r.month.startsWith(yr) : anno ? r.month.startsWith(anno) : true))
          const monthsF = taxMonths(all, data.f24, data.f24Lines, today).filter(m => (!anno || m.month.startsWith(anno)) && (!stato || (stato === 'pagato') === (m.state === 'pagato')))
          const ext = externalRows(data.people, data.invoices, data.collab, data.paidByInvoice).filter(e => (!query || `${e.person} ${e.number}`.toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it'))) && (!anno || e.month.startsWith(anno)) && (!stato || (stato === 'pagato') === (e.status === 'pagata')))
          const ex = extras(data.people, all, yr).filter(e => !query || e.person.toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it')))
          const tableName = { interni: 'interni', esterni: 'esterni', tasse: 'tasse', tredicesime: 'tredicesime' }[area]
          const dl = { ...dlParams('analytics'), ...(allMonths ? {} : {}) }
          const docsCount = (area === 'esterni' ? externalInvoiceDocs(archiveInput, parseArchiveFilter(new URLSearchParams({ ...dl, tipo: 'professionisti' }))).length : area === 'tasse' ? f24Docs(archiveInput, parseArchiveFilter(new URLSearchParams(dl))).length : payslipDocs(archiveInput, parseArchiveFilter(new URLSearchParams({ ...dl, tipo: 'dipendenti' }))).length)
          return <>
            <LabRecap periodo={allMonths || anno ? `anno ${yr}` : 'tutti i mesi registrati'} interni={recapInterni(rowsF)} esterni={recapEsterni(ext)} tasse={recapTasse(monthsF)} />
            <nav aria-label="Area analytics" className="flex flex-wrap gap-2">{(Object.entries(AREAS) as [AnalyticsArea, string][]).map(([key, label]) => <Link key={key} href={analyticsHref({ area: key, ordina: '', ordine: '' })} aria-current={area === key ? 'page' : undefined} className={`min-h-11 rounded-xl border px-3 py-2 text-sm ${area === key ? 'border-border-strong bg-surface-active text-text-primary' : 'border-border text-text-secondary hover:bg-surface-hover'}`}>{label}</Link>)}</nav>
            <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-3"><input type="hidden" name="vista" value="analytics" /><input type="hidden" name="area" value={area} /><input type="hidden" name="m" value={month} />
              <label className="min-w-0 flex-1 text-2xs text-text-secondary">Cerca persona o fattura<input name="q" defaultValue={query} maxLength={200} className="mt-1 block min-h-11 w-full rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary" /></label>
              <label className="text-2xs text-text-secondary">Anno<input name="anno" defaultValue={anno} inputMode="numeric" maxLength={4} placeholder={yr} className="mt-1 block min-h-11 w-24 rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary" /></label>
              {(area === 'tasse' || area === 'esterni') && <label className="text-2xs text-text-secondary">Stato<select name="stato" defaultValue={stato} className="mt-1 block min-h-11 rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary"><option value="">Tutti</option><option value="pagato">{area === 'tasse' ? 'Versati' : 'Pagate'}</option><option value="da_pagare">Da {area === 'tasse' ? 'versare' : 'pagare'}</option></select></label>}
              <label className="text-2xs text-text-secondary">Verso<select name="ordine" defaultValue={desc ? 'desc' : 'asc'} className="mt-1 block min-h-11 rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary"><option value="asc">Crescente</option><option value="desc">Decrescente</option></select></label>
              <button className="min-h-11 rounded-xl bg-gold px-4 text-sm text-on-gold" type="submit">Filtra</button></form>
            <LabDownloadBar params={dl} ambito={area === 'esterni' ? 'fatture' : area === 'tasse' ? 'f24' : 'cedolini'} tabella={tableName} count={docsCount} />
            <LabResourcesAnalytics area={area} rows={rowsF} months={monthsF} persons={personTaxes(rowsF, monthsF)} extras={ex} external={ext} sort={sortKey} desc={desc} year={yr} today={today} href={analyticsHref} />
            <LabChecksPanel checks={audit.filter(c => area === 'esterni' ? c.area === 'esterni' : area === 'tasse' ? c.area === 'f24' : c.area === 'cedolini')} title="Riscontri di quest’area" />
          </>
        })()}
        <LabSourceActions actions={[{ label: 'Carica documenti', href: '/economics/carica' }]} />
        <p className="text-2xs text-text-tertiary">Lettura avviata {data.observedAt}. Completezza delle fonti e confronto con le sezioni in uso da verificare. Nessun caricamento o aggancio salvato dal Lab.</p>
      </>
    })()}
  </div>
}
