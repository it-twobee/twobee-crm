'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { pagineDelPdf } from '@/lib/pdf-pagine'
import { leggiF24, type F24Letto } from '@/lib/pdf-paghe'
import { salvaF24Letto } from '@/app/actions/carica'

export type OpenInvoice = { id: string; label: string; date: string; total: number }
const eur = (n: number) => n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })
const field = 'w-full rounded-lg border border-border-interactive bg-surface px-3 py-2 text-sm text-text-primary'
const button = 'rounded-lg bg-gold px-4 py-2 text-sm font-semibold text-on-gold disabled:opacity-50'

const meseIt = (m: string) => new Date(`${m.slice(0, 7)}-15`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })

async function call(body: Record<string, unknown>) {
  const res = await fetch('/api/economics/tax-credits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({})) as { message?: string }
  if (!res.ok) throw new Error(data.message ?? 'Operazione non riuscita.')
}

export function NewCredit({ open, today }: { open: OpenInvoice[]; today: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [f, setF] = useState({ assignedOn: today, grantor: '', kind: '', amount: '', expiresOn: '', note: '' })
  const [sel, setSel] = useState<string[]>([])
  const picked = open.filter(o => sel.includes(o.id)).reduce((t, o) => t + o.total, 0)
  const amount = Number(f.amount.replace(',', '.'))
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try { await call({ op: 'create', ...f, amount, expiresOn: f.expiresOn || null, invoiceIds: sel }); setSel([]); setF({ ...f, grantor: '', kind: '', amount: '', expiresOn: '', note: '' }); router.refresh() }
    catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return <form onSubmit={submit} className="space-y-3 rounded-2xl border border-border bg-surface p-4">
    <h2 className="text-base font-semibold text-text-primary">Registra una cessione</h2>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-2xs text-text-secondary">Data cessione<input required type="date" className={field} value={f.assignedOn} onChange={e => setF({ ...f, assignedOn: e.target.value })} /></label>
      <label className="text-2xs text-text-secondary">Chi cede (cliente)<input required className={field} value={f.grantor} onChange={e => setF({ ...f, grantor: e.target.value })} /></label>
      <label className="text-2xs text-text-secondary">Importo nominale del credito (€)<input required inputMode="decimal" className={field} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></label>
      <label className="text-2xs text-text-secondary">Tipo di credito (facoltativo)<input className={field} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })} /></label>
      <label className="text-2xs text-text-secondary">Scade l’utilizzo il (se ha una scadenza)<input type="date" className={field} value={f.expiresOn} onChange={e => setF({ ...f, expiresOn: e.target.value })} /></label>
      <label className="text-2xs text-text-secondary">Nota<input className={field} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></label>
    </div>
    <fieldset className="space-y-1">
      <legend className="text-sm font-semibold text-text-primary">Fatture emesse che chiude</legend>
      {open.length === 0 ? <p className="text-2xs text-text-secondary">Nessuna fattura emessa aperta.</p> : <ul className="max-h-56 space-y-1 overflow-y-auto">
        {open.map(o => <li key={o.id}><label className="flex items-center gap-2 text-2xs text-text-secondary"><input type="checkbox" checked={sel.includes(o.id)} onChange={e => setSel(e.target.checked ? [...sel, o.id] : sel.filter(x => x !== o.id))} />{o.label} · {o.date} · {eur(o.total)} IVA inclusa</label></li>)}
      </ul>}
      {sel.length > 0 && Number.isFinite(amount) && amount > 0 && <p className={`text-2xs ${Math.abs(picked - amount) < 0.01 ? 'text-success' : 'text-warning'}`}>Fatture scelte {eur(picked)} · credito {eur(amount)}{Math.abs(picked - amount) < 0.01 ? ' · coincidono' : ` · differenza ${eur(amount - picked)}`}</p>}
    </fieldset>
    {err && <p role="alert" className="text-sm text-error">{err}</p>}
    <button type="submit" disabled={busy} className={button}>{busy ? 'Salvo…' : 'Registra la cessione'}</button>
  </form>
}

export function NewUse({ credits, today }: { credits: { id: string; label: string }[]; today: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [f, setF] = useState({ usedOn: today, amount: '', creditId: '', note: '' })
  const [pdf, setPdf] = useState<{ file: File; f24: F24Letto; nota: string } | null>(null)
  const [letto, setLetto] = useState(false), [sopra, setSopra] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try { await call({ op: 'use', ...f, amount: Number(f.amount.replace(',', '.')), creditId: f.creditId || null }); setF({ ...f, amount: '', note: '' }); router.refresh() }
    catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  async function leggi(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    setErr(''); setPdf(null); setLetto(true)
    try {
      if (!/\.pdf$/i.test(file.name)) throw new Error('Serve il PDF dell’F24.')
      const trovato = (await pagineDelPdf(file)).map(leggiF24).find(r => r.ok)
      if (!trovato || !trovato.ok) throw new Error('Non riconosco un modello F24 in questo PDF.')
      const m = trovato.f24
      if (!m.scadenza || !m.competenza) throw new Error('Il modello non dice la scadenza o il mese di riferimento.')
      if (!m.quadra) throw new Error(`Il modello non quadra al centesimo${m.avvisi.length ? `: ${m.avvisi.join(' · ')}` : ''}. Registralo a mano.`)
      setPdf({ file, f24: m, nota: m.avvisi.join(' · ') })
    } catch (x) { setErr((x as Error).message) } finally { setLetto(false) }
  }

  async function registraPdf() {
    if (!pdf) return
    setBusy(true); setErr('')
    try {
      const r = await salvaF24Letto(pdf.f24, 'crediti')
      const fd = new FormData()
      fd.set('file', pdf.file, pdf.file.name); fd.set('kind', 'f24'); fd.set('esito', r.gia ? 'F24 già registrato' : 'F24 pagato con i crediti d’imposta')
      if (pdf.f24.competenza) fd.set('period', pdf.f24.competenza)
      if (r.id) fd.set('f24_id', r.id)
      // l'originale in archivio; se non parte, il modello è comunque registrato
      await fetch('/api/economics/archivio', { method: 'POST', body: fd }).catch(() => null)
      if (r.gia && !r.pagato) throw new Error('Questo F24 è già registrato e già versato: non cambio il modo in cui è stato pagato.')
      setPdf(null); router.refresh()
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  return <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
    <h2 className="text-base font-semibold text-text-primary">Registra una compensazione in F24</h2>
    <label onDragOver={e => { e.preventDefault(); setSopra(true) }} onDragLeave={() => setSopra(false)} onDrop={e => { e.preventDefault(); setSopra(false); void leggi(e.dataTransfer.files) }}
      className={`block cursor-pointer rounded-xl border-2 border-dashed p-4 text-center transition-colors ${sopra ? 'border-gold bg-gold-dim' : 'border-border-strong hover:bg-surface-hover'}`}>
      <p className="text-sm font-semibold text-text-primary">{letto ? 'Leggo il modello…' : 'Carica l’F24 pagato con i crediti (PDF)'}</p>
      <p className="text-2xs text-text-tertiary">Trascinalo qui o fai clic: il tool legge scadenza e importi, lo registra come pagato con i crediti e ne tiene l’originale.</p>
      <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={e => { void leggi(e.target.files); e.target.value = '' }} />
    </label>
    {pdf && <div className="space-y-2 rounded-xl border border-border bg-surface-hover p-3">
      <p className="text-sm font-semibold text-text-primary">F24 di {meseIt(pdf.f24.competenza!)} · da versare il {pdf.f24.scadenza!.split('-').reverse().join('/')} · {eur(pdf.f24.saldoFinale)}</p>
      <p className="text-2xs text-text-secondary">{pdf.f24.righe.length} righe · quadra al centesimo{pdf.nota ? ` · ${pdf.nota}` : ''}. Si registra come versato il giorno della scadenza, con i crediti d’imposta: il saldo del conto scende di {eur(pdf.f24.saldoFinale)}.</p>
      <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void registraPdf()} className={button}>{busy ? 'Registro…' : 'Registra come pagato con i crediti'}</button><button type="button" disabled={busy} onClick={() => setPdf(null)} className="rounded-lg border border-border-interactive px-4 py-2 text-sm text-text-secondary">Annulla</button></div>
    </div>}
    <details className="rounded-xl border border-border p-3" open={!pdf}>
      <summary className="cursor-pointer text-sm font-semibold text-text-primary">Oppure registrala a mano</summary>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-2xs text-text-secondary">Data del versamento<input required type="date" className={field} value={f.usedOn} onChange={e => setF({ ...f, usedOn: e.target.value })} /></label>
          <label className="text-2xs text-text-secondary">Importo compensato (€)<input required inputMode="decimal" className={field} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></label>
          <label className="text-2xs text-text-secondary">Da quale credito (se non lo indichi, il più vicino a scadere)<select className={field} value={f.creditId} onChange={e => setF({ ...f, creditId: e.target.value })}><option value="">Automatico</option>{credits.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
          <label className="text-2xs text-text-secondary">Nota (es. F24 del…)<input className={field} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></label>
        </div>
        <button type="submit" disabled={busy} className={button}>{busy ? 'Salvo…' : 'Registra la compensazione'}</button>
      </form>
    </details>
    {err && <p role="alert" className="text-sm text-error">{err}</p>}
  </section>
}

export function DeleteButton({ op, id, label }: { op: 'delete' | 'delete_use'; id: string; label: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  return <button type="button" disabled={busy} aria-label={label} className="text-2xs text-text-secondary underline hover:text-error disabled:opacity-50"
    onClick={async () => { if (!window.confirm(op === 'delete' ? 'Eliminare la cessione? Le fatture che chiudeva tornano aperte.' : 'Eliminare questa compensazione?')) return; setBusy(true); try { await call({ op, id }); router.refresh() } finally { setBusy(false) } }}>Elimina</button>
}
