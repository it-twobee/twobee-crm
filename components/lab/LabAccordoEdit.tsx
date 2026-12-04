'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { pacchettoAccordo, salvaAccordoLab } from '@/app/actions/lab-accordi'

/* §561 — modifica di un accordo dal Lab: dati (stato, avvio, fine, importo) e pacchetto (i progetti che copre).
   Le scritture passano dalle azioni di Economics: qui non c'è una regola in più, c'è solo un altro posto da cui farle. */
export type EditDeal = { id: string; label: string; status: string; billing: string; amount: number; start_date: string | null; end_date: string | null }
export type EditProject = { id: string; name: string; client: string }
export type EditCover = { project_id: string; percent: number | null }

export const field = 'min-h-11 w-full rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary'
const STATUS = [['bozza', 'Bozza'], ['attivo', 'Attivo'], ['sospeso', 'Sospeso'], ['concluso', 'Concluso']] as const

export function report(res: { ok: true; fatti: number; saltati: { id: string; errore: string }[] } | { ok: false; errore: string }, done: string) {
  if (!res.ok) { toast.error(res.errore); return false }
  if (res.saltati.length) toast.warning(`${res.fatti} fatti, ${res.saltati.length} non riusciti: ${res.saltati[0].errore}`)
  else toast.success(done)
  return res.fatti > 0
}

export default function LabAccordoEdit({ deal, projects, cover }: { deal: EditDeal; projects: EditProject[]; cover: EditCover[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [status, setStatus] = useState(deal.status), [from, setFrom] = useState(deal.start_date ?? ''), [to, setTo] = useState(deal.end_date ?? '')
  const [amount, setAmount] = useState(String(deal.amount ?? ''))
  const [chosen, setChosen] = useState<Record<string, string>>(() => Object.fromEntries(cover.map(c => [c.project_id, c.percent == null ? '' : String(c.percent)])))
  const [custom, setCustom] = useState(cover.some(c => c.percent != null)), [q, setQ] = useState('')
  const ids = Object.keys(chosen)
  const sum = ids.reduce((t, id) => t + (Number(chosen[id]) || 0), 0)
  const dirty = status !== deal.status || from !== (deal.start_date ?? '') || to !== (deal.end_date ?? '') || Number(amount) !== Number(deal.amount)
  const shown = useMemo(() => projects.filter(p => chosen[p.id] !== undefined || `${p.name} ${p.client}`.toLocaleLowerCase('it').includes(q.toLocaleLowerCase('it'))).slice(0, 60), [projects, chosen, q])

  const saveData = () => start(async () => {
    const patch: Record<string, unknown> = {}
    if (status !== deal.status) patch.status = status
    if (from !== (deal.start_date ?? '')) patch.start_date = from || null
    if (to !== (deal.end_date ?? '')) patch.end_date = to || null
    if (Number(amount) !== Number(deal.amount)) patch.amount = Number(amount)
    if (report(await salvaAccordoLab(deal.id, patch), 'Accordo aggiornato')) router.refresh()
  })
  const savePackage = () => start(async () => {
    if (custom && ids.length > 1 && Math.abs(sum - 100) > 0.5) { toast.error('Le quote devono fare 100%'); return }
    const scelte = ids.map(id => ({ project_id: id, percent: custom && ids.length > 1 ? Number(chosen[id]) : null }))
    if (report(await pacchettoAccordo(deal.id, scelte), ids.length > 1 ? 'Pacchetto aggiornato' : 'Progetto collegato')) router.refresh()
  })
  const toggle = (id: string) => setChosen(c => { const n = { ...c }; if (id in n) delete n[id]; else n[id] = ''; return n })

  return <div className="space-y-4 rounded-xl border border-border bg-surface-hover p-3">
    <fieldset className="space-y-3" disabled={pending}>
      <legend className="text-sm font-semibold text-text-primary">Dati dell’accordo</legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-2xs text-text-secondary">Stato<select value={status} onChange={e => setStatus(e.target.value)} className={`${field} mt-1`}>{STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-2xs text-text-secondary">Avvio<input type="date" value={from} onChange={e => setFrom(e.target.value)} className={`${field} mt-1`} /></label>
        <label className="text-2xs text-text-secondary">Fine<input type="date" value={to} onChange={e => setTo(e.target.value)} className={`${field} mt-1`} /></label>
        <label className="text-2xs text-text-secondary">{deal.billing === 'recurring' ? 'Canone mensile (IVA esclusa)' : 'Totale a corpo (IVA esclusa)'}<input type="number" min="0" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} className={`${field} mt-1 tabular-nums`} /></label>
      </div>
      <p className="text-2xs text-text-secondary">Stato e date passano dalle stesse regole di Economics: una bozza non si attiva senza importo, un accordo con rate incassate non torna in bozza. Le righe dei mesi ancora aperti si riallineano da sole.</p>
      <button type="button" onClick={saveData} disabled={!dirty || pending} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-medium text-on-gold disabled:opacity-50">{pending ? 'Salvo…' : 'Salva i dati'}</button>
    </fieldset>
    <fieldset className="space-y-3 border-t border-border pt-3" disabled={pending}>
      <legend className="text-sm font-semibold text-text-primary">Progetti coperti · {ids.length}</legend>
      <p className="text-2xs text-text-secondary">Un accordo può coprire più progetti (un pacchetto). L’importo si ripartisce per quote, o in parti uguali se non le scrivi.</p>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca un progetto o un cliente da aggiungere" aria-label="Cerca un progetto" className={field} />
      <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-surface">
        {shown.map(p => <li key={p.id} className="flex items-center gap-3 px-3 py-2">
          <input id={`${deal.id}-${p.id}`} type="checkbox" checked={p.id in chosen} onChange={() => toggle(p.id)} className="h-5 w-5 shrink-0" />
          <label htmlFor={`${deal.id}-${p.id}`} className="min-w-0 flex-1 cursor-pointer text-sm text-text-primary"><span className="block truncate">{p.name}</span><span className="block truncate text-2xs text-text-secondary">{p.client}</span></label>
          {custom && ids.length > 1 && p.id in chosen && <input aria-label={`Quota di ${p.name} in percentuale`} type="number" min="0" max="100" step="0.5" value={chosen[p.id]} onChange={e => setChosen(c => ({ ...c, [p.id]: e.target.value }))} placeholder="%" className="min-h-11 w-24 rounded-xl border border-border-interactive bg-surface px-2 text-sm tabular-nums text-text-primary" />}
        </li>)}
        {!shown.length && <li className="px-3 py-3 text-2xs text-text-secondary">Nessun progetto per questa ricerca.</li>}
      </ul>
      {ids.length > 1 && <label className="flex items-center gap-2 text-2xs text-text-secondary"><input type="checkbox" checked={custom} onChange={e => setCustom(e.target.checked)} className="h-4 w-4" />Scrivi le quote in percentuale (altrimenti parti uguali){custom && <span className={Math.abs(sum - 100) > 0.5 ? 'text-warning' : 'text-success'}> · totale {Math.round(sum * 100) / 100}%</span>}</label>}
      <button type="button" onClick={savePackage} disabled={!ids.length || pending} className="min-h-11 rounded-xl border border-border-interactive px-4 text-sm text-gold-text hover:bg-surface-active disabled:opacity-50">Salva i progetti coperti</button>
    </fieldset>
  </div>
}
