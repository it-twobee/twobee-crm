'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { X, Search, ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import Link from '@/components/lab/LabLink'
import { chainedPlan, matchingPlan, type MatchMovement, type MatchDocument } from '@/lib/lab-matching'
import type { ReconciliationData } from '@/lib/lab-reconciliation-types'
import type { ReconciliationRequest } from '@/components/lab/LabReconciliationProvider'
import { suggestReconciliations, type MatchSuggestion } from '@/lib/lab-match-suggestions'
import { eur2 } from '@/lib/money'
import type { ProveDocumento } from '@/lib/prove-documento'
import { useReconciliationPopup } from '@/components/lab/LabReconciliationProvider'
import { calibrazione, descriviCalibrazione } from '@/lib/lab-calibrazione'
import { markNoMatch, pairTransfers, updateTx } from '@/app/actions/bank'
import { leggiRiferimenti, scollegaRiferimenti, type RiferimentoLegame } from '@/app/actions/lab-scollega'
const field = 'min-h-11 min-w-0 w-full rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary'
const button = 'min-h-11 rounded-xl border border-border-interactive px-3 text-sm text-text-primary hover:bg-surface-hover disabled:opacity-50'
const money = (v: number | null, c: string) => v == null ? 'Non utilizzabile' : c === 'EUR' ? eur2(v) : `${v.toFixed(2)} ${c}`
type Filter = { q: string; from: string; to: string; account: string; side: string; all: boolean; riscontro: '' | 'con' | 'senza' }
const empty: Filter = { q: '', from: '', to: '', account: '', side: '', all: false, riscontro: '' }
/* Il colore dice dove vanno i soldi, uguale nelle due colonne: verde entra, arancio esce. Così si abbina verde con verde.
   Il verso è anche scritto e disegnato: non si legge dal solo colore. */
const entra = (row: MatchMovement | MatchDocument) => ('signedAmount' in row ? row.signedAmount : row.direction) > 0
function Verso({ row }: { row: MatchMovement | MatchDocument }) {
  const dentro = entra(row), Icona = dentro ? ArrowDownLeft : ArrowUpRight
  const testo = 'signedAmount' in row ? dentro ? 'Entrata · ricevuto' : 'Uscita · pagato'
    : row.side === 'emessa' ? dentro ? 'Emessa · da incassare' : 'Emessa · da rimborsare'
    : dentro ? 'Ricevuta · a nostro credito' : 'Ricevuta · da pagare'
  return <span className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-2xs font-semibold ${dentro ? 'bg-success-dim text-success' : 'bg-orange-dim text-orange'}`}><Icona aria-hidden className="h-3.5 w-3.5" />{testo}</span>
}
const titolo = (row: MatchMovement | MatchDocument) => 'signedAmount' in row ? row.label : row.label.replace(/^(Emessa|Ricevuta) /, '')
const VERSI = [[['', 'Tutti'], ['in', 'Entrate'], ['out', 'Uscite']], [['', 'Tutte'], ['emessa', 'Emesse'], ['ricevuta', 'Ricevute']]] as const
export default function LabReconciliationPopup({ request, onClose, onSaved }: { request: ReconciliationRequest; onClose: () => void; onSaved: () => void }) {
  const openAnother = useReconciliationPopup()
  const review = useRef<HTMLDetailsElement>(null)
  const dialog = useRef<HTMLDialogElement>(null), search = useRef<HTMLInputElement>(null), intent = useRef({ signature: '', command: '' }), initial = useRef('')
  const [data, setData] = useState<ReconciliationData | null>(null), [error, setError] = useState(''), [loading, setLoading] = useState(true), [pending, setPending] = useState(false), [discard, setDiscard] = useState(false)
  const [movements, setMovements] = useState<string[]>([]), [invoices, setInvoices] = useState<string[]>([]), [note, setNote] = useState('')
  const [left, setLeft] = useState<Filter>(empty), [right, setRight] = useState<Filter>(empty), [limits, setLimits] = useState([40, 40]), [tab, setTab] = useState<'movimenti' | 'fatture'>('movimenti')
  const [workspace, setWorkspace] = useState<'guidata' | 'suggestions' | 'lists'>(request.editId || request.adoptMovement || request.operation && request.operation !== 'save' ? 'lists' : request.movementId || request.documentId ? 'suggestions' : 'guidata')
  const [period, setPeriod] = useState({ month: '', day: '' })
  const [queue, setQueue] = useState<{ movements: string[]; invoices: string[] }[]>([]), [savingQueue, setSavingQueue] = useState(false), [queueMessage, setQueueMessage] = useState('')
  const [skipped, setSkipped] = useState<string[]>([]), [savingGuided, setSavingGuided] = useState(false), [guidedDone, setGuidedDone] = useState(0)
  const [proposalLimit, setProposalLimit] = useState(6), [appliedProposal, setAppliedProposal] = useState<string | null>(null)
  const operation = request.operation ?? 'save', readOnly = operation !== 'save'
  const load = async (preserve = false) => {
    setLoading(true); setError(''); setAppliedProposal(null)
    try {
      const p = new URLSearchParams({ ...(request.editId ? { edit: request.editId } : {}), ...(request.adoptMovement ? { adopt: request.adoptMovement } : {}), ...(request.movementId ? { movement: request.movementId } : {}) })
      const response = await fetch(`/api/economics/reconciliations?${p}`, { cache: 'no-store' }); const body = await response.json()
      if (!response.ok) throw new Error(body.message)
      const next = body as ReconciliationData
      const focusedMovement = next.movements.find(m => m.id === request.movementId)
      const usableFocus = focusedMovement && !focusedMovement.why && (focusedMovement.available ?? 0) > 0
      const ms = next.pairs.length ? Array.from(new Set(next.pairs.map(p => p.movementId))) : usableFocus ? [focusedMovement.id] : next.adoptMovement ? [next.adoptMovement] : []
      const ds = next.pairs.length ? Array.from(new Set(next.pairs.map(p => p.documentId))) : request.documentId ? [request.documentId] : next.adoptInvoice ? [next.adoptInvoice] : []
      const savedNote = next.records.find(r => r.id === next.editId)?.note ?? ''
      if (focusedMovement?.why && !next.pairs.length && !readOnly) setError(focusedMovement.why)
      if (ms.some(id => !next.movements.some(m => m.id === id)) || ds.some(id => !next.invoices.some(d => d.id === id))) setError('Una voce richiesta non è disponibile: seleziona le fonti aggiornate.')
      setData(next); setMovements(preserve ? movements.filter(id => next.movements.some(m => m.id === id)) : ms.filter(id => next.movements.some(m => m.id === id))); setInvoices(preserve ? invoices.filter(id => next.invoices.some(d => d.id === id)) : ds.filter(id => next.invoices.some(d => d.id === id))); setNote(preserve ? note : savedNote); initial.current = JSON.stringify([ms, ds, savedNote]); intent.current = { signature: '', command: '' }
    } catch (e) { setError(e instanceof Error ? e.message : 'Fonti non disponibili. Riprova.'); setData(null) }
    finally { setLoading(false) }
  }
  useEffect(() => { dialog.current?.showModal(); void load(); return () => dialog.current?.close() }, [])
  useEffect(() => { if (data) search.current?.focus() }, [data])
  const close = () => { if (pending || savingQueue) return; if (!readOnly && data && (queue.length || initial.current !== JSON.stringify([movements, invoices, note]))) setDiscard(true); else onClose() }
  const recommendations = useMemo(() => data && !readOnly && workspace !== 'lists' ? suggestReconciliations(
    // il periodo si applica prima delle proposte, non dopo: con un tetto di proposte, filtrarle a posteriori nasconde quelle del mese scelto
    data.movements.filter(m => movements.includes(m.id) || (period.day ? m.date === period.day : period.month ? m.date.startsWith(period.month) : true)),
    data.invoices, movements, invoices, data.records, 400, data.payslips ?? []) : { suggestions: [], limited: false }, [data, movements, invoices, readOnly, workspace, period])
  /* Chi ha almeno una controparte plausibile e chi no: una fattura (o un movimento) che nessuna proposta
     sfiora compare con «Nessun riscontro trovato», e da lì si decide cosa farne. */
  const withMatch = useMemo(() => {
    if (!data || readOnly) return null
    const ids = new Set<string>()
    for (const p of suggestReconciliations(data.movements, data.invoices, [], [], data.records, 5000, data.payslips ?? []).suggestions) { p.movements.forEach(id => ids.add(id)); p.invoices.forEach(id => ids.add(id)) }
    return ids
  }, [data, readOnly])
  const cal = useMemo(() => data && !readOnly ? calibrazione(data.records, data.movements, data.invoices) : null, [data, readOnly])
  const applyProposal = (proposal: MatchSuggestion) => {
    if (!data || matchingPlan(data.movements, data.invoices, proposal.movements, proposal.invoices).issues.length) return
    setMovements([...proposal.movements]); setInvoices([...proposal.invoices]); setAppliedProposal(proposal.id); setWorkspace('lists'); setError(''); setLeft(empty); setRight(empty); setLimits([40, 40]); setTab(proposal.movements.length === 1 ? 'fatture' : 'movimenti')
  }
  const plan = matchingPlan(data?.movements ?? [], data?.invoices ?? [], movements, invoices)
  /* §554 — più movimenti per più fatture: se le somme coincidono si scompone in raccordi validi, in ordine di data */
  const chain = !readOnly && data && movements.length > 1 && invoices.length > 1 ? chainedPlan(data.movements, data.invoices, movements, invoices) : null
  const addChain = () => {
    if (!chain || chain.issues.length) return
    if (chain.items.some(it => touchesQueue(it.movements, it.invoices))) { setError('Una di queste voci è già in coda.'); return }
    setError(''); setQueueMessage(''); setQueue(q => [...q, ...chain.items.map(it => ({ movements: it.movements, invoices: it.invoices }))]); setMovements([]); setInvoices([]); setAppliedProposal(null)
  }
  const selectedCurrency = data?.movements.find(m => movements.includes(m.id))?.currency ?? data?.invoices.find(d => invoices.includes(d.id))?.currency ?? 'EUR'
  const selectedDirection = data?.movements.find(m => movements.includes(m.id))?.signedAmount
  /* §547 — i raccordi si preparano uno dopo l'altro e si salvano insieme. «Confermo» li mette in coda; le fonti
     già in coda spariscono dalle proposte e dagli elenchi, così nessuna si usa due volte. */
  const queuedM = new Set(queue.flatMap(q => q.movements)), queuedD = new Set(queue.flatMap(q => q.invoices))
  const touchesQueue = (ms: string[], ds: string[]) => ms.some(id => queuedM.has(id)) || ds.some(id => queuedD.has(id))
  const addToQueue = (ms: string[], ds: string[]) => {
    if (!data) return
    const plan = matchingPlan(data.movements, data.invoices, ms, ds)
    if (plan.issues.length) { setError(plan.issues[0]); return }
    if (touchesQueue(ms, ds)) { setError('Una di queste voci è già in coda.'); return }
    setError(''); setQueueMessage(''); setQueue(q => [...q, { movements: [...ms], invoices: [...ds] }])
  }
  const saveQueue = async () => {
    if (!data || savingQueue || !queue.length) return
    setSavingQueue(true); setError(''); setQueueMessage('')
    try {
      const response = await fetch('/api/economics/reconciliations/batch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: crypto.randomUUID(), basis: data.basis, items: queue.map(q => ({ ...q, note: 'Raccordo guidato' })) }) })
      const body = await response.json(); if (!response.ok) throw new Error(body.message)
      const failedIdx = new Set<number>((body.failed ?? []).map((f: { index: number }) => f.index))
      setGuidedDone(n => n + body.saved)
      setQueue(q => q.filter((_, i) => failedIdx.has(i)))
      setQueueMessage(body.message)
      await load()
      window.dispatchEvent(new Event('lab-reconciliations-updated'))
    } catch (e) { setError(e instanceof Error ? e.message : 'Salvataggio non completato. Riprova.') }
    finally { setSavingQueue(false) }
  }
  const confirmGuided = (proposal: MatchSuggestion) => addToQueue(proposal.movements, proposal.invoices)
  /* §546 — verificare un mese alla volta, o un giorno alla volta: il periodo riguarda i movimenti bancari
     (le fatture si pagano dopo l'emissione, e un filtro per giorno le nasconderebbe). */
  const inPeriod = (date: string) => period.day ? date === period.day : period.month ? date.startsWith(period.month) : true
  const shift = (dir: -1 | 1) => {
    const t = (v: string) => new Date(`${v}T12:00:00Z`)
    if (period.day) { const d = t(period.day); d.setUTCDate(d.getUTCDate() + dir); const day = d.toISOString().slice(0, 10); setPeriod({ month: day.slice(0, 7), day }) }
    else if (period.month) { const d = t(`${period.month}-01`); d.setUTCMonth(d.getUTCMonth() + dir); setPeriod({ month: d.toISOString().slice(0, 7), day: '' }) }
    setSkipped([])
  }
  const toDo = data ? data.movements.filter(m => !m.why && (m.available ?? 0) > 0 && inPeriod(m.date)).length : 0
  const periodBar = !readOnly && data ? <div className="flex flex-wrap items-end gap-2 border-b border-border bg-surface-hover px-4 py-2 sm:px-6" role="group" aria-label="Periodo da verificare">
    <button type="button" aria-label="Periodo precedente" disabled={!period.month && !period.day} onClick={() => shift(-1)} className="min-h-11 min-w-11 rounded-xl border border-border-interactive px-3 text-sm disabled:opacity-40">‹</button>
    <label className="text-2xs text-text-secondary">Mese<input type="month" value={period.month} onChange={e => { setPeriod({ month: e.target.value, day: '' }); setSkipped([]) }} className={field} /></label>
    <label className="text-2xs text-text-secondary">Giorno<input type="date" value={period.day} onChange={e => { setPeriod({ month: e.target.value.slice(0, 7), day: e.target.value }); setSkipped([]) }} className={field} /></label>
    <button type="button" aria-label="Periodo successivo" disabled={!period.month && !period.day} onClick={() => shift(1)} className="min-h-11 min-w-11 rounded-xl border border-border-interactive px-3 text-sm disabled:opacity-40">›</button>
    <button type="button" disabled={!period.month && !period.day} onClick={() => { setPeriod({ month: '', day: '' }); setSkipped([]) }} className="min-h-11 rounded-xl border border-border-interactive px-3 text-sm disabled:opacity-40">Tutto il periodo</button>
    <p role="status" className="min-w-0 flex-1 text-2xs text-text-secondary">{period.day || period.month ? `${period.day ? `Giorno ${period.day}` : `Mese ${period.month}`}: ${toDo} movimenti da raccordare.` : `Tutto il periodo: ${toDo} movimenti da raccordare. Scegli un mese o un giorno per verificarli a piccoli passi.`}</p>
  </div> : null
  const guidedList = recommendations.suggestions.filter(p => !skipped.includes(p.id) && !touchesQueue(p.movements, p.invoices) && p.movements.some(id => { const m = data?.movements.find(x => x.id === id); return !!m && inPeriod(m.date) }) && data && !matchingPlan(data.movements, data.invoices, p.movements, p.invoices).issues.length)
  /* Le voci già collegate, a zero o da verificare restano nascoste: compaiono solo con il filtro «Mostra anche…».
     Chi cerca e non trova niente di utilizzabile lo vede scritto, con il pulsante per mostrarle. */
  const norm = (v: string) => v.toLocaleLowerCase('it').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const haystack = (row: MatchMovement | MatchDocument) => norm([row.label, row.id, row.date,
    'account' in row ? `${row.account} ${row.description ?? ''} ${row.reference ?? ''} ${money(row.signedAmount, row.currency)} ${row.signedAmount} ${Math.abs(row.signedAmount)} ${Math.abs(row.signedAmount).toFixed(2).replace('.', ',')}`
      : `${row.number ?? ''} ${row.counterpartyName ?? ''} ${row.paymentReference ?? ''} ${money(row.total, row.currency)} ${row.total ?? ''} ${(row.total ?? 0).toFixed(2).replace('.', ',')}`,
    money('available' in row ? row.available : row.remaining, row.currency)].join(' '))
  const filterRows = <T extends MatchMovement | MatchDocument>(rows: T[], f: Filter, selected: string[]) => rows.filter(row => selected.includes(row.id) ||
    ((!f.q.trim() || f.q.trim().split(/\s+/).every(word => haystack(row).includes(norm(word))))
    && (!f.from || row.date >= f.from) && (!f.to || row.date <= f.to)
    && (!f.account || 'accountId' in row && row.accountId === f.account)
    && (!f.side || ('signedAmount' in row ? f.side === 'in' ? row.signedAmount > 0 : row.signedAmount < 0 : row.side === f.side))
    && (!f.riscontro || !withMatch || (f.riscontro === 'con') === withMatch.has(row.id))
    && (f.all || !row.why && ('available' in row ? row.available ?? 0 : row.remaining ?? 0) > 0)))
    .sort((a, b) => Number(selected.includes(b.id)) - Number(selected.includes(a.id)) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
  const hiddenCount = (rows: (MatchMovement | MatchDocument)[], f: Filter, selected: string[]) => f.all || !f.q.trim() ? 0 : filterRows(rows, { ...f, all: true }, selected).length - filterRows(rows, f, selected).length
  const leftRows = filterRows(data?.movements ?? [], left, movements).filter(r => movements.includes(r.id) || (inPeriod(r.date) && !queuedM.has(r.id))), rightRows = filterRows(data?.invoices ?? [], right, invoices).filter(r => invoices.includes(r.id) || !queuedD.has(r.id))
  const save = async () => {
    if (!data || pending) return
    setPending(true); setError('')
    const payload = { id: request.editId ?? null, version: data.version, operation, basis: data.basis, movements, invoices, note, adoptMovement: data.adoptMovement }
    const signature = JSON.stringify(payload)
    if (signature !== intent.current.signature) intent.current = { signature, command: crypto.randomUUID() }
    try {
      const response = await fetch('/api/economics/reconciliations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, command: intent.current.command }) })
      const body = await response.json(); if (!response.ok) throw new Error(body.message)
      onSaved()
    } catch (e) { setError(e instanceof Error ? e.message : 'Salvataggio non completato. Puoi riprovare senza duplicare il raccordo.') }
    finally { setPending(false) }
  }
  return <dialog ref={dialog} onCancel={e => { e.preventDefault(); close() }} aria-labelledby="raccordo-title" className="m-auto h-[96dvh] max-h-[96dvh] w-[98vw] max-w-[1600px] rounded-2xl border border-border bg-surface p-0 text-text-primary shadow-pop backdrop:bg-scrim">
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b border-border px-4 py-2 sm:px-6"><div className="flex items-start justify-between gap-3"><div><h2 id="raccordo-title" className="text-lg font-semibold">{operation === 'cancel' || operation === 'unlink_legacy' ? 'Rimuovi raccordo' : operation === 'verify' ? 'Verifica raccordo' : request.editId ? 'Modifica e ottimizza il raccordo' : 'Collega banca e fatture'}</h2><p className="mt-1 text-2xs text-text-secondary">{readOnly ? 'Controlla le voci e le quote prima di confermare.' : 'Parti da un suggerimento oppure cerca negli elenchi. Controlla le quote e conferma il raccordo.'}</p></div><button type="button" onClick={close} disabled={pending} aria-label="Chiudi raccordo" className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-interactive"><X className="h-5 w-5" aria-hidden /></button></div></header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {loading ? <p role="status" className="p-8 text-sm text-text-secondary">Caricamento movimenti, fatture e quote già collegate…</p> : <>
        {data?.setupMessage && <p role="alert" className="bg-warning-dim px-4 py-2 text-2xs text-warning">{data.setupMessage}</p>}
        {data && <fieldset disabled={pending} className="contents">
          <div className="flex justify-end px-4 pt-2"><button type="button" disabled={pending || loading} onClick={() => void load(true)} className="min-h-9 text-2xs text-gold-text underline">Ricarica fonti</button></div>
          {!readOnly && <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2"><div className="flex gap-2"><button type="button" aria-pressed={workspace === 'guidata'} onClick={() => setWorkspace('guidata')} className={`${button} ${workspace === 'guidata' ? 'bg-surface-active text-gold-text' : ''}`}>Passo dopo passo</button><button type="button" aria-pressed={workspace === 'suggestions'} onClick={() => setWorkspace('suggestions')} className={`${button} ${workspace === 'suggestions' ? 'bg-surface-active text-gold-text' : ''}`}>Suggerimenti{workspace === 'suggestions' ? ` · ${recommendations.suggestions.length}` : ''}</button><button type="button" aria-pressed={workspace === 'lists'} onClick={() => setWorkspace('lists')} className={`${button} ${workspace === 'lists' ? 'bg-surface-active text-gold-text' : ''}`}>Elenchi e selezione</button></div>{(movements.length > 0 || invoices.length > 0) && <button type="button" onClick={() => { setMovements(data.adoptMovement ? [data.adoptMovement] : []); setInvoices([]); setAppliedProposal(null); setWorkspace('suggestions'); setProposalLimit(6) }} className="min-h-9 text-2xs text-gold-text underline">Azzera la selezione per cercare altri raccordi</button>}</div>}
          {periodBar}
          {(queue.length > 0 || queueMessage) && !readOnly && data && <div className="space-y-2 border-b border-border bg-surface-active px-4 py-2 sm:px-6" aria-label="Raccordi in coda">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-sm">{queue.length ? `${queue.length} raccordi pronti da salvare` : 'Coda vuota'}</strong>
              {queue.length > 0 && <button type="button" disabled={savingQueue} onClick={() => void saveQueue()} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold disabled:opacity-50">{savingQueue ? 'Salvo…' : `Salva tutti (${queue.length})`}</button>}
              {queue.length > 0 && <button type="button" disabled={savingQueue} onClick={() => { setQueue([]); setQueueMessage('') }} className={button}>Svuota la coda</button>}
              {queueMessage && <span role="status" className="text-2xs text-text-secondary">{queueMessage}</span>}
            </div>
            {queue.length > 0 && <details><summary className="cursor-pointer py-1 text-2xs text-gold-text">Rivedi la coda</summary><ul className="mt-1 space-y-1">{queue.map((q, i) => <li key={`${q.movements.join()}:${q.invoices.join()}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface p-2 text-2xs"><span className="min-w-0 break-words">{q.movements.map(id => data.movements.find(m => m.id === id)?.label ?? id).join(' + ')} <span aria-hidden>→</span> {q.invoices.map(id => data.invoices.find(d => d.id === id)?.label ?? id).join(' + ')}</span><button type="button" disabled={savingQueue} onClick={() => setQueue(list => list.filter((_, k) => k !== i))} className="min-h-9 text-gold-text underline">Togli</button></li>)}</ul></details>}
          </div>}
          {workspace === 'guidata' && !readOnly && (() => {
            const proposal = guidedList[0]
            if (!proposal) return <section aria-label="Raccordo guidato" className="space-y-3 p-6"><h3 className="text-base font-semibold">{queue.length ? `Hai ${queue.length} raccordi in coda: salvali con «Salva tutti».` : guidedDone ? `Fatto: ${guidedDone} raccordi salvati.` : 'Nessuna proposta da controllare in questo periodo.'}</h3><p className="text-sm text-text-secondary">{skipped.length ? `Hai messo da parte ${skipped.length} proposte.` : 'Quello che resta non ha una controparte probabile.'} Per le fatture senza movimento in banca, o per i movimenti senza fattura, passa a «Elenchi e selezione»: lì li segni come pagati altrove, in attesa, giroconti o senza fattura.</p><div className="flex flex-wrap gap-2">{skipped.length > 0 && <button type="button" className={button} onClick={() => setSkipped([])}>Rivedi quelle messe da parte</button>}<button type="button" className={button} onClick={() => setWorkspace('lists')}>Elenchi e selezione</button></div></section>
            const ms = proposal.movements.map(id => data.movements.find(m => m.id === id)).filter((m): m is MatchMovement => !!m), ds = proposal.invoices.map(id => data.invoices.find(d => d.id === id)).filter((d): d is MatchDocument => !!d)
            const bank = ms.reduce((n, m) => n + Math.abs(m.signedAmount), 0), docs = ds.reduce((n, d) => n + Math.abs(d.total ?? 0), 0), diff = Math.round((bank - docs) * 100) / 100
            const cur = proposal.currency
            return <section aria-label="Raccordo guidato" className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
              <p className="text-2xs text-text-secondary">Proposta 1 di {guidedList.length}{guidedDone ? ` · ${guidedDone} già salvate` : ''} · dalla più pertinente.</p>
              <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className={`text-sm font-semibold ${proposal.level === 'alta' ? 'text-success' : proposal.level === 'media' ? 'text-warning' : 'text-error'}`}>{proposal.level === 'alta' ? 'Alta compatibilità' : proposal.level === 'media' ? 'Da confrontare' : 'Indizi deboli'} · {proposal.score}/100</span>{cal && <span className="text-2xs text-text-secondary">{descriviCalibrazione(cal[proposal.level])}</span>}</div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl bg-surface-hover p-3"><p className="text-2xs text-text-secondary">Movimento bancario</p>{ms.map(m => <p key={m.id} className="break-words text-sm"><span className="my-1 block"><Verso row={m} /></span><strong>{m.label}</strong><span className="block text-2xs text-text-secondary">{m.date} · {m.account}</span><span className="block font-semibold tabular-nums">{money(Math.abs(m.signedAmount), m.currency)}</span></p>)}</div>
                  <div className="rounded-xl bg-surface-hover p-3"><p className="text-2xs text-text-secondary">Fattura</p>{ds.map(d => <p key={d.id} className="break-words text-sm"><span className="my-1 block"><Verso row={d} /></span><strong>{titolo(d)}</strong><span className="block text-2xs text-text-secondary">{d.date}</span><span className="block font-semibold tabular-nums">{d.total != null ? money(Math.abs(d.total), d.currency) : 'Importo non leggibile'}</span>{d.withholding && d.gross != null && <span className="block text-2xs text-text-secondary">netto da pagare: {money(d.gross, d.currency)} − ritenuta {money(d.withholding, d.currency)}</span>}</p>)}</div>
                </div>
                <p className={`text-sm font-semibold ${diff === 0 ? 'text-success' : 'text-warning'}`}>{diff === 0 ? 'Gli importi coincidono.' : `Differenza movimento − fattura: ${diff > 0 ? '+' : '−'}${money(Math.abs(diff), cur)}`}</p>
                <ul className="list-disc space-y-1 pl-4 text-2xs text-text-secondary">{proposal.reasons.slice(0, 4).map(r => <li key={r}>{r}</li>)}</ul>
                {proposal.warnings.length > 0 && <ul className="list-disc space-y-1 pl-4 text-2xs text-warning">{proposal.warnings.slice(0, 3).map(w => <li key={w}>{w}</li>)}</ul>}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={savingGuided} onClick={() => confirmGuided(proposal)} className="min-h-12 flex-1 rounded-xl bg-gold px-5 text-base font-semibold text-on-gold disabled:opacity-50">{proposal.level === 'alta' ? 'Confermo e passo al prossimo' : 'Confermo comunque e passo al prossimo'}</button>
                <button type="button" disabled={savingGuided} onClick={() => setSkipped(list => [...list, proposal.id])} className={`${button} min-h-12`}>Non è questo</button>
                <button type="button" disabled={savingGuided} onClick={() => applyProposal(proposal)} className={`${button} min-h-12`}>Scegli a mano</button>
              </div>
            </section>
          })()}
          {workspace === 'suggestions' && !readOnly && <section aria-label="Suggerimenti di raccordo" className="p-4 sm:px-6 space-y-3"><div><h3 className="text-base font-semibold">Proposte pronte da controllare</h3><p className="mt-1 text-2xs text-text-secondary">Nomi, causali, numeri fattura, importi residui e date. L’indice ordina gli indizi: non è una probabilità statistica né un dato consolidato. “Usa proposta” prepara la selezione; il salvataggio richiede la tua conferma.</p>{(movements.length > 0 || invoices.length > 0) && <p className="mt-1 text-2xs text-info">Proposte che comprendono le voci già selezionate.</p>}</div>
            <ul className="grid gap-3 lg:grid-cols-2">{recommendations.suggestions.filter(p => !touchesQueue(p.movements, p.invoices) && p.movements.some(id => { const m = data.movements.find(x => x.id === id); return !!m && inPeriod(m.date) })).slice(0, proposalLimit).map(proposal => <li key={proposal.id} className="rounded-xl border border-border bg-surface p-3 space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><span className={`text-2xs font-semibold ${proposal.level === 'alta' ? 'text-success' : proposal.level === 'media' ? 'text-warning' : 'text-text-secondary'}`}>{proposal.level === 'alta' ? 'Alta compatibilità' : proposal.level === 'media' ? 'Da confrontare' : 'Indizi deboli'} · {proposal.score}/100</span><strong className="text-sm tabular-nums">{money(proposal.total, proposal.currency)}</strong></div><p className="text-2xs text-text-secondary">{proposal.movements.length} movimenti ↔ {proposal.invoices.length} fatture · {proposal.exact ? 'importi completamente coperti nella proposta' : 'pagamento parziale o residuo da verificare'}</p><div className="flex flex-wrap gap-1">{[data.movements.find(m => m.id === proposal.movements[0]), data.invoices.find(d => d.id === proposal.invoices[0])].map(x => x ? <Verso key={x.id} row={x} /> : null)}</div><p className="text-sm break-words"><span className="text-text-secondary">Banca: </span>{proposal.movements.map(id => { const m = data.movements.find(m => m.id === id); return `${m?.label ?? id} · ${m?.date ?? ''}` }).join(' + ')}</p><p className="text-sm break-words"><span className="text-text-secondary">Fatture: </span>{proposal.invoices.map(id => data.invoices.find(d => d.id === id)?.label ?? id).join(' + ')}</p>{cal && <p className="text-2xs text-text-secondary">{descriviCalibrazione(cal[proposal.level])}</p>}<ul className="list-disc pl-4 space-y-1 text-2xs text-text-secondary">{proposal.reasons.slice(0, 3).map(reason => <li key={reason}>{reason}</li>)}</ul>{proposal.warnings.length > 0 && <details><summary className="cursor-pointer py-1 text-2xs text-warning">Da controllare · {proposal.warnings.length}</summary><ul className="mt-1 list-disc pl-4 space-y-1 text-2xs text-warning">{proposal.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul></details>}<button type="button" onClick={() => applyProposal(proposal)} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold">Usa proposta</button></li>)}</ul>
            {!recommendations.suggestions.length && <p className="rounded-xl border border-border p-4 text-sm text-text-secondary">Nessuna proposta per questa selezione. Cerca per numero negli elenchi. Se il PDF è solo in archivio, acquisiscilo prima nel registro fatture.</p>}
            {recommendations.suggestions.length > proposalLimit && <button type="button" className={button} onClick={() => setProposalLimit(proposalLimit + 6)}>Mostra altre proposte</button>}
            <details><summary className="cursor-pointer py-2 text-2xs text-gold-text">Criteri e limiti dei suggerimenti</summary><p className="mt-1 text-2xs text-text-secondary">Le proposte escludono fonti senza disponibilità, quote da verificare, valute e versi incompatibili. Cercano anche somme esatte di più fatture o movimenti: fino a dodici candidati per i gruppi brevi e ventiquattro per i cumulativi con soggetto forte. Per gruppi oltre tre voci richiedono soggetto forte e date entro quattordici giorni; le alternative restano da confrontare. Le corrispondenze storiche aiutano soltanto dopo almeno due fatture verificate e movimenti distinti, senza soggetti diversi sullo stesso nome bancario. Nomi approssimativi, date precedenti all’emissione e fonti contese abbassano l’indice. I filtri degli elenchi rimangono indipendenti dalle proposte; qui conta la selezione corrente. {recommendations.limited ? 'La ricerca assistita è limitata alle combinazioni e alle fonti prioritarie: negli elenchi resta consultabile tutto lo storico disponibile.' : 'Ogni proposta passa gli stessi controlli di quote e residui della selezione manuale.'}</p></details>
          </section>}
          <div className={`${workspace === 'lists' ? 'flex' : 'hidden'} shrink-0 gap-2 border-b border-border px-4 py-2 md:hidden`}>{(['movimenti', 'fatture'] as const).map(value => <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)} className={`${button} flex-1 ${tab === value ? 'bg-surface-active' : ''}`}>{value === 'movimenti' ? 'Movimenti' : 'Fatture'} · {value === 'movimenti' ? movements.length : invoices.length}</button>)}</div>
          <div className={`${workspace === 'lists' ? 'grid' : 'hidden'} grid-cols-1 md:grid-cols-2`}>
            {([0, 1] as const).map(side => {
              const f = side === 0 ? left : right, setFilter = side === 0 ? setLeft : setRight, rows = side === 0 ? leftRows : rightRows, selected = side === 0 ? movements : invoices
              return <section key={side} className={`${(side === 0 ? tab !== 'movimenti' : tab !== 'fatture') ? 'hidden md:flex' : 'flex'} min-w-0 flex-col border-border md:first:border-r`}>
                <div className="space-y-2 border-b border-border p-3"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{side === 0 ? 'Movimenti bancari' : 'Fatture emesse e ricevute'}</h3><span className="text-2xs text-text-secondary">{selected.length} selezionati</span></div><div role="group" aria-label={side === 0 ? 'Verso del movimento' : 'Tipo di fattura'} className="grid grid-cols-3 gap-1 rounded-xl bg-surface-hover p-1">{VERSI[side].map(([value, label]) => <button key={value} type="button" aria-pressed={f.side === value} onClick={() => { setFilter({ ...f, side: value }); setLimits([40, 40]) }} className={`flex min-h-9 items-center justify-center gap-1 rounded-lg px-2 text-2xs font-semibold ${f.side === value ? 'bg-surface text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}>{(value === 'in' || value === 'emessa') && <ArrowDownLeft aria-hidden className="h-3.5 w-3.5 text-success" />}{(value === 'out' || value === 'ricevuta') && <ArrowUpRight aria-hidden className="h-3.5 w-3.5 text-orange" />}{label}</button>)}</div><label className="relative block"><span className="sr-only">{side === 0 ? 'Cerca movimento, causale o conto' : 'Cerca fattura, cliente o fornitore'}</span><Search aria-hidden className="absolute left-3 top-3 h-5 w-5 text-text-tertiary" /><input ref={side === (request.movementId ? 1 : 0) ? search : undefined} value={f.q} maxLength={200} onChange={e => { setFilter({ ...f, q: e.target.value }); setLimits([40, 40]) }} className={`${field} pl-10`} placeholder={side === 0 ? 'Controparte, causale, conto…' : 'Numero, cliente, fornitore…'} /></label>
                  {(() => { const hidden = hiddenCount(side === 0 ? (data.movements) : (data.invoices), f, selected); return hidden > 0 ? <p className="text-2xs text-text-secondary">{hidden} voci già collegate o a zero corrispondono alla ricerca e sono nascoste. <button type="button" className="text-gold-text underline" onClick={() => setFilter({ ...f, all: true })}>Mostra anche quelle</button></p> : null })()}<details><summary className="cursor-pointer py-1 text-2xs text-gold-text">Filtri · {rows.length} risultati</summary><div className="mt-2 grid grid-cols-2 gap-2"><label className="text-2xs text-text-secondary">Dal<input type="date" value={f.from} onChange={e => setFilter({ ...f, from: e.target.value })} className={field} /></label><label className="text-2xs text-text-secondary">Al<input type="date" value={f.to} onChange={e => setFilter({ ...f, to: e.target.value })} className={field} /></label><label className="text-2xs text-text-secondary">Tipo<select value={f.side} onChange={e => setFilter({ ...f, side: e.target.value })} className={field}><option value="">Tutti</option>{side === 0 ? <><option value="in">Entrate</option><option value="out">Uscite</option></> : <><option value="emessa">Emesse</option><option value="ricevuta">Ricevute</option></>}</select></label><label className="text-2xs text-text-secondary">Riscontro<select value={f.riscontro} onChange={e => setFilter({ ...f, riscontro: e.target.value as Filter['riscontro'] })} className={field}><option value="">Tutti</option><option value="con">Con una controparte probabile</option><option value="senza">Nessun riscontro trovato</option></select></label>{side === 0 && <label className="text-2xs text-text-secondary">Conto<select value={f.account} onChange={e => setFilter({ ...f, account: e.target.value })} className={field}><option value="">Tutti i conti</option>{Array.from(new Map(data.movements.map(m => [m.accountId ?? m.account, m.account])).entries()).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>}</div><label className="flex min-h-11 items-center gap-2 text-2xs text-text-secondary"><input type="checkbox" checked={f.all} onChange={e => setFilter({ ...f, all: e.target.checked })} />Mostra anche voci già collegate o da verificare</label><button type="button" onClick={() => setFilter(empty)} className="min-h-9 text-2xs text-gold-text underline">Azzera filtri</button></details>
                  {f.from && f.to && f.from > f.to && <p className="text-2xs text-warning">La data iniziale supera quella finale.</p>}
                </div>
                <div className="p-3"><ul className="space-y-2">{rows.slice(0, limits[side]).map(row => {
                  const checked = selected.includes(row.id), amount = 'available' in row ? row.available : row.remaining
                  const multiple = false
                  const sameListConflict = side === 0 ? data.movements.filter(m => movements.includes(m.id)).some(m => m.currency !== row.currency || Math.sign(m.signedAmount) !== Math.sign((row as MatchMovement).signedAmount)) : data.invoices.filter(d => invoices.includes(d.id)).some(d => d.currency !== row.currency || d.direction !== (row as MatchDocument).direction)
                  const wrong = sameListConflict || (side === 0 ? data.invoices.filter(d => invoices.includes(d.id)).some(d => d.currency !== row.currency || d.direction !== Math.sign((row as MatchMovement).signedAmount)) : movements.length > 0 && (row.currency !== selectedCurrency || (row as MatchDocument).direction !== Math.sign(selectedDirection ?? 0)))
                  const locked = readOnly || !!row.why || amount == null || amount <= 0 || multiple || wrong || checked && data.adoptMovement === row.id
                  return <li key={row.id} className={`rounded-xl border border-l-4 p-2.5 ${checked ? 'border-border-strong bg-surface-active' : 'border-border'} ${entra(row) ? 'border-l-success' : 'border-l-orange'}`}><label className="flex min-h-11 cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1" checked={checked} disabled={locked && (!checked || readOnly || data.adoptMovement === row.id)} onChange={() => { const ids = checked ? selected.filter(id => id !== row.id) : [...selected, row.id]; if (side === 0) setMovements(ids); else setInvoices(ids); setAppliedProposal(null); setError('') }} /><span className="min-w-0 flex-1"><span className="mb-1 block"><Verso row={row} /></span><strong className="block break-words text-sm">{titolo(row)}</strong><span className="mt-1 block text-2xs text-text-secondary">{row.date}{'account' in row ? ` · ${row.account}` : ''}{checked ? ' · selezionato' : ''}</span><span className={`mt-1 block text-base font-semibold tabular-nums ${entra(row) ? 'text-success' : 'text-orange'}`}>{amount != null && (entra(row) ? '+ ' : '− ')}{money(amount, row.currency)}{amount != null && <span className="text-2xs font-normal text-text-secondary"> {side === 0 ? 'disponibili' : 'residuo'}</span>}</span>{row.why && <span className="mt-1 block text-2xs text-warning">{row.why}</span>}{!row.why && !checked && withMatch && !withMatch.has(row.id) && <span className="mt-1 block text-2xs text-text-secondary">Nessun riscontro trovato {side === 0 ? 'nelle fatture' : 'nei movimenti'}: se è già pagata altrove o è in attesa, segnalo qui sotto.</span>}{!row.why && !checked && withMatch && !withMatch.has(row.id) && (() => { const hid = side === 1 ? data.movements.filter(m => m.why && Math.abs(Math.abs(m.signedAmount) - Math.abs((row as MatchDocument).total ?? 0)) < 0.011 && Math.sign(m.signedAmount) === (row as MatchDocument).direction && Math.abs(Date.parse(`${m.date}T00:00:00Z`) - Date.parse(`${row.date}T00:00:00Z`)) <= 75 * 86400000) : data.invoices.filter(d => d.why && Math.abs(Math.abs((row as MatchMovement).signedAmount) - Math.abs(d.total ?? 0)) < 0.011 && d.direction === Math.sign((row as MatchMovement).signedAmount) && Math.abs(Date.parse(`${d.date}T00:00:00Z`) - Date.parse(`${row.date}T00:00:00Z`)) <= 75 * 86400000); return hid.length ? <span className="mt-1 block text-2xs text-warning">Esiste {hid.length === 1 ? 'una voce nascosta' : `${hid.length} voci nascoste`} con lo stesso importo: {hid.slice(0, 2).map(x => `${x.label} (${x.date}) — ${x.why}`).join(' · ')}. Attiva «Mostra anche voci già collegate o da verificare» per aprirla.</span> : null })()}{wrong && <span className="block text-2xs text-warning">Verso o valuta diversi dalle voci selezionate</span>}{multiple && <span className="block text-2xs text-text-secondary">Per aggiungere più movimenti scegli una sola fattura, e viceversa.</span>}</span></label><details className="ml-7 mt-1"><summary className="cursor-pointer py-1 text-2xs text-gold-text">Causale, totale e prova</summary>{'description' in row && row.description && <p className="mt-1 break-words text-2xs text-text-secondary">{row.description}</p>}<p className="mt-1 text-2xs text-text-secondary">Totale {money('signedAmount' in row ? row.signedAmount : row.total, row.currency)}</p>{'withholding' in row && row.withholding && row.gross != null && <p className="mt-1 text-2xs text-text-secondary">Totale documento {money(row.gross, row.currency)} − ritenuta {money(row.withholding, row.currency)} = netto da pagare {money(row.total, row.currency)}.</p>}<Link href={row.href} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center text-2xs text-gold-text underline">Apri prova in una nuova scheda</Link></details>{!readOnly && openAnother && /già interamente attribuito|già coperto dalle quote/.test(row.why ?? '') && (() => { const rec = data.records.find(r => r.status === 'active' && r.items.some(i => (side === 0 ? i.tx_id : i.invoice_id) === row.id)); return rec ? <div className="ml-7 mt-1"><button type="button" onClick={() => { if (queue.length) { setError('Salva o svuota prima la coda: aprendo un altro raccordo andrebbe persa.'); return } openAnother({ editId: rec.id }) }} className="min-h-9 rounded-xl border border-border-interactive px-3 text-2xs text-text-primary">Apri il raccordo per modificarlo o rimuoverlo</button></div> : null })()}{!readOnly && row.why && /Non si raccorda a una fattura|già impegnato da un riferimento|Ha quote economiche|Ha riferimenti economici/.test(row.why) && <Scollega target={side === 0 ? { movementId: row.id } : { invoiceId: row.id }} onDone={() => load(true)} />}{!readOnly && !checked && (side === 1 ? <StatoFattura row={row as MatchDocument} onDone={() => load(true)} /> : <AzioniMovimento row={row as MatchMovement} onDone={() => load(true)} />)}</li>
                })}</ul>{!rows.length && <p className="p-4 text-sm text-text-secondary">Nessuna voce con questi filtri. Cerca nello storico o mostra anche le voci collegate.</p>}{rows.length > limits[side] && <button type="button" className={`${button} mt-3 w-full`} onClick={() => setLimits(side === 0 ? [limits[0] + 40, limits[1]] : [limits[0], limits[1] + 40])}>Mostra altre 40 voci</button>}</div>
              </section>
            })}
          </div>
          <details ref={review} className="border-t border-border bg-surface-hover p-3 sm:px-6"><summary className="cursor-pointer py-2 text-sm font-semibold text-gold-text">Controlla selezione, quote e nota · {movements.length} movimenti ↔ {invoices.length} fatture{!plan.issues.length ? ` · ${money(plan.total, selectedCurrency)}` : ''}</summary><div className="pb-2">
            {appliedProposal && <p className="mt-1 text-2xs text-info">Proposta caricata nella selezione. Controlla fonti, quote e residui prima di salvare.</p>}
            {movements.length > 0 && invoices.length > 0 && !chain && plan.issues.map(issue => <p key={issue} className="mt-2 text-sm text-warning">{issue}</p>)}
            {chain && (chain.issues.length
              ? chain.issues.map(issue => <p key={issue} className="mt-2 text-sm text-warning">{issue}</p>)
              : <div className="mt-2 space-y-2 rounded-xl border border-border p-3"><p className="text-sm font-semibold">Più movimenti per più fatture: si salvano {chain.items.length} raccordi, in ordine di data</p>
                <ol className="list-decimal space-y-1 pl-5 text-2xs text-text-secondary">{chain.items.map((it, i) => <li key={i}>{data.movements.find(m => m.id === it.movements[0])?.label} ({data.movements.find(m => m.id === it.movements[0])?.date}) → {it.pairs.map(p => `${data.invoices.find(d => d.id === p.documentId)?.label ?? p.documentId}: ${money(p.amount, selectedCurrency)}`).join(' + ')}</li>)}</ol>
                <button type="button" onClick={addChain} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold">Aggiungi {chain.items.length} raccordi alla coda</button></div>)}
            {(!movements.length || !invoices.length) && <p className="mt-1 text-sm text-text-secondary">Usa una proposta oppure seleziona le voci negli elenchi. Puoi collegare un bonifico a più fatture, oppure più bonifici a una fattura. Se un gruppo è coperto solo in parte, lavora una fattura alla volta: il residuo resta disponibile senza ripartizioni arbitrarie.</p>}
            {!plan.issues.length && <details open><summary className="cursor-pointer py-2 text-2xs text-gold-text">Quote e residui · {plan.pairs.length} collegamenti</summary><ul className="space-y-1 text-2xs text-text-secondary">{plan.pairs.map(p => <li key={`${p.movementId}:${p.documentId}`}>{data.movements.find(m => m.id === p.movementId)?.label} → {data.invoices.find(d => d.id === p.documentId)?.label}: <strong className="text-text-primary">{money(p.amount, selectedCurrency)}</strong></li>)}</ul><p className="mt-2 text-2xs text-text-secondary">Resta sui movimenti: {money(plan.movementRemainders.reduce((s, r) => s + r.amount, 0), selectedCurrency)} · Resta sulle fatture: {money(plan.documentRemainders.reduce((s, r) => s + r.amount, 0), selectedCurrency)}. Quote già collegate ad altri raccordi escluse dalla disponibilità.</p></details>}
            {!readOnly && <label className="mt-2 block text-2xs text-text-secondary">Nota del raccordo<input value={note} maxLength={1000} onChange={e => setNote(e.target.value)} placeholder="Facoltativa: riferimento o motivo della modifica" className={`mt-1 ${field}`} /></label>}
            {(operation === 'cancel' || operation === 'unlink_legacy') && <p className="mt-2 text-sm text-warning">La conferma rimuove i collegamenti attivi e libera le quote. Movimenti, fatture e storico delle decisioni vengono conservati.</p>}
            {operation === 'verify' && <p className="mt-2 text-sm text-text-secondary">Confermi di aver controllato queste quote sulle fonti. La verifica viene registrata con autore e data.</p>}
          </div></details>
        </fieldset>}
      </>}
      </div>
      <footer className="shrink-0 space-y-2 border-t border-border p-3 sm:px-6">{error && <p role="alert" className="text-sm text-error">{error}</p>}{discard ? <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-text-secondary">Scartare le modifiche non salvate?</p><div className="flex gap-2"><button type="button" className={button} onClick={() => setDiscard(false)}>Continua a modificare</button><button type="button" className={button} onClick={onClose}>Scarta e chiudi</button></div></div> : <div className="flex flex-wrap justify-between gap-2"><button type="button" className={button} onClick={close} disabled={pending}>Chiudi</button><div className="flex flex-wrap items-center gap-2">{data && <button type="button" className={button} onClick={() => { if (review.current) { review.current.open = true; review.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } }}>Controlla · {movements.length} ↔ {invoices.length}{!plan.issues.length ? ` · ${money(plan.total, selectedCurrency)}` : ''}</button>}{chain && !chain.issues.length && <button type="button" onClick={addChain} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold">Aggiungi {chain.items.length} raccordi alla coda</button>}{!readOnly && !request.editId && !data?.adoptMovement && movements.length > 0 && invoices.length > 0 && !plan.issues.length && <button type="button" onClick={() => { addToQueue(movements, invoices); setMovements([]); setInvoices([]); setAppliedProposal(null) }} className={button}>Aggiungi alla coda e continua</button>}{queue.length > 0 && !(movements.length && invoices.length) ? <button type="button" disabled={savingQueue || loading} onClick={() => void saveQueue()} className="min-h-11 rounded-xl bg-gold px-5 text-sm font-semibold text-on-gold disabled:opacity-50">{savingQueue ? 'Salvo…' : `Salva tutti (${queue.length})`}</button> : <button type="button" disabled={pending || loading || !data?.ready || !readOnly && !!plan.issues.length} onClick={() => void save()} className="min-h-11 rounded-xl bg-gold px-5 text-sm font-semibold text-on-gold disabled:opacity-50">{pending ? 'Salvataggio…' : operation === 'cancel' || operation === 'unlink_legacy' ? 'Conferma rimozione' : operation === 'verify' ? 'Conferma verifica' : 'Salva e conferma'}</button>}</div></div>}</footer>
    </div>
  </dialog>
}

const FONTI = ['Contanti', 'Carta di un socio', 'Compensazione', 'Altro conto o banca', 'Altro']

/** §538 — una fattura che in banca non ha un movimento: pagata da un'altra fonte, o in attesa. Si decide qui, e si può togliere. */
function StatoFattura({ row, onDone }: { row: MatchDocument; onDone: () => Promise<void> }) {
  const [status, setStatus] = useState<'pagata_esterna' | 'in_attesa'>(row.mark?.status ?? 'pagata_esterna')
  const [source, setSource] = useState(row.mark?.source ?? ''), [note, setNote] = useState(row.mark?.note ?? '')
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  const send = async (next: 'pagata_esterna' | 'in_attesa' | null) => {
    setBusy(true); setMessage('')
    try {
      const response = await fetch('/api/economics/invoice-marks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invoiceId: row.id, status: next, source, note }) })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(body.message ?? 'Non salvato. Riprova.')
      await onDone()
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Non salvato. Riprova.') }
    finally { setBusy(false) }
  }
  const [proof, setProof] = useState<{ prove: ProveDocumento; fonti: string[] } | null>(null), [reading, setReading] = useState(false), [proofMessage, setProofMessage] = useState('')
  const read = async () => {
    setReading(true); setProofMessage('')
    try {
      const response = await fetch(`/api/economics/invoice-proof?id=${encodeURIComponent(row.id)}`, { cache: 'no-store' })
      const body = await response.json()
      if (body.ok) setProof({ prove: body.prove, fonti: body.fonti }); else setProofMessage(body.motivo ?? body.message ?? 'Lettura non riuscita.')
    } catch { setProofMessage('Lettura non riuscita. Riprova.') }
    finally { setReading(false) }
  }
  if (row.why && !row.mark) return null
  return <details className="ml-7 mt-1"><summary className="cursor-pointer py-1 text-2xs text-gold-text">{row.mark ? 'Stato della fattura · modifica' : 'Nessun movimento in banca? Segna lo stato'}</summary>
    <div className="mt-1 space-y-2 rounded-xl border border-border p-2">
      <div className="space-y-1">
        <button type="button" disabled={reading} onClick={() => void read()} className="min-h-9 rounded-xl border border-border-interactive px-3 text-2xs text-text-primary disabled:opacity-50">{reading ? 'Leggo il documento…' : 'Leggi il documento (PDF o XML)'}</button>
        {proofMessage && <p role="alert" className="text-2xs text-warning">{proofMessage}</p>}
        {proof && <div className="space-y-1 rounded-xl bg-surface-hover p-2 text-2xs text-text-secondary">
          <p>Letto da: {proof.fonti.join(' · ')}.</p>
          {proof.prove.pagata ? <p className="text-success">Il documento dice che è già pagata{proof.prove.pagata.fonte ? ` (${proof.prove.pagata.fonte})` : ''}: «{proof.prove.pagata.citazione}» <button type="button" className="underline text-gold-text" onClick={() => { setStatus('pagata_esterna'); setSource(proof.prove.pagata?.fonte ?? 'Altro'); if (!note) setNote('Letto dal documento') }}>Usa questa fonte</button></p> : <p>Il documento non dice che sia già pagata.</p>}
          {proof.prove.scadenza && <p>Scadenza indicata: {proof.prove.scadenza}.</p>}
          {proof.prove.iban.length > 0 && <p>IBAN: {proof.prove.iban.join(', ')}.</p>}
          {proof.prove.riferimenti.length > 0 && <p>Riferimenti di pagamento: {proof.prove.riferimenti.join(' · ')}.</p>}
          {proof.prove.fattureCitate.length > 0 && <p>Cita altre fatture: {proof.prove.fattureCitate.join(', ')} — un pagamento cumulativo?</p>}
          <p>Sono indizi con citazione: lo stato lo decidi tu.</p>
        </div>}
      </div>
      <label className="block text-2xs text-text-secondary">Stato<select value={status} onChange={e => setStatus(e.target.value as typeof status)} className={field}><option value="pagata_esterna">Pagata da fonte esterna</option><option value="in_attesa">In attesa di pagamento</option></select></label>
      {status === 'pagata_esterna' && <label className="block text-2xs text-text-secondary">Fonte<input list="fonti-pagamento" value={source} maxLength={80} onChange={e => setSource(e.target.value)} className={field} placeholder="Contanti, carta, compensazione…" /><datalist id="fonti-pagamento">{FONTI.map(f => <option key={f} value={f} />)}</datalist></label>}
      <label className="block text-2xs text-text-secondary">Nota<input value={note} maxLength={500} onChange={e => setNote(e.target.value)} className={field} placeholder="Facoltativa" /></label>
      <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void send(status)} className="min-h-9 rounded-xl bg-gold px-3 text-2xs font-semibold text-on-gold disabled:opacity-50">{busy ? 'Salvataggio…' : 'Salva stato'}</button>{row.mark && <button type="button" disabled={busy} onClick={() => void send(null)} className="min-h-9 rounded-xl border border-border-interactive px-3 text-2xs text-text-primary disabled:opacity-50">Togli lo stato</button>}</div>
      {message && <p role="alert" className="text-2xs text-error">{message}</p>}
      <p className="text-2xs text-text-secondary">Se più avanti la fattura trova un movimento in banca e la raccordi, vale la banca.</p>
    </div></details>
}

/** §538 — un movimento che non ha una fattura: giroconto fra conti propri, o commissione/imposta/altro. Esce dalle cose da raccordare. */
function AzioniMovimento({ row, onDone }: { row: MatchMovement; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setMessage('')
    try { await fn(); await onDone() } catch (e) { setMessage(e instanceof Error ? e.message : 'Non salvato. Riprova.') } finally { setBusy(false) }
  }
  const riapribile = row.why === 'Movimento classificato senza abbinamento richiesto'
  if (row.why && !riapribile) return null
  return <details className="ml-7 mt-1"><summary className="cursor-pointer py-1 text-2xs text-gold-text">{riapribile ? 'Senza fattura · riapri' : 'Non è un pagamento di fatture?'}</summary>
    <div className="mt-1 flex flex-wrap gap-2 rounded-xl border border-border p-2">
      {riapribile
        ? <button type="button" disabled={busy} onClick={() => void run(() => markNoMatch(row.id, false))} className="min-h-9 rounded-xl border border-border-interactive px-3 text-2xs text-text-primary disabled:opacity-50">Rimetti fra i movimenti da raccordare</button>
        : <>
          <button type="button" disabled={busy} onClick={() => void run(async () => { await updateTx(row.id, { kind: 'giroconto' }); await pairTransfers() })} className="min-h-9 rounded-xl border border-border-interactive px-3 text-2xs text-text-primary disabled:opacity-50">È un giroconto fra miei conti</button>
          <button type="button" disabled={busy} onClick={() => void run(() => markNoMatch(row.id, true))} className="min-h-9 rounded-xl border border-border-interactive px-3 text-2xs text-text-primary disabled:opacity-50">Non ha una fattura (commissione, imposta, altro)</button>
        </>}
      {message && <p role="alert" className="w-full text-2xs text-error">{message}</p>}
    </div></details>
}

/** §543 — un movimento (o una fattura) «non utilizzabile» ha quasi sempre un abbinamento sbagliato dietro: qui si vede cosa lo tiene legato e lo si scollega. */
function Scollega({ target, onDone }: { target: { movementId?: string; invoiceId?: string }; onDone: () => Promise<void> }) {
  const [list, setList] = useState<RiferimentoLegame[] | null>(null), [chosen, setChosen] = useState<string[]>([])
  const [busy, setBusy] = useState(false), [confirm, setConfirm] = useState(false), [message, setMessage] = useState('')
  const load = async () => {
    setBusy(true); setMessage('')
    const r = await leggiRiferimenti(target)
    if (r.ok) { setList(r.riferimenti); setChosen(r.riferimenti.map(x => x.id)) } else setMessage(r.errore)
    setBusy(false)
  }
  const run = async () => {
    setBusy(true); setMessage('')
    try {
      const r = await scollegaRiferimenti(chosen)
      if (r.errori.length) setMessage(`${r.scollegati} scollegati · non riusciti: ${r.errori[0]}`)
      await onDone()
      setList(null); setConfirm(false)
    } catch { setMessage('Operazione non riuscita. Ricarica e riprova.') }
    setBusy(false)
  }
  return <details className="ml-7 mt-1" onToggle={e => { if ((e.currentTarget as HTMLDetailsElement).open && !list && !busy) void load() }}>
    <summary className="cursor-pointer py-1 text-2xs text-gold-text">Il collegamento è sbagliato? Vedi cosa lo tiene legato e scollegalo</summary>
    <div className="mt-1 space-y-2 rounded-xl border border-border p-2">
      {busy && !list && <p role="status" className="text-2xs text-text-secondary">Leggo i collegamenti…</p>}
      {list && !list.length && <p className="text-2xs text-text-secondary">Non trovo collegamenti da togliere: ricarica le fonti.</p>}
      {list && list.length > 0 && <>
        <p className="text-2xs text-text-secondary">Questi legami impediscono il raccordo. Togli quelli sbagliati: movimenti, fatture e righe restano, si toglie solo il collegamento.</p>
        <ul className="space-y-1">{list.map(x => <li key={x.id} className="rounded-lg bg-surface-hover p-2"><label className="flex cursor-pointer items-start gap-2 text-2xs">
          <input type="checkbox" className="mt-0.5" checked={chosen.includes(x.id)} onChange={() => { setChosen(c => c.includes(x.id) ? c.filter(i => i !== x.id) : [...c, x.id]); setConfirm(false) }} />
          <span className="min-w-0"><strong className="block break-words text-text-primary">{x.titolo}</strong><span className="block text-text-secondary">{x.movimento}</span><span className="block text-text-secondary">{x.dettaglio}</span></span></label></li>)}</ul>
        {!confirm
          ? <button type="button" disabled={busy || !chosen.length} onClick={() => setConfirm(true)} className="min-h-9 rounded-xl border border-border-interactive px-3 text-2xs text-text-primary disabled:opacity-50">Scollega i selezionati ({chosen.length})</button>
          : <div className="flex flex-wrap items-center gap-2 rounded-xl bg-warning-dim px-3 py-2 text-2xs text-warning">Tolgo {chosen.length} collegamenti. Le righe del conto economico collegate tornano «da pagare».
            <button type="button" disabled={busy} onClick={() => void run()} className="min-h-9 rounded-xl bg-gold px-3 text-2xs font-semibold text-on-gold disabled:opacity-50">{busy ? 'Un attimo…' : 'Sì, scollega'}</button>
            <button type="button" disabled={busy} onClick={() => setConfirm(false)} className="min-h-9 rounded-xl border border-border-interactive px-3 text-2xs text-text-primary">Annulla</button></div>}
      </>}
      {message && <p role="alert" className="text-2xs text-error">{message}</p>}
    </div></details>
}
