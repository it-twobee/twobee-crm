import { labViewGroup, labViewItem } from '@/components/lab/labViewStyles'
import LabPageHeader from '@/components/lab/LabPageHeader'
import { LabRecordScope } from '@/components/lab/LabJourney'
import LabSectionGuide from '@/components/lab/LabSectionGuide'
import LabChart from '@/components/lab/LabChart'
import { PnlEffective, PnlHypothetical } from '@/components/lab/LabPnl'
import { effectivePnl, hypotheticalPnl } from '@/lib/lab-pnl'
import LabMonthPicker from '@/components/lab/LabMonthPicker'
import Link from '@/components/lab/LabLink'
import { requireLabAdmin } from '@/lib/lab-guard'
import { loadLabEconomics } from '@/lib/lab-economics-load'
import { economicsReport, economicMoney as money } from '@/lib/lab-economics-report'
import { signEconomicsReport } from '@/lib/lab-economics-token'
import { labMonth, romeToday } from '@/lib/lab-bank'
import { competenzaDelMese } from '@/lib/lab-competenza'
import { monthLabel, shiftMonth } from '@/lib/pl'
import { bankReference } from '@/lib/lab-bank'
import type { ResourceRow } from '@/lib/lab-resources'

export const dynamic = 'force-dynamic'

export default async function LabEconomicsPage({ searchParams }: { searchParams: { m?: string; vista?: string; tutti?: string; riga?: string; tipoRiga?: string; documenti?: string } }) {
  const userId = await requireLabAdmin()
  const today = romeToday(), month = labMonth(searchParams.m, shiftMonth(`${today.slice(0, 7)}-01`, -1))
  const deep = false, view = 'effettivo' as const, all = false
  const href = (m = month, v = view, complete = all) => `/economics/conto-economico?${new URLSearchParams({ m, vista: v, tutti: complete ? '1' : '0' })}`
  const loaded = await loadLabEconomics(month, today)
  if (!loaded.ok) return <div className="min-h-full min-w-0 break-words max-w-5xl mx-auto p-5 space-y-4"><Link className="text-gold-text underline" href="/economics">Laboratorio</Link><h1 className="text-xl font-semibold text-text-primary">Conto economico</h1><p role="alert" className="text-warning">{loaded.message}</p></div>
  const { cash: c, accrual: a, input: i } = loaded
  const report = economicsReport(loaded)
  const pnl = effectivePnl(i, month), hyp = hypotheticalPnl(i, month, 6)
  const signed = process.env.SUPABASE_SERVICE_ROLE_KEY ? signEconomicsReport(report, userId, process.env.SUPABASE_SERVICE_ROLE_KEY) : null
  const bankLink = (id: string, account: string, date: string) => `/economics/banca?m=${date.slice(0, 7)}-01&conto=${encodeURIComponent(account)}&movimento=${encodeURIComponent(id)}#movimento-${encodeURIComponent(id)}`
  const client = (id: unknown) => { const r = i.clients.find(c => c.id === id); return r ? String(r.display_name || r.company_name) : 'Cliente da attribuire' }
  const lineLinks = (row: ResourceRow) => <div className="flex flex-wrap gap-3 text-2xs text-gold-text">
    {row.stream_id ? <Link className="underline" href={`/economics/accordi?accordo=${encodeURIComponent(String(row.stream_id))}`}>Accordo</Link> : row.cost_item_id ? <Link className="underline" href="/economics/accordi">Patto/costo alla fonte</Link> : <span className="text-text-tertiary">Fonte contrattuale da attribuire</span>}
    {!!row.client_id && <Link className="underline" href={`/clienti/${encodeURIComponent(String(row.client_id))}?tab=5`}>{client(row.client_id)}</Link>}
    {!!row.project_id && <Link className="underline" href={`/progetti/${encodeURIComponent(String(row.project_id))}`}>Progetto</Link>}
    {!!row.invoice_id && <Link className="underline" href={`/economics/fatturazione?documento=${encodeURIComponent(String(row.invoice_id))}`}>Fattura</Link>}
  </div>
  const comp = competenzaDelMese(i.invoices.map(x => ({ id: x.id, number: x.number, issuedOn: x.issuedOn, direction: x.direction, taxable: x.taxable, sign: x.sign, counterparty: x.counterpartyName, clientId: x.clientId, excluded: !!x.excludedReason })), month, client)
  const stats = [
    ['Entrato da fuori · EUR', money(c.incoming)], ['Uscito verso fuori · EUR', money(c.outgoing)],
    ['Differenza di cassa · EUR', money(c.change)], ['Saldo finale aggregato verificato', 'n/d'],
  ]
  return <div className="min-h-full min-w-0 break-words max-w-7xl mx-auto px-4 py-4 sm:px-6 space-y-4">
    <LabPageHeader section="conto-economico" title="Conto economico"><p className="text-sm text-text-secondary">Banca del mese, competenza da completare e compensi soci.</p><p className="text-2xs text-text-tertiary mt-1">Sola lettura · super admin · in verifica</p></LabPageHeader>
    <LabSectionGuide section="conto-economico" />
    <LabMonthPicker month={month} action="/economics/conto-economico" parameters={{ vista: view, tutti: all ? '1' : '0', ...(searchParams.documenti === 'mancanti' ? { documenti: 'mancanti', ...(searchParams.tipoRiga ? { tipoRiga: searchParams.tipoRiga } : {}) } : {}) }} label="Mese del conto economico" />
    <nav aria-label="Sezioni della pagina" className={labViewGroup}><a className={labViewItem} href="#pl-effettivo">P/L effettivo</a><a className={labViewItem} href="#pl-ipotetico">P/L ipotetico</a><a className={labViewItem} href="#compensi">Compensi soci</a></nav>
    <dl id="sintesi" className="scroll-mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">{stats.map(([label, value]) => <div key={label} className="rounded-xl border border-border bg-surface p-4"><dt className="text-2xs text-text-secondary">{label}</dt><dd className="text-xl font-semibold text-text-primary tabular-nums mt-1">{value}</dd></div>)}</dl>
    {view === 'effettivo' && <>
      <PnlEffective pnl={pnl} month={month} bankLink={t => bankLink(t.id, t.account_id, t.booked_on)} />
      <PnlHypothetical hyp={hyp} pnl={pnl} month={month} current={month.slice(0, 7) === today.slice(0, 7)} />
    </>}
    {deep && <LabChart chartId="analisi" key={`economico-${month}-${view}`} title={view === 'effettivo' ? 'Flussi bancari del mese' : 'Competenza del mese · parte nota'} note={view === 'effettivo' ? 'Flussi verso terzi dei conti principali EUR, esclusi giroconti come nei totali sopra. Non è utile o saldo finale.' : 'Valori noti dal registro, anche se il mese è incompleto. Costi HR e documenti mancanti da raccordare; non certifica il margine.'} context={`Mese ${month} · vista ${view} · osservazione ${today}`} series={view === 'effettivo' ? [{ key: 'incoming', label: 'Entrate verso terzi' }, { key: 'outgoing', label: 'Uscite verso terzi' }] : [{ key: 'revenue', label: 'Ricavi noti' }, { key: 'cost', label: 'Costi noti · registro/stima' }]} rows={view === 'effettivo' ? [{ id: month, label: monthLabel(month), href: `/economics/conto-economico?m=${month}&vista=effettivo#dati-prove`, values: { incoming: c.incoming, outgoing: c.outgoing } }] : [{ id: month, label: monthLabel(month), href: `/economics/conto-economico?m=${month}&vista=maturato&tutti=1#righe-economiche`, values: { revenue: a.revenueKnown, cost: a.costsKnown } }]} />}
    <span id="dati-prove" className="block scroll-mt-6" />
    <>
      <p className="text-2xs text-text-secondary">Flussi registrati dei {c.mainCount} conti principali EUR; sottoconti separati. Differenza di cassa non significa utile. Consolidato n/d finché estratti, saldi e trasferimenti non sono riconciliati.</p>
      {c.unresolved.length > 0 && <p className="text-sm text-warning">{c.unresolved.length} lati di giroconto nel mese senza coppia completa e simmetrica nel perimetro: raccordo da verificare.</p>}
      <section className="space-y-3"><h2 className="text-base font-semibold text-text-primary">Movimenti del mese</h2><ul className="space-y-2">{c.period.map(t => <LabRecordScope key={t.id} anchor={`cassa-${t.id}`}><li id={`cassa-${t.id}`} className="rounded-xl border border-border bg-surface p-3"><div className="flex flex-col gap-2 sm:flex-row sm:justify-between sm:gap-3 text-sm"><Link className="text-gold-text underline" href={bankLink(t.id, t.account_id, t.booked_on)}>{t.booked_on} · {t.counterparty || t.description || 'Movimento'}</Link><strong className="text-text-primary whitespace-nowrap">{money(t.amount)}</strong></div><p className="text-2xs text-text-secondary mt-1">{i.accounts.find(b => b.id === t.account_id)?.label} · {bankReference(t)}{t.hidden_reason && ' · nascosto, conservato nella cassa'}{(t.kind === 'giroconto' || t.transfer_pair_id) && ' · nel raccordo, escluso dai flussi verso terzi'}</p>{t.invoice_id && <Link className="text-2xs text-gold-text underline" href={`/economics/fatturazione?documento=${encodeURIComponent(t.invoice_id)}`}>Apri fattura</Link>}</li></LabRecordScope>)}</ul>{!c.period.length && <p className="text-sm text-text-secondary">Nessun movimento registrato nel perimetro: valori n/d, copertura degli estratti da verificare.</p>}</section>
      <details className="rounded-xl border border-border p-4"><summary className="text-sm text-gold-text cursor-pointer">Raccordo dei conti e sottoconti</summary><ul className="space-y-3 mt-3">{c.perAccount.map(({ account, read }) => {
        const delta = Math.round((read.inflow - read.outflow) * 100) / 100
        const opening = read.reconstructed == null ? null : Math.round((read.reconstructed - delta) * 100) / 100
        return <li key={account.id} className="text-sm text-text-secondary"><p className="font-semibold text-text-primary">{account.label} · {account.currency}{account.parent_id && ' · sottoconto, non sommato al principale'}</p><p>Saldo iniziale ricostruito {account.currency === 'EUR' ? money(opening) : opening ?? 'n/d'} + variazione {account.currency === 'EUR' ? money(delta) : `${delta} ${account.currency}`} = saldo finale ricostruito {account.currency === 'EUR' ? money(read.reconstructed) : read.reconstructed ?? 'n/d'}.</p><p className="text-2xs">Ultimo movimento {read.lastBookedOn ?? 'n/d'}; confronto con saldo dichiarato alla sua data: {account.currency === 'EUR' ? money(read.statementDifference) : read.statementDifference == null ? 'n/d' : `${read.statementDifference} ${account.currency}`} {account.currency !== 'EUR' && '(nessuna conversione in EUR)'}. Saldo osservato da estratto completo: da verificare.</p></li>
      })}</ul></details>
    </>
    <section id="competenza" className="scroll-mt-6 rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-3">
      <h2 className="text-base font-semibold text-text-primary">Competenza dalle fatture · {monthLabel(month)}</h2>
      <p className="text-2xs text-text-secondary">Ricavi = fatture emesse nel mese, costi = fatture ricevute nel mese, al netto delle note di credito. Non è l&apos;utile: personale, imposte e uscite senza fattura stanno nella banca.</p>
      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[['Ricavi · ' + comp.revenueCount + ' fatture', money(comp.revenue)], ['Costi · ' + comp.costCount + ' fatture', money(comp.costs)], ['Margine sui documenti', money(comp.margin)]].map(([l, v]) => <div key={l} className="rounded-xl border border-border p-3"><dt className="text-2xs text-text-secondary">{l}</dt><dd className="text-lg font-semibold text-text-primary tabular-nums mt-1">{v}</dd></div>)}</dl>
      <div className="grid gap-3 lg:grid-cols-2">
        {[['Per cliente', comp.byClient], ['Per fornitore', comp.bySupplier]].map(([title, rows]) => <div key={title as string}><h3 className="text-sm font-semibold text-text-primary mb-1">{title as string}</h3>
          {(rows as typeof comp.byClient).length === 0 ? <p className="text-2xs text-text-tertiary">Nessuna fattura nel mese.</p> : <ul className="divide-y divide-border">{(rows as typeof comp.byClient).map(r => <li key={r.key} className="flex justify-between gap-3 py-1.5 text-sm"><span className="min-w-0 break-words text-text-secondary">{r.label} <span className="text-2xs text-text-tertiary">· {r.count}</span></span><span className="tabular-nums text-text-primary whitespace-nowrap">{money(r.amount)}</span></li>)}</ul>}</div>)}
      </div>
    </section>
    <section id="compensi" className="scroll-mt-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <h2 className="text-base font-semibold text-text-primary">Compensi soci e commerciale</h2>
      <p className="mt-1 text-sm text-text-secondary">Le fatture di un mese si erogano il 20 del mese dopo: hanno una sezione a parte, con finestra di incasso, regole del commerciale e spartizione che protegge la cassa.</p>
      <Link className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-gold-text underline" href={`/economics/compensi?m=${month}`}>Apri i compensi di {monthLabel(month)}</Link>
    </section>
    <p className="text-2xs text-text-tertiary">Lettura avviata {loaded.observedAt}; query separate, non snapshot transazionale. Completezza degli estratti, dei costi HR e confronto con le sezioni in uso da verificare. Nessuna sezione promossa.</p>
  </div>
}
