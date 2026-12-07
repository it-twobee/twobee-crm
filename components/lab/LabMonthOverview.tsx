import { Suspense, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import Link from '@/components/lab/LabLink'
import { labSectionIcons } from '@/components/lab/LabPageHeader'
import { loadLabBank } from '@/lib/lab-bank-load'
import { bankReadout } from '@/lib/lab-bank'
import { isRetiredBankPocket } from '@/lib/bank-presentation'
import { loadLabInvoices } from '@/lib/lab-invoices-load'
import { statusTotals } from '@/lib/lab-receivables'
import { loadLabEconomics } from '@/lib/lab-economics-load'
import { economicMoney } from '@/lib/lab-economics-report'
import { economicAccrual, economicCash } from '@/lib/lab-economics'
import { monthEnd } from '@/lib/lab-bank'
import type { OverviewRange } from '@/lib/lab-range'
import { loadLabChecksFor } from '@/lib/lab-checks-load'
import { CHECK_PRIORITIES } from '@/lib/lab-checks'
import { loadLabDeals } from '@/lib/lab-deals-load'
import { dealState, knownAmount } from '@/lib/lab-deals'
import { loadLabVat } from '@/lib/lab-vat-load'
import { vatPayment } from '@/lib/lab-vat'
import { connectionOverview, type LabConnectionData } from '@/lib/lab-connections'
import LabMiniChart, { LabMiniColumns,  type MiniGroup, type MiniTone } from '@/components/lab/LabMiniChart'
import { eur2 } from '@/lib/money'
import { monthLabel } from '@/lib/pl'

/* Il riepilogo del mese: una scheda per sezione, con i numeri che la sezione stessa mostra e un
   link che la apre già sul mese. Ogni scheda legge per conto suo (Suspense), così una fonte lenta
   o assente non ferma le altre; quello che manca si scrive «n/d», mai zero. */

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null
const money = (v: unknown) => { const n = knownAmount(v); return n == null ? 'n/d' : eur2(n) }

function Card({ section, title, href, linkLabel, children, chart, span = 'xl:col-span-4' }: {
  section: keyof typeof labSectionIcons; title: string; href: string; linkLabel: string; children: ReactNode; chart?: ReactNode; span?: string
}) {
  const Icon = labSectionIcons[section]
  return (
    <article className={`flex min-w-0 flex-col rounded-2xl border border-border bg-surface ${span}`}>
      <header className="flex items-center gap-3 px-5 pt-5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold-dim text-gold-text"><Icon className="h-4 w-4" aria-hidden /></span>
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-text-primary">{title}</h3>
      </header>
      <dl className="mx-5 mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-4">{children}</dl>
      {chart && <div className="mx-5 mt-auto pt-4">{chart}</div>}
      <Link href={href} className="mt-4 flex min-h-11 items-center justify-between gap-2 rounded-b-2xl border-t border-border px-5 text-2xs font-semibold text-gold-text hover:bg-surface-hover">
        {linkLabel} <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
      </Link>
    </article>
  )
}

function Fig({ label, value, href, tone }: { label: string; value: string; href?: string; tone?: 'warning' | 'error' }) {
  const color = tone === 'error' ? 'text-error' : tone === 'warning' ? 'text-warning' : 'text-text-primary'
  const body = <><dt className="text-2xs leading-4 text-text-secondary">{label}</dt><dd className={`mt-0.5 break-words text-sm font-semibold tabular-nums ${color}`}>{value}</dd></>
  return href ? <Link href={href} className="-m-1.5 block min-w-0 rounded-lg p-1.5 hover:bg-surface-hover">{body}</Link> : <div className="min-w-0">{body}</div>
}

function Missing({ title, message, span = 'xl:col-span-4' }: { title: string; message: string; span?: string }) {
  return (
    <article className={`rounded-2xl border border-border bg-surface p-5 ${span}`}>
      <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
      <p role="alert" className="mt-2 text-2xs text-warning">n/d · {message}</p>
    </article>
  )
}

const Loading = ({ title, span = 'xl:col-span-4' }: { title: string; span?: string }) => (
  <article className={`rounded-2xl border border-border bg-surface p-5 ${span}`} aria-busy="true">
    <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
    <p className="mt-2 text-2xs text-text-tertiary">Leggo i dati…</p>
  </article>
)

type P = { range: OverviewRange; today: string }
const SHORT = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
const short = (m: string) => SHORT[Number(m.slice(5, 7)) - 1]
const colTitle = (m: string) => monthLabel(m)
const oneMonth = (r: OverviewRange) => r.months.length === 1
const where = (r: OverviewRange) => monthLabel(r.linkMonth)
/** Somma di valori mensili noti: dice anche su quanti mesi si regge, perché un mese senza fonte non vale zero. */
function total(values: (number | null)[]) {
  const known = values.filter((v): v is number => v != null)
  return { sum: known.length ? Math.round(known.reduce((n, v) => n + v, 0) * 100) / 100 : null, ok: known.length, of: values.length }
}
const cover = (t: { ok: number; of: number }) => t.ok < t.of ? ` · ${t.ok}/${t.of} mesi` : ''
const bankHref = (r: OverviewRange) => r.mode === 'mese' ? `/economics/banca?periodo=mese&m=${r.linkMonth}` : `/economics/banca?${new URLSearchParams({ periodo: 'libero', dal: r.from, al: r.upTo })}`

async function BancaCard({ range, today }: P) {
  const data = await loadLabBank(today)
  if (!data.ok) return <Missing title="Banca" message={data.message} />
  const accounts = data.accounts.filter(a => a.is_active && !a.parent_id && !isRetiredBankPocket(a))
  const reads = accounts.map(a => bankReadout(a, data.txs, range.from, today, { from: range.from, to: range.upTo }))
  const inflow = reads.reduce((n, r) => n + r.inflow, 0), outflow = reads.reduce((n, r) => n + r.outflow, 0)
  const balance = reads.length && reads.every(r => r.reconstructed != null) ? reads.reduce((n, r) => n + (r.reconstructed as number), 0) : null
  const moves = reads.reduce((n, r) => n + r.period.length, 0)
  const points = oneMonth(range) ? [] : range.months.map(m => {
    const from = m < range.from ? range.from : m, to = monthEnd(m) < range.upTo ? monthEnd(m) : range.upTo
    const rs = accounts.map(a => bankReadout(a, data.txs, m, today, { from, to }))
    return { label: short(m), title: colTitle(m), values: [rs.reduce((n, r) => n + r.inflow, 0), rs.reduce((n, r) => n + r.outflow, 0)] as (number | null)[] }
  })
  return (
    <Card section="banca" title="Banca" href={bankHref(range)} linkLabel="Apri la banca del periodo" chart={<div className="space-y-3">
      <LabMiniChart title="Entrate e uscite per conto" note="Solo movimenti bancari registrati nel periodo; i giroconti sono inclusi nei conti che li contengono." groups={accounts.map((a, i): MiniGroup => ({ label: a.label, bars: [
        { label: 'Entrate', value: reads[i].inflow, tone: 'success' }, { label: 'Uscite', value: reads[i].outflow, tone: 'error' },
      ] }))} />
      <LabMiniColumns title="Entrate e uscite per mese" series={[{ label: 'Entrate', tone: 'success' }, { label: 'Uscite', tone: 'error' }]} points={points} />
    </div>}>
      <Fig label="Entrate" value={eur2(inflow)} />
      <Fig label="Uscite" value={eur2(outflow)} />
      <Fig label={`Saldo ricostruito al ${range.upTo}`} value={balance == null ? 'n/d' : eur2(balance)} />
      <Fig label="Movimenti" value={String(moves)} href={bankHref(range)} />
    </Card>
  )
}

async function FattureCard({ range, today }: P) {
  const data = await loadLabInvoices(today)
  if (!data.ok) return <Missing title="Fatture" message={data.message} />
  const proofs = data.bankDocuments?.invoices
  if (!proofs) return <Missing title="Fatture" message="i riscontri bancari dei documenti non sono disponibili" />
  const inRange = data.invoices.filter(i => i.issuedOn >= range.from && i.issuedOn <= range.upTo)
  const t = statusTotals(inRange, proofs)
  const quarter: Record<string, string> = /^t[1-4]$/.test(range.mode) ? { periodo: `${range.year}-T${range.mode[1]}` } : {}
  const filter: Record<string, string> = oneMonth(range) && range.mode === 'mese' ? { emissione: range.linkMonth } : quarter
  const link = (tipo: 'emessa' | 'ricevuta', esito?: string) => `/economics/fatturazione?${new URLSearchParams({ tipo, stato: 'tutte', m: range.linkMonth, ...filter, ...(esito ? { esito } : {}) })}`
  const count = (k: 'emessa' | 'ricevuta') => t[k].pagata.count + t[k].attesa.count + t[k].verifica.count
  const sum = (k: 'emessa' | 'ricevuta') => t[k].pagata.amount + t[k].attesa.amount + t[k].verifica.amount
  const points = oneMonth(range) ? [] : range.months.map(m => {
    const tm = statusTotals(inRange.filter(i => i.issuedOn.slice(0, 7) === m.slice(0, 7)), proofs)
    const tot = (k: 'emessa' | 'ricevuta') => tm[k].pagata.amount + tm[k].attesa.amount + tm[k].verifica.amount
    return { label: short(m), title: colTitle(m), values: [tot('emessa'), tot('ricevuta')] as (number | null)[] }
  })
  const unfiltered = !oneMonth(range) && !quarter.periodo
  return (
    <Card section="fatturazione" title="Fatture" href={link('emessa')} linkLabel={unfiltered ? 'Apri le fatture (tutto lo storico)' : 'Apri le fatture del periodo'} chart={<div className="space-y-3">
      <LabMiniChart title="Importi per stato di pagamento" note="«Da verificare» somma solo i documenti in euro: gli altri sono contati, non sommati." groups={(['emessa', 'ricevuta'] as const).map((k): MiniGroup => ({ label: k === 'emessa' ? `Emesse · ${count('emessa')}` : `Ricevute · ${count('ricevuta')}`, bars: [
        { label: k === 'emessa' ? 'Incassate' : 'Pagate', value: t[k].pagata.amount, tone: 'success' },
        { label: k === 'emessa' ? 'Da incassare' : 'Da pagare', value: t[k].attesa.amount, tone: 'warning' },
        { label: 'Da verificare', value: t[k].verifica.amount, tone: 'info' },
      ] }))} />
      <LabMiniColumns title="Emesso e ricevuto per mese di emissione" series={[{ label: 'Emesse', tone: 'success' }, { label: 'Ricevute', tone: 'info' }]} points={points} note={unfiltered ? 'La pagina Fatture filtra per mese o trimestre: per questo periodo si apre su tutto lo storico.' : undefined} />
    </div>}>
      <Fig label={`Emesse (${count('emessa')})`} value={eur2(sum('emessa'))} href={link('emessa')} />
      <Fig label={`Ricevute (${count('ricevuta')})`} value={eur2(sum('ricevuta'))} href={link('ricevuta')} />
      <Fig label="Da incassare" value={`${eur2(t.emessa.attesa.amount)} · ${t.emessa.attesa.count}`} href={link('emessa', 'attesa')} tone={t.emessa.attesa.count ? 'warning' : undefined} />
      <Fig label="Da pagare" value={`${eur2(t.ricevuta.attesa.amount)} · ${t.ricevuta.attesa.count}`} href={link('ricevuta', 'attesa')} tone={t.ricevuta.attesa.count ? 'warning' : undefined} />
      <Fig label="Da verificare" value={String(t.emessa.verifica.count + t.ricevuta.verifica.count)} />
    </Card>
  )
}

async function ContoCard({ range, today }: P) {
  const loaded = await loadLabEconomics(range.months[0], today)
  if (!loaded.ok) return <Missing title="Conto economico" message={loaded.message} />
  const rows = range.months.map((m, n) => {
    const a = n === 0 ? loaded.accrual : economicAccrual({ ...loaded.input, month: m })
    const c = economicCash(loaded.input.accounts, loaded.input.txs, m, today)
    const revenue = a.revenueComplete ? a.revenueKnown : null, costs = a.costsComplete ? a.costsKnown : null
    return { m, revenue, costs, margin: a.revenueComplete && a.costsComplete ? (a.totals?.margin.gross ?? null) : null, cash: c.change, incomplete: a.incomplete }
  })
  const rev = total(rows.map(r => r.revenue)), cos = total(rows.map(r => r.costs)), mar = total(rows.map(r => r.margin)), cas = total(rows.map(r => r.cash))
  const incomplete = rows.reduce((n, r) => n + r.incomplete, 0)
  const linkBase = `/economics/conto-economico?m=${range.linkMonth}`
  return (
    <Card section="conto-economico" title="Conto economico" href={linkBase} linkLabel={oneMonth(range) ? 'Apri il conto del mese' : `Apri il conto di ${where(range)}`} chart={<div className="space-y-3">
      <LabMiniChart title="Competenza e cassa del periodo" note="n/d = fonte incompleta in tutti i mesi: non è zero. Con mesi incompleti il totale somma solo quelli completi." groups={[
        { label: 'Competenza', bars: [
          { label: 'Ricavi', value: rev.sum, tone: 'success' }, { label: 'Costi', value: cos.sum, tone: 'error' }, { label: 'Margine lordo', value: mar.sum, tone: 'gold-text' },
        ] },
        { label: 'Cassa', bars: [{ label: 'Differenza', value: cas.sum, tone: 'info' }] },
      ]} />
      <LabMiniColumns title="Ricavi e costi di competenza per mese" series={[{ label: 'Ricavi', tone: 'success' }, { label: 'Costi', tone: 'error' }]} points={rows.map(r => ({ label: short(r.m), title: colTitle(r.m), values: [r.revenue, r.costs] }))} note="Un trattino è un mese con fonte incompleta." />
    </div>}>
      <Fig label={`Ricavi di competenza${cover(rev)}`} value={economicMoney(rev.sum)} />
      <Fig label={`Costi di competenza${cover(cos)}`} value={economicMoney(cos.sum)} />
      <Fig label={`Margine prima dei compensi${cover(mar)}`} value={economicMoney(mar.sum)} />
      <Fig label={`Differenza di cassa${cover(cas)}`} value={economicMoney(cas.sum)} href={`${linkBase}&vista=effettivo`} />
      <Fig label="Elementi da completare" value={String(incomplete)} tone={incomplete ? 'warning' : undefined} href={`${linkBase}&vista=maturato&documenti=mancanti`} />
    </Card>
  )
}

async function VerificheCard({ range, today }: P) {
  const data = await loadLabChecksFor(range.months, today)
  const by = (p: keyof typeof CHECK_PRIORITIES) => data.items.filter(i => i.priority === p).length
  const alte = by('alta')
  const m = range.linkMonth
  return (
    <Card span="xl:col-span-3" section="verifiche" title="Verifiche" href={`/economics/verifiche?m=${m}`} linkLabel={oneMonth(range) ? 'Apri le verifiche' : `Apri le verifiche di ${where(range)}`} chart={
      <LabMiniChart title="Voci per priorità" groups={[{ bars: [
        { label: CHECK_PRIORITIES.alta, value: alte, tone: 'error', format: 'n' },
        { label: CHECK_PRIORITIES.media, value: by('media'), tone: 'warning', format: 'n' },
        { label: CHECK_PRIORITIES.informativa, value: by('informativa'), tone: 'info', format: 'n' },
      ] }]} />
    }>
      <Fig label={CHECK_PRIORITIES.alta} value={String(alte)} tone={alte ? 'error' : undefined} href={`/economics/verifiche?m=${m}&priorita=alta`} />
      <Fig label={CHECK_PRIORITIES.media} value={String(by('media'))} tone={by('media') ? 'warning' : undefined} href={`/economics/verifiche?m=${m}&priorita=media`} />
      <Fig label="Completezza delle fonti" value={String(by('informativa'))} />
      <Fig label="Totale" value={String(data.items.length)} />
    </Card>
  )
}

async function AccordiCard({ today, range }: P) {
  const data = await loadLabDeals(today)
  if (!data.ok) return <Missing span="xl:col-span-3" title="Accordi" message={data.message} />
  const count = (label: string) => data.streams.filter(s => dealState(s, today).label === label).length
  const states = ['Attivo', 'Da avviare', 'Sospeso'] as const
  const stateTone: Record<(typeof states)[number], MiniTone> = { Attivo: 'success', 'Da avviare': 'info', Sospeso: 'warning' }
  const canone = (label: string) => data.streams.filter(s => dealState(s, today).label === label && s.billing === 'recurring').reduce((n, s) => n + Number(s.amount ?? 0), 0)
  const m = range.linkMonth
  return (
    <Card span="xl:col-span-3" section="accordi" title="Accordi" href={`/economics/accordi?m=${m}`} linkLabel="Apri gli accordi" chart={
      <LabMiniChart title={`Accordi per stato al ${today}`} note="Lo stato degli accordi è quello di oggi, non del periodo." groups={[
        { label: 'Numero di accordi', bars: states.map(l => ({ label: l, value: count(l), tone: stateTone[l], format: 'n' as const })) },
        { label: 'Canone mensile ricorrente', bars: states.map(l => ({ label: l, value: canone(l), tone: stateTone[l] })) },
      ]} />
    }>
      <Fig label="Attivi" value={String(count('Attivo'))} href={`/economics/accordi?m=${m}&stato=Attivo`} />
      <Fig label="Da avviare" value={String(count('Da avviare'))} href={`/economics/accordi?m=${m}&stato=${encodeURIComponent('Da avviare')}`} />
      <Fig label="Canoni mensili attivi" value={eur2(canone('Attivo'))} />
      <Fig label="Sospesi" value={String(count('Sospeso'))} href={`/economics/accordi?m=${m}&stato=Sospeso`} />
    </Card>
  )
}

async function IvaCard({ today, range }: P) {
  const data = await loadLabVat(today)
  if (!data.ok) return <Missing span="xl:col-span-3" title="IVA" message={data.message} />
  const txs = data.txs.map(t => ({ id: t.id, accountId: t.account_id, currency: data.accounts.find(a => a.id === t.account_id)?.currency ?? '', date: t.booked_on, amount: t.amount, source: t.source, kind: t.kind, payslipId: t.payslip_id ?? null, hrInvoiceId: t.hr_invoice_id ?? null, transferPairId: t.transfer_pair_id ?? null }))
  const overlaps = (key: string) => { const y = key.slice(0, 4), q = Number(key.slice(-1)); const start = `${y}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`, end = monthEnd(`${y}-${String(q * 3).padStart(2, '0')}-01`); return start <= range.upTo && end >= range.from }
  const periods = data.periods.filter(p => overlaps(p.key)).map(p => ({ ...p, payment: vatPayment(p.settlement, data.heads, data.lines, data.allocations, txs as never, today) }))
  if (!periods.length) return <Missing span="xl:col-span-3" title="IVA" message="nessuna liquidazione nel periodo" />
  const due = total(periods.map(p => num(knownAmount(p.due)))), paid = total(periods.map(p => num(knownAmount(p.payment.paid)))), res = total(periods.map(p => num(knownAmount(p.payment.residual))))
  const open = periods.find(p => p.payment.residual !== 0) ?? periods.at(-1)!
  const unit = periods.length > 1 ? `${periods.length} liquidazioni` : open.label
  return (
    <Card span="xl:col-span-3" section="iva" title={`IVA · ${unit}`} href={`/economics/iva?m=${range.linkMonth}&periodo=${encodeURIComponent(open.key)}`} linkLabel={periods.length > 1 ? `Apri l'IVA · ${open.label}` : "Apri l'IVA"} chart={
      <LabMiniChart title="Liquidazioni nel periodo" note="Per trimestre che tocca il periodo: la liquidazione è trimestrale, non si spezza per mese." groups={periods.map((p): MiniGroup => ({ label: `${p.label} · scadenza ${p.deadline}`, bars: [
        { label: 'Dovuta', value: num(knownAmount(p.due)), tone: 'info' },
        { label: 'Versata', value: num(knownAmount(p.payment.paid)), tone: 'success' },
        { label: 'Residuo', value: num(knownAmount(p.payment.residual)), tone: 'warning' },
      ] }))} />
    }>
      <Fig label={periods.length > 1 ? 'Prossima scadenza' : 'Scadenza'} value={open.deadline} />
      <Fig label={`Dovuta${cover(due)}`} value={money(due.sum)} />
      <Fig label={`Versata${cover(paid)}`} value={money(paid.sum)} />
      <Fig label={`Residuo${cover(res)}`} value={money(res.sum)} tone={res.sum ? 'warning' : undefined} />
    </Card>
  )
}

function RisorseCard({ range, parts }: { range: OverviewRange; parts: ReturnType<typeof connectionOverview>[] | null }) {
  const hr = parts ? parts.reduce((n, p) => n + p.hrInvoices, 0) : null
  const without = parts ? parts.reduce((n, p) => n + p.hrInvoicesWithoutDocument, 0) : null
  const href = `/economics/risorse?m=${range.linkMonth}&tipo=professionisti`
  return (
    <Card span="xl:col-span-3" section="risorse" title="Risorse e tasse" href={`/economics/risorse?m=${range.linkMonth}`} linkLabel={oneMonth(range) ? 'Apri persone, F24 e tasse' : `Apri persone, F24 e tasse · ${where(range)}`} chart={
      <LabMiniChart title="Fatture di collaboratori" groups={[{ bars: hr != null && without != null ? [
        { label: 'Con documento', value: hr - without, tone: 'success', format: 'n' },
        { label: 'Senza documento', value: without, tone: 'warning', format: 'n' },
      ] : [{ label: 'Fatture', value: null, tone: 'info', format: 'n' }] }]} />
    }>
      <Fig label="Fatture di collaboratori" value={hr == null ? 'n/d' : String(hr)} href={href} />
      <Fig label="Senza documento collegato" value={without == null ? 'n/d' : String(without)} tone={without ? 'warning' : undefined} href={href} />
    </Card>
  )
}

export default function LabMonthOverview({ range, today, connections }: { range: OverviewRange; today: string; connections: LabConnectionData | null }) {
  if (!range.started) return <p role="status" className="rounded-2xl border border-border bg-surface p-5 text-sm text-text-secondary">n/d · {range.label} non è ancora iniziato: nessun dato da riepilogare.</p>
  const parts = connections ? range.months.map(m => connectionOverview(connections, m)) : null
  return (
    <section aria-label={`Riepilogo · ${range.label}`} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-base font-semibold text-text-primary">Riepilogo · {range.label}</h2>
        <p className="text-2xs text-text-secondary">Ogni scheda apre la sezione sul periodo (o sull’ultimo mese, dove la sezione lavora per mese). «n/d» = fonte mancante, non zero.</p>
      </div>
      <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-12">
        <Suspense fallback={<Loading title="Banca" />}><BancaCard range={range} today={today} /></Suspense>
        <Suspense fallback={<Loading title="Fatture" />}><FattureCard range={range} today={today} /></Suspense>
        <Suspense fallback={<Loading title="Conto economico" />}><ContoCard range={range} today={today} /></Suspense>
        <Suspense fallback={<Loading span="xl:col-span-3" title="Verifiche" />}><VerificheCard range={range} today={today} /></Suspense>
        <Suspense fallback={<Loading span="xl:col-span-3" title="Accordi" />}><AccordiCard range={range} today={today} /></Suspense>
        <Suspense fallback={<Loading span="xl:col-span-3" title="IVA" />}><IvaCard range={range} today={today} /></Suspense>
        <RisorseCard range={range} parts={parts} />
      </div>
    </section>
  )
}
