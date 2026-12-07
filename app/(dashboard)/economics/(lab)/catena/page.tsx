import Link from '@/components/lab/LabLink'
import LabPageHeader from '@/components/lab/LabPageHeader'
import LabChainAutoButton from '@/components/lab/LabChainAutoButton'
import { AlertTriangle, CheckCircle2, CircleDashed } from 'lucide-react'
import { requireLabAdmin } from '@/lib/lab-guard'
import { romeToday } from '@/lib/lab-bank'
import LabLineMatcher, { type MatcherCard } from '@/components/lab/LabLineMatcher'
import LabAlignButton from '@/components/lab/LabAlignButton'
import { loadChainSources, chainOverview, lineInvoiceProposals } from '@/lib/client-chain-load'
import { loadLabReconciliations } from '@/lib/lab-reconciliations-load'
import { certainReconciliationPairs } from '@/lib/lab-match-suggestions'

export const revalidate = 0
const href: Record<string, (id: string) => string> = {
  anagrafica: id => `/clienti/${id}?tab=4`, accordo: id => `/clienti/${id}?tab=5`, progetti: id => `/clienti/${id}?tab=5`,
  economics: id => `/clienti/${id}?tab=5`, fatture: id => `/clienti/${id}?tab=5`, banca: () => '/economics/raccordi',
}

export default async function CatenaPage({ searchParams }: { searchParams: { solo?: string } }) {
  await requireLabAdmin()
  const today = romeToday()
  const [src, rec] = await Promise.all([loadChainSources(today).catch(() => null), loadLabReconciliations(today).catch(() => null)])
  const only = searchParams.solo === 'tutti' ? 'tutti' : 'da_sistemare'
  const certain = rec && rec.ready ? certainReconciliationPairs(rec.movements, rec.invoices).length : 0
  const rows = src && src.ok ? chainOverview(src) : []
  const shown = only === 'tutti' ? rows : rows.filter(r => r.gaps > 0 || r.late > 0)
  const late = rows.filter(r => r.late > 0)
  const prop = src && src.ok ? lineInvoiceProposals(src) : null
  const nameOf = (id: string | null) => { const c = src && src.ok ? src.clients.find(x => x.id === id) : null; return String(c?.display_name || c?.company_name || 'Cliente n/d') }
  const cards: MatcherCard[] = prop ? prop.freeInvoices.filter(i => !prop.pairs.some(p => p.invoiceId === i.id)).map(i => ({
    invoiceId: i.id, number: i.number, issuedOn: i.issuedOn, taxable: i.taxable, clientId: i.clientId as string, client: nameOf(i.clientId), suggested: prop.suggested.get(i.id) ?? [],
    lines: prop.freeLines.filter(l => l.clientId === i.clientId).sort((a, b) => a.month.localeCompare(b.month)).map(l => ({ id: l.id, month: l.month, amount: l.amount, label: l.label })),
  })) : []
  return <div className="mx-auto min-h-full min-w-0 max-w-7xl space-y-4 break-words px-4 py-4 sm:px-6">
    <LabPageHeader section="catena" title="Raccordo clienti"><p className="text-sm text-text-secondary">Cliente → accordo → progetti → economics → fattura → banca: dove la catena è interrotta, cliente per cliente.</p></LabPageHeader>
    <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <h2 className="text-base font-semibold text-text-primary">Raccordo automatico</h2>
      <p className="text-2xs text-text-secondary">Banca e fatture si collegano da sole quando l’abbinamento è univoco: importo intero, soggetto riconosciuto dal nome o dalla ragione sociale, nessuna alternativa. Tutto il resto resta a te, nella coda qui sotto.</p>
      {rec ? <LabChainAutoButton basis={rec.basis} certain={certain} ready={rec.ready} /> : <p role="alert" className="text-sm text-warning">n/d · fonte dei raccordi non disponibile.</p>}
    </section>
    {prop && src && src.ok && <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <h2 className="text-base font-semibold text-text-primary">Fatture e righe del conto economico</h2>
      <p className="text-2xs text-text-secondary">Il raccordo banca ↔ fattura è una cosa; qui si allinea l’altra: ogni fattura emessa alla riga (o alle righe) di ricavo che fattura. Si propone solo quando lo stesso cliente ha righe la cui somma è esattamente l’imponibile e c’è una sola soluzione.</p>
      <LabAlignButton count={prop.pairs.length} />
      <ul className="space-y-1 text-2xs text-text-secondary">{prop.pairs.map(p => { const i = prop.freeInvoices.find(x => x.id === p.invoiceId)!; return <li key={p.invoiceId}>{nameOf(i.clientId)} · {i.number} ({i.issuedOn}, {i.taxable} €) → {p.lineIds.map(id => { const l = prop.freeLines.find(x => x.id === id)!; return `${l.month.slice(0, 7)} ${l.amount} €` }).join(' + ')}</li> })}</ul>
      {cards.length > 0 && <div className="space-y-2 border-t border-border pt-4"><h3 className="text-sm font-semibold text-text-primary">Da collegare a mano</h3><LabLineMatcher cards={cards} /></div>}
      {prop.leftLines.length > 0 && <p className="text-2xs text-text-secondary">{prop.leftLines.length} righe già dovute senza nessuna fattura emessa che le copra (nemmeno fra quelle ancora da collegare): {prop.leftLines.slice(0, 8).map(l => `${nameOf(l.clientId)} ${l.month.slice(0, 7)} (${l.amount} €)`).join(', ')}{prop.leftLines.length > 8 ? '…' : ''}. Qui la fattura manca davvero: o è un ritardo di fatturazione, o la riga non andava generata.</p>}
    </section>}
    {!src || !src.ok ? <p role="alert" className="rounded-xl bg-warning-dim p-4 text-sm text-warning">n/d · {src && !src.ok ? src.message : 'fonti non disponibili'}</p> : <>
      {late.length > 0 && <section aria-label="Pagamenti in ritardo" className="rounded-2xl bg-error-dim p-4"><h2 className="flex items-center gap-2 text-sm font-semibold text-error"><AlertTriangle className="h-4 w-4" aria-hidden />{late.length} {late.length === 1 ? 'cliente ha' : 'clienti hanno'} un pagamento in ritardo</h2>
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">{late.map(r => <li key={r.client.id}><Link href={`/clienti/${r.client.id}?tab=5`} className="inline-flex min-h-11 items-center text-sm text-error underline">{String(r.client.display_name || r.client.company_name)} · da {r.maxDays} giorni</Link></li>)}</ul></section>}
      <nav aria-label="Filtro" className="flex gap-2">{[['da_sistemare', `Da sistemare · ${rows.filter(r => r.gaps > 0 || r.late > 0).length}`], ['tutti', `Tutti · ${rows.length}`]].map(([k, l]) => <Link key={k} href={`/economics/catena?solo=${k}`} aria-current={only === k ? 'true' : undefined} className={`inline-flex min-h-11 items-center rounded-xl border px-3 text-sm ${only === k ? 'border-gold bg-gold font-semibold text-on-gold' : 'border-border-interactive text-text-primary hover:bg-surface-hover'}`}>{l}</Link>)}</nav>
      {shown.length === 0 ? <p className="rounded-xl border border-border p-4 text-sm text-text-secondary">Nessun cliente da sistemare.</p> : <ul className="space-y-3">{shown.map(r => <li key={r.client.id} className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><Link href={`/clienti/${r.client.id}?tab=5`} className="text-sm font-semibold text-gold-text underline">{String(r.client.display_name || r.client.company_name)}</Link>{r.late > 0 && <span className="rounded-full bg-error-dim px-2.5 py-1 text-2xs font-semibold text-error">in ritardo da {r.maxDays} giorni</span>}</div>
        <ol className="mt-3 grid gap-2 sm:grid-cols-3 xl:grid-cols-6">{r.steps.map(s => <li key={s.key} className="rounded-xl bg-surface-hover p-3"><Link href={href[s.key](r.client.id)} className="block">
          <p className="flex items-center gap-1.5 text-2xs font-semibold text-text-primary">{s.ok === true ? <CheckCircle2 className="h-4 w-4 text-success" aria-label="a posto" /> : s.ok === false ? <AlertTriangle className="h-4 w-4 text-warning" aria-label="da sistemare" /> : <CircleDashed className="h-4 w-4 text-text-tertiary" aria-label="n/d" />}{s.label}</p>
          <p className="mt-1 text-2xs leading-4 text-text-secondary">{s.detail}</p></Link></li>)}</ol>
      </li>)}</ul>}
    </>}
  </div>
}
