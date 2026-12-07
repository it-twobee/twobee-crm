import Link from 'next/link'
import { AlertTriangle, CheckCircle2, CircleDashed, ArrowUpRight } from 'lucide-react'
import { hasLabAccess } from '@/lib/lab-guard'
import { romeToday } from '@/lib/lab-bank'
import { loadChainSources, chainForClient } from '@/lib/client-chain-load'
import { eur2 } from '@/lib/money'
import ClientLedger from './ClientLedger'

/* La catena del cliente, in testa alla scheda Economics: accordi, fatture emesse e movimenti
   bancari riconducibili alla sua ragione sociale. Solo super admin (la lettura è del Laboratorio). */

const STATE_LABEL = { concordato: 'Concordato', fatturato: 'Fatturato', confermato: 'Confermato' } as const
const STATE_TONE = { concordato: 'bg-surface-active text-text-secondary', fatturato: 'bg-warning-dim text-warning', confermato: 'bg-success-dim text-success' } as const
const INV_LABEL = { pagata: 'Pagata', in_ritardo: 'In ritardo', in_attesa: 'In attesa', verifica: 'Da verificare' } as const
const INV_TONE = { pagata: 'text-success', in_ritardo: 'text-error', in_attesa: 'text-text-secondary', verifica: 'text-warning' } as const
const bankLink = (id: string, account: string | undefined, date: string) => `/economics/banca?m=${date.slice(0, 7)}-01${account ? `&conto=${encodeURIComponent(account)}` : ''}&movimento=${encodeURIComponent(id)}#movimento-${encodeURIComponent(id)}`

export default async function ClientChainPanel({ clientId }: { clientId: string }) {
  if (!(await hasLabAccess())) return null
  const today = romeToday()
  const src = await loadChainSources(today).catch(() => null)
  if (!src || !src.ok) return <section className="rounded-2xl border border-border bg-surface p-4"><h2 className="text-base font-semibold text-text-primary">Catena del cliente</h2><p role="alert" className="mt-2 text-2xs text-warning">n/d · {src && !src.ok ? src.message : 'fonti non disponibili'}</p></section>
  const c = chainForClient(src, clientId)
  if (!c) return null
  const accounts = new Map(src.input.txs.map(t => [t.id, t.account_id]))
  return (
    <section aria-labelledby="chain-t" className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 id="chain-t" className="text-base font-semibold text-text-primary">Catena del cliente</h2>
          <p className="mt-1 text-2xs text-text-secondary">Cliente → accordo → progetti → economics → fattura → banca. Le fatture e i movimenti sono quelli della ragione sociale ({c.names.join(' · ') || 'nessun nome'}).</p></div>
        <Link href="/economics/catena" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold">Raccorda <ArrowUpRight className="h-4 w-4" aria-hidden /></Link>
      </header>

      <details className="group rounded-xl border border-border">
        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3 text-2xs text-text-secondary">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">{c.steps.map(s => (
            <span key={s.key} className="inline-flex items-center gap-1">
              {s.ok === true ? <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-label="a posto" /> : s.ok === false ? <AlertTriangle className="h-3.5 w-3.5 text-warning" aria-label="da sistemare" /> : <CircleDashed className="h-3.5 w-3.5 text-text-tertiary" aria-label="n/d" />}{s.label}
            </span>))}</span>
          <span className="text-text-tertiary group-open:hidden">Dettagli</span><span className="hidden text-text-tertiary group-open:inline">Chiudi</span>
        </summary>
        <ol className="grid gap-2 border-t border-border p-3 sm:grid-cols-3 xl:grid-cols-6">{c.steps.map(s => (
          <li key={s.key} className="text-2xs leading-4 text-text-secondary"><span className="font-semibold text-text-primary">{s.label}</span><br />{s.detail}</li>))}</ol>
      </details>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-text-primary">Accordi</h3>
        {c.accordi.length === 0 ? <p className="text-2xs text-text-secondary">Nessun accordo attivo.</p> : <ul className="space-y-2">{c.accordi.map(a => (
          <li key={a.stream.id} className="rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 text-sm font-medium text-text-primary">{a.stream.label || 'Accordo'} <span className="text-2xs font-normal text-text-secondary">· {a.stream.billing === 'recurring' ? 'mensile' : 'una tantum'} · {a.stream.amount != null ? eur2(Number(a.stream.amount)) : 'importo n/d'}</span></p>
              <span className={`rounded-full px-2.5 py-1 text-2xs font-semibold ${STATE_TONE[a.confirmation.state]}`}>{STATE_LABEL[a.confirmation.state]}</span>
            </div>
            <p className="mt-1 text-2xs text-text-secondary">{a.confirmation.state === 'concordato' && a.confirmation.toLink === 0 ? 'Deciso a voce: nessuna fattura emessa sulle righe già dovute.' : `${a.confirmation.invoiced} fatture · ${a.confirmation.paid} incassate${a.confirmation.late ? ` · ${a.confirmation.late} in ritardo (fino a ${a.confirmation.maxDays} giorni)` : ''}${a.confirmation.toLink ? ` · ${a.confirmation.toLink} righe con la fattura emessa ma non ancora agganciata (si collegano da «Raccorda»)` : ''}${a.confirmation.withoutInvoiceReal ? ` · ${a.confirmation.withoutInvoiceReal} righe dovute senza fattura emessa` : ''}`}</p>
            <p className="mt-1 flex flex-wrap gap-1.5">{a.projects.length ? a.projects.map(p => <Link key={p.id} href={`/progetti/${p.id}`} className="rounded-lg bg-surface-active px-2 py-1 text-2xs text-gold-text hover:underline">{p.name}</Link>) : <span className="text-2xs text-warning">Nessun progetto in questo accordo</span>}</p>
          </li>))}</ul>}
        {c.unmatchedProjects.length > 0 && <p className="text-2xs text-warning">Progetti fuori da un accordo: {c.unmatchedProjects.map(p => p.name).join(', ')}.</p>}
      </div>

      <ClientLedger
        cancelled={c.cancelled.map(x => `${x.number} (${eur2(x.taxable)})`).join(', ')}
        invoices={c.invoices.map(({ invoice: i, state, linkedToLine }) => ({ id: i.id, number: i.number, issuedOn: i.issuedOn, due: state.due, taxable: i.taxable, total: i.total, state: state.state, days: state.days, linkedToLine, href: `/economics/fatturazione?documento=${encodeURIComponent(i.id)}` }))}
        txs={c.txs.map(({ tx, reconciled, byName }) => ({ id: tx.id, date: tx.booked_on, label: tx.counterparty || tx.description.slice(0, 80), amount: tx.amount, status: reconciled ? 'raccordato' as const : byName ? 'nome' as const : 'da_raccordare' as const, href: bankLink(tx.id, accounts.get(tx.id), tx.booked_on) }))} />
      {c.candidates.length > 0 && <p className="text-2xs text-info">{c.candidates.length} {c.candidates.length === 1 ? 'entrata corrisponde' : 'entrate corrispondono'} a una fattura per nome e importo, senza alternative: si raccordano in automatico dal pulsante «Raccorda».</p>}
    </section>
  )
}
