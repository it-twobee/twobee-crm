'use client'

import { useState } from 'react'
import Link from '@/components/lab/LabLink'
import { acquireArchivedInvoice, selectArchivedInvoices } from '@/app/actions/lab-invoice-archive'
import { ownVat } from '@/app/actions/invoices'
import { suggestArchivedInvoice, type ArchiveInvoiceDraft } from '@/lib/archived-invoice'
import { autoRefusal, isItalianSupplier, notAnInvoice } from '@/lib/archive-auto'
import { readArchivedInvoiceText } from '@/lib/read-archived-invoice-pdf'
import type { InvoiceExtraction } from '@/lib/invoice-extraction'

type Esito = { id: string; filename: string; tipo: 'acquisita' | 'collegata' | 'non_fattura' | 'da_controllare'; nota: string; invoiceId?: string }
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
const secondary = 'inline-flex min-h-11 items-center rounded-lg border border-border-interactive px-3 text-sm text-text-primary hover:bg-surface-hover disabled:opacity-50'
const REQUIRED = ['supplier', 'number', 'date', 'total', 'net', 'vat', 'currency'] as const

/** L'AI risponde 429 sul limite di token al minuto: si aspetta e si riprova, poche volte, poi si lascia al controllo a mano. */
async function askAi(id: string, source: { text: string; pages: number }): Promise<InvoiceExtraction> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(`/api/economics/invoice-archive/${id}/extract`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(source), signal: AbortSignal.timeout(150000) })
    const data = await response.json().catch(() => ({}))
    if (response.ok) return data
    if (response.status === 503 || response.status === 429) { await wait(20000 * (attempt + 1)); continue }
    throw Error(data.message || 'Lettura AI non disponibile.')
  }
  throw Error('AI occupata: riprova fra qualche minuto.')
}

async function processa(id: string, filename: string, own: string): Promise<Esito> {
  const base = { id, filename }
  const source = await readArchivedInvoiceText(id)
  const skip = notAnInvoice(source.text)
  if (skip) return { ...base, tipo: 'non_fattura', nota: skip }

  const local = suggestArchivedInvoice(source.text)
  if (local.blocked) return { ...base, tipo: 'non_fattura', nota: local.blocked }
  let draft: ArchiveInvoiceDraft = local.draft
  let via = 'lettore del layout'
  if (autoRefusal(draft, source.text, own)) {
    // il lettore del layout non basta (layout nuovo o campi mancanti): legge l'AI, ma ogni campo deve citare il testo
    const ai = await askAi(id, source)
    if (ai.blocked) return { ...base, tipo: 'non_fattura', nota: ai.blocked }
    const manca = REQUIRED.filter(k => !ai.evidence[k])
    if (manca.length) return { ...base, tipo: 'da_controllare', nota: `L’AI non ha trovato nel testo: ${manca.join(', ')}.` }
    draft = ai.draft
    via = 'AI con citazioni'
  }
  const rifiuto = autoRefusal(draft, source.text, own)
  if (rifiuto) return { ...base, tipo: 'da_controllare', nota: rifiuto }
  const result = await acquireArchivedInvoice(id, draft, { attachOnly: isItalianSupplier(draft.vatId) })
  if (!result.ok) return { ...base, tipo: 'da_controllare', nota: result.message }
  return { ...base, tipo: result.reused ? 'collegata' : 'acquisita', invoiceId: result.id, nota: `${draft.supplier} · ${draft.number} · ${draft.total} ${draft.currency} (${via})${result.reused ? ' · collegata alla fattura già nel registro' : ''}` }
}

export default function LabInvoiceArchiveAuto({ query }: { query: string }) {
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [esiti, setEsiti] = useState<Esito[] | null>(null)
  const [error, setError] = useState('')

  async function avvia() {
    setBusy(true); setError(''); setEsiti(null)
    const out: Esito[] = []
    try {
      const [own, list] = await Promise.all([ownVat(), selectArchivedInvoices(query)])
      if (!list.ok) throw Error(list.message)
      for (let i = 0; i < list.rows.length; i++) {
        const row = list.rows[i]
        setProgress(`Documento ${i + 1} di ${list.rows.length} · ${row.filename}`)
        try { out.push(await processa(row.id, row.filename, own)) }
        catch (e) { out.push({ id: row.id, filename: row.filename, tipo: 'da_controllare', nota: e instanceof Error ? e.message : 'PDF illeggibile.' }) }
        setEsiti([...out])
      }
      if (!list.rows.length) setError('Nessun PDF da acquisire: sono tutti già associati.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Acquisizione non completata.') }
    finally { setBusy(false); setProgress('') }
  }

  const n = (t: Esito['tipo']) => esiti?.filter(e => e.tipo === t).length ?? 0
  return (
    <section aria-label="Acquisizione automatica" className="space-y-3 rounded-xl border border-border bg-surface-hover p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1 basis-72 text-2xs text-text-secondary">Legge ogni PDF non associato e acquisisce da solo le fatture che passano tutte le prove (quadratura, partita IVA di TwoBee, IVA zero motivata, citazioni nel testo). Proforma, preventivi e richieste di pagamento restano in archivio; le fatture di fornitori italiani si collegano all’XML dello SdI già nel registro.</p>
        <button type="button" disabled={busy} onClick={avvia} className="min-h-11 rounded-lg bg-gold px-3 text-sm font-semibold text-on-gold disabled:opacity-50">{busy ? 'Acquisizione in corso…' : 'Acquisisci tutte in automatico'}</button>
      </div>
      {progress && <p role="status" className="break-words text-sm text-text-secondary">{progress}</p>}
      {error && <p role="alert" className="text-sm text-warning">{error}</p>}
      {esiti && <>
        <p role="status" className="text-sm text-text-primary">{n('acquisita')} acquisite · {n('collegata')} collegate a fatture già presenti · {n('non_fattura')} non sono fatture · {n('da_controllare')} da controllare</p>
        <ul className="divide-y divide-border">
          {esiti.map(e => <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-3 py-2">
            <div className="min-w-0 flex-1 basis-60">
              <p className="break-words text-sm font-semibold text-text-primary">{e.filename}</p>
              <p className={`break-words text-2xs ${e.tipo === 'da_controllare' ? 'text-warning' : e.tipo === 'non_fattura' ? 'text-text-secondary' : 'text-success'}`}>{e.nota}</p>
            </div>
            <a href={`/api/economics/invoice-archive/${e.id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-2xs text-gold-text underline">Apri PDF</a>
            {e.invoiceId && <Link href={`/economics/abbina?documento=${e.invoiceId}`} className={secondary}>Raccorda con la banca</Link>}
            {e.tipo === 'da_controllare' && <Link href={`/economics/fonti?${new URLSearchParams({ archivio: e.filename, pdf: e.id })}#acquisisci-pdf`} className={secondary}>Compila singolarmente</Link>}
          </li>)}
        </ul>
      </>}
    </section>
  )
}
