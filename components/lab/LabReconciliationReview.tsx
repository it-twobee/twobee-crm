'use client'
import { useMemo, useState } from 'react'
import Link from '@/components/lab/LabLink'
import { useReconciliationPopup } from '@/components/lab/LabReconciliationProvider'
import { assessLink, linkAliases, type LinkAssessment } from '@/lib/lab-match-suggestions'
import type { ReconciliationData } from '@/lib/lab-reconciliation-types'
import { calibrazione, descriviCalibrazione } from '@/lib/lab-calibrazione'
import { eur2 } from '@/lib/money'
import { eTest } from '@/lib/ambiente'

/* §539 — Il riesame in blocco. Tutti i collegamenti già fatti — quelli del registro e quelli storici —
   in una coda, dal più dubbio al più solido: si guarda la coppia, si legge perché regge (o no), e si
   conferma, si corregge o si toglie. Quelli ad alta compatibilità si confermano insieme. */

const button = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-border-interactive px-3 text-sm text-text-primary hover:bg-surface-hover disabled:opacity-50'
const field = 'min-h-11 min-w-0 w-full rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary'
const money = (n: number, c: string) => c === 'EUR' ? eur2(n) : `${n.toFixed(2)} ${c}`
const LEVEL = { alta: 'Alta compatibilità', media: 'Da confrontare', bassa: 'Indizi deboli' } as const
const LEVEL_STYLE = { alta: 'text-success', media: 'text-warning', bassa: 'text-error' } as const
const MAX_BATCH = 25

type Pair = { txId: string; invoiceId: string; amount: number; assessment: LinkAssessment }
type Row = {
  key: string; kind: 'registro' | 'storico'; id?: string; version?: number; movementId?: string; invoiceId?: string
  verified: boolean; pairs: Pair[]; score: number; level: LinkAssessment['level']; extra: string[]
}

export default function LabReconciliationReview({ data }: { data: ReconciliationData }) {
  const open = useReconciliationPopup()
  const [show, setShow] = useState<'da_riesaminare' | 'tutti'>('da_riesaminare'), [level, setLevel] = useState(''), [kind, setKind] = useState(''), [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([]), [limit, setLimit] = useState(30), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [confirmRemove, setConfirmRemove] = useState(false)
  const tx = useMemo(() => new Map(data.movements.map(m => [m.id, m])), [data]), inv = useMemo(() => new Map(data.invoices.map(d => [d.id, d])), [data])

  const cal = useMemo(() => calibrazione(data.records, data.movements, data.invoices), [data])
  const rows = useMemo<Row[]>(() => {
    const aliases = linkAliases(data.movements, data.invoices, data.records)
    // quote totali per movimento e per fattura, su tutti i raccordi attivi: segnala chi ne ha più di quante ne contiene
    const active = data.records.filter(r => r.status === 'active')
    const perTx = new Map<string, number>(), perInvoice = new Map<string, number>()
    for (const r of active) for (const i of r.items) { perTx.set(i.tx_id, (perTx.get(i.tx_id) ?? 0) + Number(i.amount)); perInvoice.set(i.invoice_id, (perInvoice.get(i.invoice_id) ?? 0) + Number(i.amount)) }
    const pair = (txId: string, invoiceId: string, amount: number): Pair | null => {
      const m = tx.get(txId), d = inv.get(invoiceId)
      return m && d ? { txId, invoiceId, amount, assessment: assessLink(m, d, amount, aliases) } : null
    }
    const out: Row[] = []
    for (const r of active) {
      const pairs = r.items.map(i => pair(i.tx_id, i.invoice_id, Number(i.amount))).filter((p): p is Pair => !!p)
      const extra: string[] = []
      if (pairs.length < r.items.length) extra.push('Una voce del raccordo non è più leggibile nelle fonti.')
      for (const id of Array.from(new Set(r.items.map(i => i.tx_id)))) { const m = tx.get(id); if (m && (perTx.get(id) ?? 0) > Math.abs(m.signedAmount) + 0.005) extra.push(`Le quote sul movimento «${m.label}» superano il suo importo.`) }
      for (const id of Array.from(new Set(r.items.map(i => i.invoice_id)))) { const d = inv.get(id); if (d?.total != null && (perInvoice.get(id) ?? 0) > Math.abs(d.total) + 0.005) extra.push(`Le quote sulla fattura «${d.label}» superano il suo totale.`) }
      const score = pairs.length && !extra.length ? Math.min(...pairs.map(p => p.assessment.score)) : Math.min(...pairs.map(p => p.assessment.score), 30)
      out.push({ key: r.id, kind: 'registro', id: r.id, version: r.version, verified: !!r.verified_at, pairs, score, level: score >= 80 ? 'alta' : score >= 60 ? 'media' : 'bassa', extra })
    }
    for (const l of data.legacy) {
      const m = tx.get(l.movementId), p = pair(l.movementId, l.invoiceId, m ? Math.abs(m.signedAmount) : 0)
      if (!p) continue
      out.push({ key: `storico:${l.movementId}:${l.invoiceId}`, kind: 'storico', movementId: l.movementId, invoiceId: l.invoiceId, verified: false, pairs: [p], score: p.assessment.score, level: p.assessment.level,
        extra: ['Collegamento precedente al registro: nessuna quota, nessuna verifica registrata.'] })
    }
    return out.sort((a, b) => a.score - b.score || a.key.localeCompare(b.key))
  }, [data, tx, inv])

  const q = query.trim().toLocaleLowerCase('it')
  const shown = rows.filter(r => (show === 'tutti' || !r.verified) && (!level || r.level === level) && (!kind || r.kind === kind)
    && (!q || r.pairs.some(p => `${tx.get(p.txId)?.label ?? ''} ${inv.get(p.invoiceId)?.label ?? ''} ${p.amount}`.toLocaleLowerCase('it').includes(q))))
  const openRows = rows.filter(r => !r.verified)
  const solidIds = openRows.filter(r => r.kind === 'registro' && r.level === 'alta' && !r.extra.length).map(r => r.key)
  const chosen = rows.filter(r => selected.includes(r.key))
  const chosenRegistry = chosen.filter(r => r.kind === 'registro'), chosenLegacy = chosen.filter(r => r.kind === 'storico')
  const toggle = (key: string) => { setSelected(s => s.includes(key) ? s.filter(k => k !== key) : [...s, key]); setConfirmRemove(false) }

  const send = async (operation: 'verify' | 'cancel' | 'unlink_legacy', list: Row[]) => {
    if (busy || !list.length) return
    setBusy(true); setMessage(''); setConfirmRemove(false)
    const done: string[] = []; let problem = ''
    try {
      const command = crypto.randomUUID()
      for (let i = 0; i < list.length; i += MAX_BATCH) {
        const part = list.slice(i, i + MAX_BATCH)
        const items = part.map(r => operation === 'unlink_legacy' ? { movementId: r.movementId, invoiceId: r.invoiceId } : { id: r.id, version: r.version })
        const response = await fetch('/api/economics/reconciliations/review', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: i === 0 ? command : crypto.randomUUID(), operation, items }) })
        const body = await response.json().catch(() => ({}))
        if (!response.ok) { problem = body.message ?? 'Operazione non riuscita.'; break }
        done.push(...part.map(r => r.key))
        if (body.failed?.length) { problem = body.message; break }
      }
    } catch { problem = 'Esito non disponibile: ricarica il registro prima di riprovare.' }
    setMessage(problem || `${done.length} ${operation === 'verify' ? 'collegamenti verificati' : 'collegamenti rimossi'}.`)
    setSelected([]); setBusy(false)
    window.dispatchEvent(new Event('lab-reconciliations-updated'))
  }

  const [resetText, setResetText] = useState(''), [resetting, setResetting] = useState(false), [resetMessage, setResetMessage] = useState('')
  const reset = async () => {
    setResetting(true); setResetMessage('')
    try {
      const command = crypto.randomUUID(); let last = Infinity
      for (let round = 0; round < 40; round++) {
        const response = await fetch('/api/economics/reconciliations/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: round === 0 ? command : crypto.randomUUID(), conferma: 'SCOLLEGA TUTTO' }) })
        const body = await response.json().catch(() => ({}))
        if (!response.ok) { setResetMessage(body.message ?? 'Operazione non riuscita.'); break }
        setResetMessage(body.message)
        if (!body.rimasti || body.rimasti >= last) { if (body.rimasti) setResetMessage(`${body.message} ${body.problemi?.[0] ?? ''}`); break }
        last = body.rimasti
      }
    } catch { setResetMessage('Esito non disponibile: ricarica prima di riprovare.') }
    setResetting(false); setResetText(''); window.dispatchEvent(new Event('lab-reconciliations-updated'))
  }
  if (!data.ready) return <p role="alert" className="rounded-xl bg-warning-dim p-4 text-sm text-warning">{data.setupMessage ?? 'Il registro dei raccordi non è attivo: il riesame si apre quando lo è.'}</p>
  return <section aria-label="Riesame dei raccordi" className="space-y-4">
    <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
      <div><h2 className="text-lg font-semibold">Riesame di tutto il passato</h2>
        <p className="mt-1 text-sm text-text-secondary">{rows.length} collegamenti già fatti · {openRows.length} da riesaminare · {rows.length - openRows.length} già verificati. In cima i più dubbi: leggi perché una coppia regge o no, poi conferma, correggi o togli. I punteggi ordinano gli indizi; il peso vero lo dice il tuo storico, qui sotto.</p>
        <ul className="mt-2 space-y-0.5 text-2xs text-text-secondary">{(['alta', 'media', 'bassa'] as const).map(k => <li key={k}><strong className={LEVEL_STYLE[k]}>{LEVEL[k]}</strong> — {descriviCalibrazione(cal[k])}</li>)}</ul></div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !solidIds.length} className={button} onClick={() => setSelected(solidIds.slice(0, 200))}>Seleziona i solidi ({solidIds.length})</button>
        <button type="button" disabled={busy || !chosenRegistry.length} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold disabled:opacity-50" onClick={() => void send('verify', chosenRegistry)}>{busy ? 'Un attimo…' : `Conferma i selezionati (${chosenRegistry.length})`}</button>
        {!confirmRemove
          ? <button type="button" disabled={busy || !chosen.length} className={button} onClick={() => setConfirmRemove(true)}>Rimuovi i selezionati ({chosen.length})</button>
          : <span className="flex flex-wrap items-center gap-2 rounded-xl bg-warning-dim px-3 py-2 text-sm text-warning">Togliere {chosen.length} collegamenti libera le quote; movimenti e fatture restano.
            <button type="button" disabled={busy} className={button} onClick={async () => { await send('cancel', chosenRegistry); await send('unlink_legacy', chosenLegacy) }}>Sì, rimuovi</button>
            <button type="button" className={button} onClick={() => setConfirmRemove(false)}>Annulla</button></span>}
        {selected.length > 0 && <button type="button" className="min-h-9 text-2xs text-gold-text underline" onClick={() => setSelected([])}>Azzera la selezione</button>}
      </div>
      {message && <p role="status" className="text-sm text-text-secondary">{message}</p>}
    </div>
    {eTest() && <details className="rounded-2xl border border-border bg-surface p-4"><summary className="cursor-pointer text-sm font-semibold text-gold-text">Ricomincia da zero (solo copia di test)</summary>
      <div className="mt-3 space-y-2"><p className="text-sm text-text-secondary">Annulla tutti i raccordi del registro e toglie i vecchi collegamenti diretti movimento→fattura. Non cancella movimenti, fatture, righe del conto economico, quote né cedolini: la cronologia resta. Poi si ricostruisce dal popup, un raccordo alla volta, dal più pertinente.</p>
        <label className="block text-2xs text-text-secondary">Per confermare scrivi SCOLLEGA TUTTO<input value={resetText} onChange={e => setResetText(e.target.value)} className={`mt-1 ${field}`} autoComplete="off" /></label>
        <button type="button" disabled={resetting || resetText !== 'SCOLLEGA TUTTO'} onClick={() => void reset()} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold disabled:opacity-50">{resetting ? 'Scollego…' : 'Scollega tutti i pagamenti dalle fatture'}</button>
        {resetMessage && <p role="status" className="text-sm text-text-secondary">{resetMessage}</p>}</div></details>}
    <div className="grid gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-2xs text-text-secondary">Cerca movimento o fattura<input value={query} maxLength={200} onChange={e => { setQuery(e.target.value); setLimit(30) }} className={`mt-1 ${field}`} /></label>
      <label className="text-2xs text-text-secondary">Mostra<select value={show} onChange={e => setShow(e.target.value as typeof show)} className={`mt-1 ${field}`}><option value="da_riesaminare">Da riesaminare</option><option value="tutti">Anche i già verificati</option></select></label>
      <label className="text-2xs text-text-secondary">Compatibilità<select value={level} onChange={e => setLevel(e.target.value)} className={`mt-1 ${field}`}><option value="">Tutte</option><option value="bassa">Indizi deboli</option><option value="media">Da confrontare</option><option value="alta">Alta compatibilità</option></select></label>
      <label className="text-2xs text-text-secondary">Origine<select value={kind} onChange={e => setKind(e.target.value)} className={`mt-1 ${field}`}><option value="">Registro e storici</option><option value="registro">Registro</option><option value="storico">Collegamenti storici</option></select></label>
    </div>
    <p role="status" className="text-sm text-text-secondary">{shown.length} collegamenti nei filtri.</p>
    <ul className="space-y-3">{shown.slice(0, limit).map(r => <li key={r.key} className={`rounded-2xl border bg-surface p-4 space-y-3 ${selected.includes(r.key) ? 'border-border-strong' : 'border-border'}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <label className="flex min-h-11 cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1" checked={selected.includes(r.key)} onChange={() => toggle(r.key)} aria-label="Seleziona questo collegamento" />
          <span><span className={`text-sm font-semibold ${LEVEL_STYLE[r.level]}`}>{LEVEL[r.level]} · {r.score}/100</span>
            <span className="block text-2xs text-text-secondary">{descriviCalibrazione(cal[r.level])}</span><span className="block text-2xs text-text-secondary">{r.kind === 'storico' ? 'Collegamento storico' : r.verified ? 'Registro · verificato' : 'Registro · da verificare'}{r.pairs.length > 1 ? ` · ${r.pairs.length} quote` : ''}</span></span></label>
      </div>
      <ul className="space-y-2">{r.pairs.map(p => { const m = tx.get(p.txId), d = inv.get(p.invoiceId)
        return <li key={`${p.txId}:${p.invoiceId}`} className="space-y-1 rounded-xl bg-surface-hover p-3 text-sm">
          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            <Link href={m?.href ?? '/economics/banca'} className="break-words text-gold-text underline">{m ? `${m.label} · ${m.date}` : 'Movimento'}</Link><span aria-hidden className="text-text-tertiary">→</span>
            <Link href={d?.href ?? '/economics/fatturazione'} className="break-words text-gold-text underline">{d ? `${d.label} · ${d.date}` : 'Fattura'}</Link>
            <span aria-hidden /></div>
          <dl className="grid gap-2 rounded-lg border border-border p-2 text-2xs sm:grid-cols-4">
            <div><dt className="text-text-secondary">Movimento bancario</dt><dd className="text-sm font-semibold tabular-nums text-text-primary">{m ? money(Math.abs(m.signedAmount), m.currency) : 'n/d'}</dd></div>
            <div><dt className="text-text-secondary">Totale fattura</dt><dd className="text-sm font-semibold tabular-nums text-text-primary">{d?.total != null ? money(Math.abs(d.total), d.currency) : 'n/d'}</dd></div>
            <div><dt className="text-text-secondary">Quota collegata</dt><dd className="text-sm font-semibold tabular-nums text-text-primary">{money(p.amount, m?.currency ?? '')}</dd></div>
            <div><dt className="text-text-secondary">Differenza movimento − fattura</dt>{m && d?.total != null ? (() => { const diff = Math.round((Math.abs(m.signedAmount) - Math.abs(d.total)) * 100) / 100; return <dd className={`text-sm font-semibold tabular-nums ${diff === 0 ? 'text-success' : 'text-warning'}`}>{diff === 0 ? 'Nessuna' : `${diff > 0 ? '+' : '−'}${money(Math.abs(diff), m.currency)}`}</dd> })() : <dd className="text-sm text-text-secondary">n/d</dd>}</div>
          </dl>
          <p className="text-2xs text-text-secondary">{p.assessment.reasons.slice(0, 3).join(' · ') || 'Nessun indizio a favore.'}</p>
          {p.assessment.warnings.length > 0 && <p className="text-2xs text-warning">{p.assessment.warnings.join(' · ')}</p>}
        </li> })}</ul>
      {r.extra.map(w => <p key={w} className="text-2xs text-warning">{w}</p>)}
      <div className="flex flex-wrap gap-2">
        {r.kind === 'registro'
          ? <>{!r.verified && <button type="button" disabled={busy} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold disabled:opacity-50" onClick={() => void send('verify', [r])}>Conferma</button>}
            <button type="button" className={button} onClick={() => open?.({ editId: r.id })}>Correggi</button>
            <button type="button" className={button} onClick={() => open?.({ editId: r.id, operation: 'cancel' })}>Rimuovi</button></>
          : <><button type="button" className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold" onClick={() => open?.({ adoptMovement: r.movementId })}>Acquisisci nel registro</button>
            <button type="button" disabled={busy} className={button} onClick={() => void send('unlink_legacy', [r])}>Scollega</button></>}
      </div>
    </li>)}</ul>
    {shown.length > limit && <button type="button" className={button} onClick={() => setLimit(limit + 30)}>Mostra altri 30</button>}
    {!shown.length && <p className="rounded-xl border border-border p-4 text-sm text-text-secondary">Niente da riesaminare con questi filtri. {rows.length - openRows.length > 0 ? 'Scegli «Anche i già verificati» per rivederli.' : ''}</p>}
  </section>
}
