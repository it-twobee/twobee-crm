'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react'
import { eur2 } from '@/lib/money'

export type LedgerInvoice = { id: string; number: string; issuedOn: string; due: string; taxable: number; total: number; state: 'pagata' | 'in_ritardo' | 'in_attesa' | 'verifica'; days: number; linkedToLine: boolean; href: string }
export type LedgerTx = { id: string; date: string; label: string; amount: number; status: 'raccordato' | 'nome' | 'da_raccordare'; href: string }

const INV_LABEL = { pagata: 'Pagata', in_ritardo: 'In ritardo', in_attesa: 'In attesa', verifica: 'Da verificare' } as const
const INV_TONE = { pagata: 'bg-success-dim text-success', in_ritardo: 'bg-error-dim text-error', in_attesa: 'bg-surface-active text-text-secondary', verifica: 'bg-warning-dim text-warning' } as const
const TX_LABEL = { raccordato: 'Raccordato', nome: 'Per nome', da_raccordare: 'Da raccordare' } as const
const TX_TONE = { raccordato: 'bg-success-dim text-success', nome: 'bg-warning-dim text-warning', da_raccordare: 'bg-warning-dim text-warning' } as const
const norm = (s: string) => s.toLocaleLowerCase('it').normalize('NFD').replace(/[̀-ͯ]/g, '')

type Dir = 'asc' | 'desc'
function useSort<K extends string>(initial: K) {
  const [key, setKey] = useState<K>(initial), [dir, setDir] = useState<Dir>('desc')
  const toggle = (k: K) => { if (k === key) setDir(d => d === 'asc' ? 'desc' : 'asc'); else { setKey(k); setDir(k === 'issuedOn' || k === ('date' as K) ? 'desc' : 'asc') } }
  return { key, dir, toggle }
}

function Th<K extends string>({ k, label, sort, right }: { k: K; label: string; sort: ReturnType<typeof useSort<K>>; right?: boolean }) {
  const on = sort.key === k
  return <th scope="col" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={`px-3 py-2 font-medium ${right ? 'text-right' : ''}`}>
    <button type="button" onClick={() => sort.toggle(k)} className={`inline-flex min-h-8 items-center gap-1 rounded-md hover:text-text-primary ${on ? 'text-text-primary' : ''}`}>
      {label}{on ? (sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />) : <ArrowUpDown className="h-3 w-3 opacity-40" aria-hidden />}
    </button></th>
}

const chip = (on: boolean) => `inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-2xs font-medium transition-colors ${on ? 'border-gold bg-gold text-on-gold' : 'border-border text-text-secondary hover:bg-surface-hover'}`

export default function ClientLedger({ invoices, txs, cancelled }: { invoices: LedgerInvoice[]; txs: LedgerTx[]; cancelled: string }) {
  const [tab, setTab] = useState<'fatture' | 'movimenti'>('fatture')
  const [q, setQ] = useState('')
  const [invFilter, setInvFilter] = useState<'tutte' | LedgerInvoice['state']>('tutte')
  const [txFilter, setTxFilter] = useState<'tutti' | 'entrate' | 'uscite' | LedgerTx['status']>('tutti')
  const invSort = useSort<'number' | 'issuedOn' | 'due' | 'taxable' | 'total' | 'state'>('issuedOn')
  const txSort = useSort<'date' | 'label' | 'amount' | 'status'>('date')

  const invRows = useMemo(() => {
    const needle = norm(q.trim())
    const rows = invoices.filter(i => (invFilter === 'tutte' || i.state === invFilter) && (!needle || norm(`${i.number} ${i.issuedOn} ${i.due} ${i.total} ${eur2(i.total)} ${INV_LABEL[i.state]}`).includes(needle)))
    const m = invSort.dir === 'asc' ? 1 : -1
    return rows.sort((a, b) => m * (invSort.key === 'total' ? a.total - b.total : invSort.key === 'taxable' ? a.taxable - b.taxable : invSort.key === 'state' ? INV_LABEL[a.state].localeCompare(INV_LABEL[b.state]) : String(a[invSort.key]).localeCompare(String(b[invSort.key]), 'it', { numeric: true })))
  }, [invoices, q, invFilter, invSort.key, invSort.dir])
  const txRows = useMemo(() => {
    const needle = norm(q.trim())
    const rows = txs.filter(t => (txFilter === 'tutti' || (txFilter === 'entrate' ? t.amount > 0 : txFilter === 'uscite' ? t.amount < 0 : t.status === txFilter)) && (!needle || norm(`${t.label} ${t.date} ${t.amount} ${eur2(t.amount)} ${TX_LABEL[t.status]}`).includes(needle)))
    const m = txSort.dir === 'asc' ? 1 : -1
    return rows.sort((a, b) => m * (txSort.key === 'amount' ? a.amount - b.amount : String(a[txSort.key]).localeCompare(String(b[txSort.key]), 'it', { numeric: true })))
  }, [txs, q, txFilter, txSort.key, txSort.dir])

  const count = (s: LedgerInvoice['state']) => invoices.filter(i => i.state === s).length
  const sumInv = invRows.reduce((t, i) => t + i.total, 0), sumTaxable = invRows.reduce((t, i) => t + i.taxable, 0), sumTx = txRows.reduce((t, x) => t + x.amount, 0)
  const open = invoices.filter(i => i.state !== 'pagata').reduce((t, i) => t + i.total, 0)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Fatture e movimenti" className="inline-flex rounded-xl border border-border bg-background p-0.5">
          {([['fatture', `Fatture emesse · ${invoices.length}`], ['movimenti', `Movimenti in banca · ${txs.length}`]] as const).map(([k, l]) => (
            <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => { setTab(k); setQ('') }}
              className={`min-h-9 rounded-lg px-3 text-2xs font-semibold ${tab === k ? 'bg-surface-active text-text-primary' : 'text-text-secondary hover:text-text-primary'}`}>{l}</button>))}
        </div>
        <label className="relative block w-full sm:w-64">
          <span className="sr-only">Cerca</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" aria-hidden />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={tab === 'fatture' ? 'Cerca numero, data, importo…' : 'Cerca controparte, data, importo…'}
            className="min-h-9 w-full rounded-xl border border-border-interactive bg-background pl-9 pr-3 text-sm text-text-primary placeholder:text-text-tertiary" />
        </label>
      </div>

      {tab === 'fatture' ? <>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={chip(invFilter === 'tutte')} onClick={() => setInvFilter('tutte')}>Tutte · {invoices.length}</button>
          {(['pagata', 'in_attesa', 'in_ritardo', 'verifica'] as const).map(s => count(s) > 0 && <button key={s} type="button" className={chip(invFilter === s)} onClick={() => setInvFilter(s)}>{INV_LABEL[s]} · {count(s)}</button>)}
          <span className="ml-auto text-2xs text-text-secondary">{open > 0 ? `Da incassare ${eur2(open)}` : 'Tutto incassato'}</span>
        </div>
        {invoices.length === 0 ? <p className="rounded-xl border border-dashed border-border p-4 text-center text-2xs text-text-secondary">Nessuna fattura emessa a questo cliente.</p> : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="bg-surface-hover/50 text-2xs text-text-secondary"><tr>
                <Th k="number" label="Fattura" sort={invSort} /><Th k="issuedOn" label="Emessa" sort={invSort} /><Th k="due" label="Scadenza" sort={invSort} /><Th k="taxable" label="Imponibile (IVA esclusa)" sort={invSort} right /><Th k="total" label="Totale (IVA inclusa)" sort={invSort} right /><Th k="state" label="Stato" sort={invSort} /></tr></thead>
              <tbody>{invRows.map(i => (
                <tr key={i.id} className="border-t border-border hover:bg-surface-hover/40">
                  <th scope="row" className="px-3 py-2 font-normal"><Link href={i.href} className="font-medium text-gold-text hover:underline">{i.number}</Link>{!i.linkedToLine && <span className="ml-2 rounded-md bg-warning-dim px-1.5 py-0.5 text-2xs text-warning" title="Nessun accordo del cliente prevede di fatturare in questo mese">senza accordo</span>}</th>
                  <td className="px-3 py-2 tabular-nums text-text-secondary">{i.issuedOn}</td>
                  <td className="px-3 py-2 tabular-nums text-text-secondary">{i.due}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-text-primary">{eur2(i.taxable)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-text-secondary">{eur2(i.total)}</td>
                  <td className="px-3 py-2"><span className={`rounded-full px-2.5 py-0.5 text-2xs font-semibold ${INV_TONE[i.state]}`}>{INV_LABEL[i.state]}{i.state === 'in_ritardo' ? ` · ${i.days} gg` : ''}</span></td>
                </tr>))}
                {invRows.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-2xs text-text-secondary">Nessuna fattura con questi filtri.</td></tr>}</tbody>
              {invRows.length > 0 && <tfoot><tr className="border-t border-border bg-surface-hover/30 text-2xs text-text-secondary"><td className="px-3 py-2" colSpan={3}>{invRows.length} {invRows.length === 1 ? 'fattura' : 'fatture'}</td><td className="px-3 py-2 text-right font-semibold tabular-nums text-text-primary">{eur2(sumTaxable)}</td><td className="px-3 py-2 text-right font-semibold tabular-nums text-text-primary">{eur2(sumInv)}</td><td /></tr></tfoot>}
            </table>
          </div>)}
        {cancelled && <p className="text-2xs text-text-tertiary">Stornate da nota di credito (fuori da elenco e totali): {cancelled}.</p>}
      </> : <>
        <div className="flex flex-wrap items-center gap-2">
          {([['tutti', 'Tutti'], ['entrate', 'Entrate'], ['uscite', 'Uscite'], ['raccordato', 'Raccordati'], ['da_raccordare', 'Da raccordare']] as const).map(([k, l]) => <button key={k} type="button" className={chip(txFilter === k)} onClick={() => setTxFilter(k)}>{l}</button>)}
        </div>
        {txs.length === 0 ? <p className="rounded-xl border border-dashed border-border p-4 text-center text-2xs text-text-secondary">Nessun movimento riconosciuto. Se in banca compare con un altro nome, aggiungilo in Anagrafica → «Nomi in banca».</p> : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[30rem] text-left text-sm">
              <thead className="bg-surface-hover/50 text-2xs text-text-secondary"><tr><Th k="date" label="Data" sort={txSort} /><Th k="label" label="Controparte" sort={txSort} /><Th k="amount" label="Importo (IVA inclusa)" sort={txSort} right /><Th k="status" label="Raccordo" sort={txSort} /></tr></thead>
              <tbody>{txRows.map(t => (
                <tr key={t.id} className="border-t border-border hover:bg-surface-hover/40">
                  <td className="px-3 py-2 tabular-nums text-text-secondary"><Link href={t.href} className="hover:underline">{t.date}</Link></td>
                  <td className="max-w-[18rem] truncate px-3 py-2 text-text-primary" title={t.label}>{t.label}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${t.amount < 0 ? 'text-error' : 'text-text-primary'}`}>{eur2(t.amount)}</td>
                  <td className="px-3 py-2"><span className={`rounded-full px-2.5 py-0.5 text-2xs font-semibold ${TX_TONE[t.status]}`}>{TX_LABEL[t.status]}</span></td>
                </tr>))}
                {txRows.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-2xs text-text-secondary">Nessun movimento con questi filtri.</td></tr>}</tbody>
              {txRows.length > 0 && <tfoot><tr className="border-t border-border bg-surface-hover/30 text-2xs text-text-secondary"><td className="px-3 py-2" colSpan={2}>{txRows.length} movimenti</td><td className="px-3 py-2 text-right font-semibold tabular-nums text-text-primary">{eur2(sumTx)}</td><td /></tr></tfoot>}
            </table>
          </div>)}
      </>}
    </div>
  )
}
