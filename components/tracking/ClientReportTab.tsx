'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Copy, Download, ExternalLink, FileUp, Trash2 } from 'lucide-react'
import {
  getMonthlyReports, getMonthlyReport, uploadMonthlyReport, deleteMonthlyReport,
  type ReportsState, type MonthView, type ComparisonRow,
} from '@/app/actions/tracking-reports'
import { Field, inputCls } from '@/components/shared/formkit'
import type { ComparisonOutcome } from '@/lib/tracking/monthly-report'
import type { Tone } from '@/lib/tracking/vocab'
import { Card, Chip, GoldButton, GhostButton, Loading, Notice, fmtDate } from './ui'

const OUTCOME: Record<ComparisonOutcome, { label: string; tone: Tone }> = {
  meglio: { label: 'meglio', tone: 'success' },
  peggio: { label: 'peggio', tone: 'error' },
  stabile: { label: 'stabile', tone: 'muted' },
  nuova: { label: 'nuova', tone: 'muted' },
  assente: { label: 'non più presente', tone: 'muted' },
}

const fmtBytes = (n: number) => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`
const fileUrl = (clientId: string, month: string) => `/api/tracking/reports/${clientId}/${month}`

/**
 * Report mensili: il file del mese lo prepara Claude Code e qui si carica.
 * Il confronto col mese precedente viene dal blocco dati dentro l'HTML; un
 * PDF o un HTML senza blocco si vede, ma non si confronta.
 */
export function ClientReportTab({ clientId, clientName }: { clientId: string; clientName: string }) {
  const [state, setState] = useState<ReportsState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [view, setView] = useState<MonthView | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [month, setMonth] = useState('')
  const [dragging, setDragging] = useState(false)
  const [pending, start] = useTransition()
  const inputRef = useRef<HTMLInputElement>(null)

  const reload = useCallback(async (prefer?: string | null) => {
    const res = await getMonthlyReports(clientId)
    if (!res.ok) { setError(res.error); return }
    setState(res.data)
    const months = res.data.months.map(m => m.month)
    setSelected(cur => {
      const want = prefer ?? cur
      return want && months.includes(want) ? want : months[0] ?? null
    })
  }, [clientId])

  useEffect(() => { reload() }, [reload])

  useEffect(() => {
    if (!selected) { setView(null); return }
    let alive = true
    getMonthlyReport(clientId, selected).then(res => {
      if (!alive) return
      if (!res.ok) { toast.error(res.error); return }
      setView(res.data)
    })
    return () => { alive = false }
  }, [clientId, selected, state])

  const pick = (f: File | null | undefined) => setFile(f ?? null)

  const upload = () => start(async () => {
    if (!file || !state) return
    if (file.size > state.maxBytes) { toast.error(`File troppo grande: massimo ${fmtBytes(state.maxBytes)}`); return }
    const send = (replace: boolean) => {
      const form = new FormData()
      form.set('file', file)
      form.set('mese', month)
      if (replace) form.set('sostituisci', '1')
      return uploadMonthlyReport(clientId, form)
    }
    let res = await send(false)
    // il mese c'è già: si sostituisce solo con un sì esplicito
    if (!res.ok && res.status === 409) {
      if (!confirm(res.error)) { toast('Caricamento annullato: resta il report di prima'); return }
      res = await send(true)
    }
    if (!res.ok) { toast.error(res.error); return }
    toast.success(`${res.data.replaced ? 'Sostituito' : 'Caricato'} il report di ${res.data.label}` +
      (res.data.hasData ? ` · ${res.data.metrics} metriche` : ' · senza blocco dati, niente confronto'))
    setFile(null); setMonth('')
    if (inputRef.current) inputRef.current.value = ''
    await reload(res.data.month)
  })

  const remove = () => start(async () => {
    if (!view || !confirm(`Eliminare il report di ${view.label} di ${clientName}? Il file non si può recuperare.`)) return
    const res = await deleteMonthlyReport(clientId, view.month)
    if (!res.ok) { toast.error(res.error); return }
    toast.success(`Report di ${view.label} eliminato`)
    await reload(null)
  })

  const copyPrompt = async () => {
    if (!state) return
    try {
      await navigator.clipboard.writeText(state.prompt)
      toast.success('Istruzioni copiate')
    } catch {
      toast.error('Copia non riuscita: seleziona il testo e copialo a mano')
    }
  }

  if (error) return <Notice tone="error">{error}</Notice>
  if (!state) return <Loading />

  return (
    <div className="space-y-4">
      <Card title="Carica il report del mese" hint="HTML o PDF, preparato con Claude Code. Un mese già caricato si sostituisce solo dopo conferma.">
        {!state.storageConfigured && <div className="mb-3"><Notice tone="error">Archivio file non configurato sul server: i report non si possono salvare.</Notice></div>}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_16rem] gap-4">
          <label
            onDragOver={e => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={e => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files[0]) }}
            className={`relative flex flex-col items-center justify-center gap-1 min-h-28 rounded-2xl border-2 border-dashed px-4 py-5 text-center cursor-pointer transition-colors ${
              dragging ? 'border-gold bg-gold-dim' : file ? 'border-success bg-success-dim' : 'border-border-interactive bg-surface-hover hover:border-gold'}`}>
            <input ref={inputRef} type="file" accept=".html,.htm,.pdf,text/html,application/pdf" className="sr-only"
              onChange={e => pick(e.target.files?.[0])} />
            <FileUp className="w-5 h-5 text-text-tertiary" />
            <span className="text-sm font-semibold text-text-primary break-all">{file ? file.name : 'Trascina qui il report del mese'}</span>
            <span className="text-2xs text-text-tertiary">{file ? `${fmtBytes(file.size)} · pronto da caricare` : 'oppure fai clic per sceglierlo · HTML o PDF'}</span>
          </label>
          <div className="flex flex-col justify-between gap-3">
            <Field label="Mese" hint="solo per un PDF o un HTML senza blocco dati: altrimenti lo dice il file">
              <input type="month" value={month} onChange={e => setMonth(e.target.value)} className={inputCls} />
            </Field>
            <GoldButton onClick={upload} pending={pending} disabled={!file || !state.storageConfigured}>
              <FileUp className="w-4 h-4" /> Carica report
            </GoldButton>
          </div>
        </div>

        <details className="mt-4 rounded-xl border border-border px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold text-text-primary">Come preparare il file con Claude Code</summary>
          <p className="text-2xs text-text-tertiary mt-2">
            Il confronto col mese precedente funziona solo con un HTML che contiene il blocco dati qui sotto.
            Un PDF si carica e si consulta, ma senza confronto. Incolla queste istruzioni nel prompt:
          </p>
          <pre className="mt-2 max-h-72 overflow-auto rounded-xl border border-border bg-background px-3 py-2 text-2xs font-mono text-text-primary whitespace-pre-wrap break-words">{state.prompt}</pre>
          <div className="mt-2"><GhostButton small onClick={copyPrompt}><Copy className="w-3.5 h-3.5" /> Copia istruzioni</GhostButton></div>
        </details>
      </Card>

      {state.months.length === 0 ? (
        <p className="text-2xs text-text-tertiary">Nessun report caricato per questo cliente.</p>
      ) : (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Mesi caricati">
          {state.months.map(m => (
            <button key={m.month} type="button" role="tab" aria-selected={m.month === selected} onClick={() => setSelected(m.month)}
              title={`${m.filename}${m.hasData ? ` · ${m.metrics} metriche` : ' · senza blocco dati'}`}
              className={`flex flex-col items-start rounded-xl border px-3 py-1.5 text-left press ${
                m.month === selected ? 'border-gold bg-gold-dim' : 'border-border bg-surface hover:bg-surface-hover'}`}>
              <span className="text-sm font-semibold text-text-primary capitalize">{m.label}</span>
              <span className="text-2xs text-text-tertiary">{m.kind.toUpperCase()}{m.hasData ? ' · dati' : ''}</span>
            </button>
          ))}
        </div>
      )}

      {view && view.month === selected && <MonthPanel clientId={clientId} view={view} onDelete={remove} pending={pending} />}
    </div>
  )
}

function MonthPanel({ clientId, view, onDelete, pending }: { clientId: string; view: MonthView; onDelete: () => void; pending: boolean }) {
  const url = fileUrl(clientId, view.month)
  const linkCls = 'inline-flex items-center gap-1.5 text-2xs font-semibold rounded-xl border border-border px-2.5 py-1.5 text-text-secondary hover:text-text-primary hover:bg-surface-hover'
  return (
    <>
      <Card title={view.label.charAt(0).toUpperCase() + view.label.slice(1)}
        hint={`${view.kind.toUpperCase()} · ${view.filename} · ${fmtBytes(view.size)} · caricato ${fmtDate(view.uploadedAt)}`}
        aside={<>
          <a href={url} target="_blank" rel="noopener" className={linkCls}><ExternalLink className="w-3.5 h-3.5" /> Apri</a>
          <a href={`${url}?scarica=1`} className={linkCls}><Download className="w-3.5 h-3.5" /> Scarica</a>
          <GhostButton small danger onClick={onDelete} pending={pending} ariaLabel={`Elimina il report di ${view.label}`}><Trash2 className="w-3.5 h-3.5" /> Elimina</GhostButton>
        </>}>
        <Comparison view={view} />
      </Card>

      <Card title="Versione grafica" hint="Il file così come è stato caricato.">
        <iframe title={`Report di ${view.label}`} src={url}
          className="block w-full h-[80vh] min-h-96 rounded-xl border border-border resize-y" />
      </Card>
    </>
  )
}

function Comparison({ view }: { view: MonthView }) {
  if (!view.hasData || !view.comparison) {
    return (
      <Notice tone="muted">
        {view.kind === 'pdf'
          ? "È un PDF: si consulta qui sotto, ma i numeri non si leggono in modo affidabile e il confronto non c'è."
          : 'Questo HTML non ha il blocco dati twobee-report-data: si consulta qui sotto, ma senza confronto.'}
        {' '}Per il confronto carica un HTML preparato con le istruzioni per Claude Code.
      </Notice>
    )
  }

  const compare = !!view.summary
  const groups: { name: string; rows: ComparisonRow[] }[] = []
  for (const r of view.comparison) {
    let g = groups.find(x => x.name === r.gruppo)
    if (!g) groups.push(g = { name: r.gruppo, rows: [] })
    g.rows.push(r)
  }

  return (
    <div className="space-y-3">
      {!view.previous.available && <Notice tone="muted">Nessun report per {view.previous.label}: il confronto comparirà quando lo carichi.</Notice>}
      {view.previous.available && !view.previous.hasData && <Notice tone="muted">Il report di {view.previous.label} non ha il blocco dati: qui sotto solo i numeri di questo mese.</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-text-primary">
          {compare ? `${view.label} rispetto a ${view.previous.label}` : `Numeri di ${view.label}`}
        </h4>
        {view.summary && (
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(OUTCOME) as ComparisonOutcome[]).filter(k => view.summary![k]).map(k => (
              <Chip key={k} tone={OUTCOME[k].tone}>{view.summary![k]} {OUTCOME[k].label}</Chip>
            ))}
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-2xs">
          <thead><tr className="text-text-tertiary text-left">
            <th className="py-1 pr-3 font-semibold">Metrica</th>
            {compare && <th className="py-1 pr-3 font-semibold text-right">{view.previous.label}</th>}
            <th className="py-1 pr-3 font-semibold text-right">{view.label}</th>
            {compare && <th className="py-1 font-semibold text-right">Variazione</th>}
          </tr></thead>
          {groups.map(g => (
            <tbody key={g.name}>
              {groups.length > 1 && (
                <tr><th colSpan={compare ? 4 : 2} className="pt-3 pb-1 text-left text-2xs font-semibold uppercase tracking-wide text-text-tertiary">{g.name}</th></tr>
              )}
              {g.rows.map(r => (
                <tr key={r.chiave} className="border-t border-border">
                  <td className="py-1.5 pr-3 text-text-primary">{r.etichetta}</td>
                  {compare && <td className="py-1.5 pr-3 text-right whitespace-nowrap tabular-nums text-text-tertiary">{r.testo.precedente}</td>}
                  <td className="py-1.5 pr-3 text-right whitespace-nowrap tabular-nums font-semibold text-text-primary">{r.testo.corrente}</td>
                  {compare && (
                    <td className="py-1.5 text-right whitespace-nowrap">
                      {r.esito === 'nuova' || r.esito === 'assente'
                        ? <Chip tone="muted">{OUTCOME[r.esito].label}</Chip>
                        : <Chip tone={OUTCOME[r.esito].tone} title={`${OUTCOME[r.esito].label}${r.meglio === 'basso' ? ' (qui conta il calo)' : ''}`}>
                            {r.testo.differenza}{r.testo.variazione ? ` · ${r.testo.variazione}` : ''}
                          </Chip>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  )
}
