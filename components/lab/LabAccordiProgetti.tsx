'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from '@/components/lab/LabLink'
import { avvioProgetti, pacchettoAccordo, salvaAccordiMassivo } from '@/app/actions/lab-accordi'
import LabAccordoEdit, { field, report, type EditCover, type EditDeal, type EditProject } from '@/components/lab/LabAccordoEdit'

/* §561 — la seconda vista di Accordi: una riga per progetto, con la partenza ufficiale e gli accordi che lo coprono.
   Si modifica una riga o, selezionando più progetti, tutte insieme. */
export type ProjectDealView = { id: string; label: string; status: string; statusLabel: string; billing: string; share: number; amount: number; covers: number; start_date: string | null }
export type ProjectView = { id: string; name: string; client: string; start: string | null; earliest: string | null; mismatch: boolean; state: string; stateLabel: string; monthly: number; oneOff: number; deals: ProjectDealView[] }

const eur = (n: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)
const SORTS = { cliente: 'Cliente', progetto: 'Progetto', avvio: 'Partenza ufficiale', valore: 'Valore' } as const
type SortKey = keyof typeof SORTS
const TONE: Record<string, string> = { attivo: 'bg-success-dim text-success', da_avviare: 'bg-info-dim text-info', sospeso: 'bg-warning-dim text-warning', concluso: 'bg-surface-hover text-text-secondary', senza_accordo: 'bg-error-dim text-error' }

export default function LabAccordiProgetti({ rows, deals, covers, projects }: { rows: ProjectView[]; deals: EditDeal[]; covers: Record<string, EditCover[]>; projects: EditProject[] }) {
  const router = useRouter()
  const [pending, run] = useTransition()
  const [q, setQ] = useState(''), [state, setState] = useState(''), [client, setClient] = useState(''), [sort, setSort] = useState<SortKey>('cliente'), [desc, setDesc] = useState(false)
  const [sel, setSel] = useState<Set<string>>(new Set()), [open, setOpen] = useState<string | null>(null), [armed, setArmed] = useState<string | null>(null)
  const [bulkStart, setBulkStart] = useState(''), [dStatus, setDStatus] = useState(''), [dFrom, setDFrom] = useState(''), [dTo, setDTo] = useState(''), [target, setTarget] = useState('')
  const clients = useMemo(() => Array.from(new Set(rows.map(r => r.client))).sort((a, b) => a.localeCompare(b, 'it')), [rows])
  const visible = useMemo(() => {
    const t = q.trim().toLocaleLowerCase('it')
    const f = rows.filter(r => (!state || r.state === state) && (!client || r.client === client) && (!t || `${r.name} ${r.client} ${r.deals.map(d => d.label).join(' ')}`.toLocaleLowerCase('it').includes(t)))
    const by: Record<SortKey, (a: ProjectView, b: ProjectView) => number> = {
      cliente: (a, b) => a.client.localeCompare(b.client, 'it') || a.name.localeCompare(b.name, 'it'), progetto: (a, b) => a.name.localeCompare(b.name, 'it'),
      avvio: (a, b) => (a.start ?? '9999').localeCompare(b.start ?? '9999'), valore: (a, b) => (a.monthly + a.oneOff) - (b.monthly + b.oneOff) }
    return [...f].sort((a, b) => (desc ? -1 : 1) * by[sort](a, b) || a.id.localeCompare(b.id))
  }, [rows, q, state, client, sort, desc])
  const chosen = rows.filter(r => sel.has(r.id))
  const streamIds = Array.from(new Set(chosen.flatMap(r => r.deals.map(d => d.id))))
  const outside = new Set(streamIds.flatMap(id => (covers[id] ?? []).map(c => c.project_id)).filter(id => !sel.has(id))).size
  const allOn = visible.length > 0 && visible.every(r => sel.has(r.id))
  const toggle = (id: string) => setSel(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const ask = (what: string, fn: () => Promise<void>) => { if (armed !== what) { setArmed(what); return } setArmed(null); run(fn) }
  const done = (ok: boolean) => { if (ok) router.refresh() }

  const setStart = (ids: string[], date: string | null) => async () => done(report(await avvioProgetti(ids, date), 'Partenza ufficiale aggiornata'))
  const patch = { ...(dStatus ? { status: dStatus } : {}), ...(dFrom ? { start_date: dFrom } : {}), ...(dTo ? { end_date: dTo } : {}) }
  const applyDeals = async () => done(report(await salvaAccordiMassivo(streamIds, patch), 'Accordi aggiornati'))
  const addToPackage = async () => {
    const cur = (covers[target] ?? []).map(c => c.project_id), add = chosen.map(r => r.id).filter(id => !cur.includes(id))
    const had = (covers[target] ?? []).some(c => c.percent != null)
    const res = await pacchettoAccordo(target, [...cur, ...add].map(id => ({ project_id: id, percent: null })))
    if (report(res, `Pacchetto: ${add.length} ${add.length === 1 ? 'progetto aggiunto' : 'progetti aggiunti'}${had ? ' · quote riportate a parti uguali' : ''}`)) done(true)
  }
  const bulkTargetDeal = deals.find(d => d.id === target)

  return <div className="space-y-3">
    <div className="grid gap-3 rounded-2xl border border-border bg-surface p-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] lg:items-end">
      <label className="min-w-0 text-2xs text-text-secondary">Cerca progetto, cliente o accordo<input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca" className={`${field} mt-1`} /></label>
      <label className="text-2xs text-text-secondary">Stato<select value={state} onChange={e => setState(e.target.value)} className={`${field} mt-1`}><option value="">Tutti</option>{Object.entries({ attivo: 'Attivo', da_avviare: 'Da avviare', sospeso: 'Sospeso', concluso: 'Concluso', senza_accordo: 'Senza accordo' }).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="text-2xs text-text-secondary">Cliente<select value={client} onChange={e => setClient(e.target.value)} className={`${field} mt-1`}><option value="">Tutti</option>{clients.map(c => <option key={c}>{c}</option>)}</select></label>
      <label className="text-2xs text-text-secondary">Ordina per<select value={sort} onChange={e => setSort(e.target.value as SortKey)} className={`${field} mt-1`}>{Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <button type="button" onClick={() => setDesc(d => !d)} className="min-h-11 rounded-xl border border-border-interactive px-3 text-sm text-text-primary hover:bg-surface-hover">{desc ? 'Decrescente ↓' : 'Crescente ↑'}</button>
    </div>
    <div className="flex flex-wrap items-center gap-3 text-2xs text-text-secondary">
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2"><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(visible.map(r => r.id)))} className="h-5 w-5" />Seleziona i {visible.length} progetti visibili</label>
      <span>{visible.length} di {rows.length} progetti · {sel.size} selezionati</span>
    </div>

    <ul className="space-y-2">
      {visible.map(r => <li key={r.id} className={`rounded-2xl border bg-surface p-3 ${sel.has(r.id) ? 'border-border-strong' : 'border-border'}`}>
        <div className="flex flex-wrap items-start gap-3">
          <input type="checkbox" aria-label={`Seleziona ${r.name}`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} className="mt-1 h-5 w-5 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2"><Link href={`/progetti/${r.id}`} className="text-sm font-semibold text-text-primary underline-offset-2 hover:underline">{r.name}</Link><span className={`rounded-full px-2 py-0.5 text-2xs font-semibold ${TONE[r.state]}`}>{r.stateLabel}</span></div>
            <p className="text-2xs text-text-secondary">{r.client}</p>
            <ul className="flex flex-wrap gap-1.5">{r.deals.map(d => <li key={d.id} className="rounded-lg border border-border px-2 py-1 text-2xs text-text-secondary"><span className="text-text-primary">{d.label}</span> · {d.statusLabel} · {eur(d.amount)}{d.billing === 'recurring' ? '/mese' : ''}{d.covers > 1 && <span className="text-info"> · pacchetto {Math.round(d.share * 100)}% di {d.covers} progetti</span>}</li>)}
              {!r.deals.length && <li className="text-2xs text-text-tertiary">Nessun accordo copre questo progetto.</li>}</ul>
          </div>
          <div className="grid w-full gap-2 text-2xs sm:w-auto sm:min-w-52">
            <label className="text-text-secondary">Partenza ufficiale
              <input type="date" key={`${r.id}-${r.start}`} defaultValue={r.start ?? ''} disabled={pending}
                onBlur={e => { const v = e.target.value; if (v !== (r.start ?? '')) run(setStart([r.id], v || null)) }} className={`${field} mt-1`} /></label>
            {r.mismatch && <p className="text-warning">Il primo accordo parte il {r.earliest}.</p>}
            <p className="tabular-nums text-text-secondary">{r.monthly > 0 && <span>{eur(r.monthly)}/mese</span>}{r.monthly > 0 && r.oneOff > 0 && ' + '}{r.oneOff > 0 && <span>{eur(r.oneOff)} a corpo</span>}{r.monthly === 0 && r.oneOff === 0 && (r.deals.some(d => d.billing === 'recurring' && d.status === 'sospeso') ? 'Canone sospeso' : r.deals.some(d => d.billing === 'recurring' && d.status === 'concluso') ? 'Canone concluso' : 'Valore n/d')}</p>
          </div>
        </div>
        {r.deals.length > 0 && <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id} className="mt-2 min-h-11 rounded-xl px-2 text-sm text-gold-text underline">{open === r.id ? 'Chiudi la modifica' : 'Modifica gli accordi di questo progetto'}</button>}
        {open === r.id && <div className="mt-2 space-y-3">{r.deals.map(d => { const full = deals.find(x => x.id === d.id); return full ? <div key={d.id} className="space-y-2"><p className="text-sm font-semibold text-text-primary">{d.label}</p><LabAccordoEdit deal={full} projects={projects} cover={covers[d.id] ?? []} /></div> : null })}</div>}
      </li>)}
      {!visible.length && <li className="rounded-2xl border border-border bg-surface p-4 text-sm text-text-secondary">Nessun progetto per questa selezione.</li>}
    </ul>

    {sel.size > 0 && <section aria-label="Modifica massiva" className="sticky bottom-3 z-20 space-y-3 rounded-2xl border border-border-strong bg-surface p-4 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-text-primary">{sel.size} {sel.size === 1 ? 'progetto selezionato' : 'progetti selezionati'}</h3><button type="button" onClick={() => { setSel(new Set()); setArmed(null) }} className="min-h-11 rounded-xl px-3 text-sm text-text-secondary underline">Deseleziona</button></div>
      <div className="grid gap-4 lg:grid-cols-3">
        <fieldset disabled={pending} className="space-y-2"><legend className="text-2xs font-semibold text-text-secondary">Partenza ufficiale dei progetti</legend>
          <input type="date" value={bulkStart} onChange={e => { setBulkStart(e.target.value); setArmed(null) }} aria-label="Partenza ufficiale" className={field} />
          <button type="button" disabled={!bulkStart} onClick={() => ask('start', setStart(chosen.map(r => r.id), bulkStart))} className="min-h-11 w-full rounded-xl bg-gold px-3 text-sm font-medium text-on-gold disabled:opacity-50">{armed === 'start' ? `Conferma su ${sel.size}` : `Imposta su ${sel.size}`}</button></fieldset>
        <fieldset disabled={pending} className="space-y-2"><legend className="text-2xs font-semibold text-text-secondary">Accordi di questi progetti · {streamIds.length}</legend>
          <div className="grid grid-cols-3 gap-2"><select aria-label="Stato" value={dStatus} onChange={e => { setDStatus(e.target.value); setArmed(null) }} className={field}><option value="">Stato</option><option value="bozza">Bozza</option><option value="attivo">Attivo</option><option value="sospeso">Sospeso</option><option value="concluso">Concluso</option></select>
            <input type="date" aria-label="Avvio" title="Avvio" value={dFrom} onChange={e => { setDFrom(e.target.value); setArmed(null) }} className={field} /><input type="date" aria-label="Fine" title="Fine" value={dTo} onChange={e => { setDTo(e.target.value); setArmed(null) }} className={field} /></div>
          {outside > 0 && <p className="text-2xs text-warning">Questi accordi coprono anche {outside} {outside === 1 ? 'progetto' : 'progetti'} non selezionat{outside === 1 ? 'o' : 'i'}: cambiano anche per loro.</p>}
          <button type="button" disabled={!streamIds.length || !Object.keys(patch).length} onClick={() => ask('deals', applyDeals)} className="min-h-11 w-full rounded-xl bg-gold px-3 text-sm font-medium text-on-gold disabled:opacity-50">{armed === 'deals' ? `Conferma su ${streamIds.length} accordi` : `Applica a ${streamIds.length} accordi`}</button></fieldset>
        <fieldset disabled={pending} className="space-y-2"><legend className="text-2xs font-semibold text-text-secondary">Aggiungi a un pacchetto</legend>
          <select aria-label="Accordo" value={target} onChange={e => { setTarget(e.target.value); setArmed(null) }} className={field}><option value="">Scegli l’accordo</option>{deals.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}</select>
          {bulkTargetDeal && <p className="text-2xs text-text-secondary">Copre già {(covers[target] ?? []).length} {(covers[target] ?? []).length === 1 ? 'progetto' : 'progetti'}; le quote tornano in parti uguali.</p>}
          <button type="button" disabled={!target} onClick={() => ask('pack', addToPackage)} className="min-h-11 w-full rounded-xl border border-border-interactive px-3 text-sm text-gold-text hover:bg-surface-active disabled:opacity-50">{armed === 'pack' ? `Conferma: aggiungi ${sel.size}` : `Aggiungi i ${sel.size} progetti`}</button></fieldset>
      </div>
      <p className="text-2xs text-text-secondary">Ogni modifica passa dalle regole di Economics e viene riportata accordo per accordo: se uno non può cambiare, gli altri sì e ti dico quale. Gli importi si cambiano uno alla volta.</p>
    </section>}
  </div>
}
