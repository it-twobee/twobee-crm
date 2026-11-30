'use client'

/**
 * §513 — i lavori di un account «solo Social»: le proprie task per scadenza e i
 * progetti dei clienti assegnati, milestone per milestone. Si lavora ciò che si
 * ha in carico; il resto si legge e si commenta.
 */
import { useCallback, useEffect, useState } from 'react'
import { ChevronRight, Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { commentaTaskSmm, creaTaskSmm, datiTaskSmm, leggiTaskSmm, milestoneSmm, spuntaVoceSmm, statoTaskSmm, type SchedaTask } from '@/app/actions/social-lavori'
import { STATI_MILESTONE, inCarico } from '@/lib/social-lavori'
import { giornoBreve } from '@/lib/social-ped'
import type { DatiSocial, Lavori as DatiLavori, MilestoneLavoro, TaskLavoro } from '@/lib/social-ped-types'
import { COLUMNS } from '@/components/tasks/task-ui'
import { Chip, Foglio, Pannello, Titolo, Vuoto, bottone, campo, primario, quando, useAzione } from './parti'

const STATO_M: Record<string, string> = { da_fare: 'Da fare', in_corso: 'In corso', in_approvazione: 'In approvazione', completata: 'Completata' }
const contesto = (l: DatiLavori, t: TaskLavoro) =>
  [t.client_id && l.contesti[t.client_id], t.project_id ? l.progetti.find(p => p.id === t.project_id)?.nome ?? l.contesti[t.project_id] : 'Senza progetto'].filter(Boolean).join(' · ')

function RigaTask({ t, io, oggi, sotto, onApri }: { t: TaskLavoro; io: string; oggi: string; sotto?: string; onApri: (t: TaskLavoro) => void }) {
  const { esegui, inCorso } = useAzione()
  const mia = inCarico(t, io)
  const tardi = !!t.due_date && t.due_date < oggi && t.status !== 'completato'
  return (
    <li className="flex flex-wrap items-center gap-2 px-4 py-2.5">
      <button type="button" onClick={() => onApri(t)} className="min-w-40 flex-1 text-left">
        <span className={`block break-words text-sm font-semibold ${t.status === 'completato' ? 'text-text-tertiary line-through' : 'text-text-primary'} hover:text-gold-text`}>{t.title}</span>
        {sotto && <span className="block break-words text-2xs text-text-tertiary">{sotto}</span>}
      </button>
      <span className={`text-2xs tabular ${tardi ? 'font-semibold text-error' : 'text-text-secondary'}`}>{t.due_date ? giornoBreve(t.due_date) : 'Senza data'}</span>
      {mia ? (
        <select value={t.status} disabled={inCorso} aria-label={`Stato di ${t.title}`} onChange={e => esegui(() => statoTaskSmm(t.id, e.target.value), 'Stato aggiornato')} className={`${campo} !w-auto`}>
          {COLUMNS.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
      ) : <Chip>{COLUMNS.find(c => c.key === t.status)?.label ?? t.status}</Chip>}
    </li>
  )
}

function Scheda({ t, sotto, onChiudi }: { t: TaskLavoro; sotto: string; onChiudi: () => void }) {
  const [s, setS] = useState<SchedaTask | null>(null)
  const [errore, setErrore] = useState('')
  const [note, setNote] = useState('')
  const [scadenza, setScadenza] = useState(t.due_date ?? '')
  const [commento, setCommento] = useState('')
  const { esegui, inCorso } = useAzione()
  const carica = useCallback(async (anche = false) => {
    const r = await leggiTaskSmm(t.id).catch(() => null)
    if (!r || !r.ok) { setErrore(r ? r.errore : 'Collegamento non riuscito'); return }
    setS(r.valore)
    if (anche) setNote(r.valore.descrizione)
  }, [t.id])
  useEffect(() => { void carica(true) }, [carica])
  return (
    <Foglio occhiello={sotto} titolo={t.title} onChiudi={onChiudi}>
      {errore ? <p role="alert" className="text-sm text-error">{errore}</p> : !s ? <p className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-text-tertiary" aria-label="Carico" /></p> : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {s.mia ? (
              <select value={t.status} disabled={inCorso} aria-label="Stato" onChange={e => esegui(() => statoTaskSmm(t.id, e.target.value), 'Stato aggiornato')} className={`${campo} !w-auto`}>
                {COLUMNS.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            ) : <Chip>{COLUMNS.find(c => c.key === t.status)?.label}</Chip>}
            <span className="text-2xs text-text-secondary">In carico a: {s.assegnatari.join(', ') || 'nessuno'}</span>
          </div>
          <form onSubmit={e => { e.preventDefault(); esegui(() => datiTaskSmm(t.id, { scadenza: scadenza || null, note }), 'Salvata', () => void carica()) }} className="space-y-3">
            <label className="block space-y-1 text-sm font-semibold">Scadenza
              <input type="date" value={scadenza} disabled={!s.mia} onChange={e => setScadenza(e.target.value)} className={campo} />
            </label>
            <label className="block space-y-1 text-sm font-semibold">Note
              {s.mia ? <textarea rows={5} maxLength={8000} value={note} onChange={e => setNote(e.target.value)} className={campo} />
                : <span className="block whitespace-pre-line break-words font-normal text-text-secondary">{s.descrizione || 'Nessuna nota'}</span>}
            </label>
            {s.mia && <button type="submit" disabled={inCorso} className={primario}>Salva</button>}
          </form>
          {s.checklist.length > 0 && (
            <section className="space-y-1 border-t border-border pt-4">
              <h3 className="font-heading text-base font-bold">Checklist</h3>
              {s.checklist.map(v => (
                <label key={v.id} className="flex min-h-10 items-center gap-3 text-sm">
                  <input type="checkbox" checked={v.is_done} disabled={!s.mia || inCorso} className="h-4 w-4 accent-gold"
                    onChange={() => esegui(() => spuntaVoceSmm(t.id, v.id, !v.is_done), 'Checklist aggiornata', () => void carica())} />
                  <span className={v.is_done ? 'text-text-tertiary line-through' : ''}>{v.content}</span>
                </label>
              ))}
            </section>
          )}
          <section className="space-y-2 border-t border-border pt-4">
            <h3 className="font-heading text-base font-bold">Commenti</h3>
            {s.commenti.map(c => (
              <article key={c.id} className="rounded-xl border border-border bg-surface px-3 py-2">
                <p className="text-2xs font-semibold text-text-secondary">{c.autore} · {quando(c.quando)}</p>
                <p className="whitespace-pre-line break-words text-sm">{c.content}</p>
              </article>
            ))}
            <form onSubmit={e => { e.preventDefault(); esegui(() => commentaTaskSmm(t.id, commento), 'Commento aggiunto', () => { setCommento(''); void carica() }) }} className="space-y-2">
              <textarea rows={2} maxLength={4000} value={commento} onChange={e => setCommento(e.target.value)} aria-label="Nuovo commento" placeholder="Scrivi un commento" className={campo} />
              <button type="submit" disabled={inCorso || !commento.trim()} className={bottone}>Commenta</button>
            </form>
          </section>
        </div>
      )}
    </Foglio>
  )
}

function Milestone({ m, task, io, oggi, onApri }: { m: MilestoneLavoro; task: TaskLavoro[]; io: string; oggi: string; onApri: (t: TaskLavoro) => void }) {
  const [titolo, setTitolo] = useState('')
  const [giorno, setGiorno] = useState('')
  const { esegui, inCorso } = useAzione()
  const mia = m.owner_id === io && m.status !== 'in_approvazione'
  const fatte = task.filter(t => t.status === 'completato').length
  return (
    <details className="group border-t border-border" open={m.status !== 'completata' && task.some(t => inCarico(t, io) && t.status !== 'completato')}>
      <summary className="flex cursor-pointer select-none flex-wrap items-center gap-2 px-4 py-3 hover:bg-surface-hover">
        <ChevronRight className="h-4 w-4 shrink-0 text-text-tertiary transition-transform group-open:rotate-90" aria-hidden />
        <span className="min-w-40 flex-1 break-words text-sm font-bold">{m.title}</span>
        <span className="text-2xs tabular text-text-tertiary">{fatte}/{task.length}</span>
        <span className={`text-2xs ${m.due_date && m.due_date < oggi && m.status !== 'completata' ? 'font-semibold text-error' : 'text-text-secondary'}`}>{m.due_date ? giornoBreve(m.due_date) : 'Senza data'}</span>
        <Chip tono={m.status === 'completata' ? 'verde' : m.status === 'in_corso' ? 'blu' : 'neutro'}>{STATO_M[m.status] ?? m.status}</Chip>
      </summary>
      {mia && (
        <div className="flex flex-wrap items-center gap-2 bg-gold-dim px-4 py-2 text-2xs font-semibold">
          La milestone è in carico a te:
          <select value={m.status} disabled={inCorso} aria-label={`Stato di ${m.title}`} onChange={e => esegui(() => milestoneSmm(m.id, { status: e.target.value, scadenza: m.due_date }), 'Milestone aggiornata')} className={`${campo} !w-auto`}>
            {STATI_MILESTONE.map(s => <option key={s} value={s}>{STATO_M[s]}</option>)}
          </select>
          <input type="date" defaultValue={m.due_date ?? ''} disabled={inCorso} aria-label={`Scadenza di ${m.title}`}
            onBlur={e => { if (e.target.value !== (m.due_date ?? '')) esegui(() => milestoneSmm(m.id, { status: m.status, scadenza: e.target.value || null }), 'Scadenza aggiornata') }} className={`${campo} !w-auto`} />
        </div>
      )}
      <ul className="divide-y divide-border">{task.map(t => <RigaTask key={t.id} t={t} io={io} oggi={oggi} onApri={onApri} />)}</ul>
      <form onSubmit={e => { e.preventDefault(); esegui(() => creaTaskSmm({ milestoneId: m.id, titolo, scadenza: giorno || null }), 'Task creata, in carico a te', () => { setTitolo(''); setGiorno('') }) }}
        className="flex flex-wrap gap-2 px-4 py-3">
        <input required maxLength={200} value={titolo} onChange={e => setTitolo(e.target.value)} placeholder="Nuova task" aria-label={`Nuova task in ${m.title}`} className={`${campo} !w-auto min-w-40 flex-1`} />
        <input type="date" value={giorno} onChange={e => setGiorno(e.target.value)} aria-label="Scadenza della nuova task" className={`${campo} !w-auto`} />
        <button type="submit" disabled={inCorso || !titolo.trim()} className={bottone}><Plus className="h-4 w-4" aria-hidden />Aggiungi</button>
      </form>
    </details>
  )
}

export function Lavori({ dati }: { dati: DatiSocial }) {
  const l = dati.lavori!
  const io = dati.io.id
  const [vista, setVista] = useState<'mie' | 'progetti'>('mie')
  const [apertaId, setApertaId] = useState<string | null>(null)
  const aperta = l.task.find(t => t.id === apertaId)
  const apri = (t: TaskLavoro) => setApertaId(t.id)
  const mie = l.task.filter(t => inCarico(t, io)).sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9'))
  const da = mie.filter(t => t.status !== 'completato')
  const settimana = new Date(Date.parse(`${dati.oggi}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
  const gruppi: [string, TaskLavoro[]][] = [
    ['In ritardo', da.filter(t => !!t.due_date && t.due_date < dati.oggi)],
    ['Prossimi 7 giorni', da.filter(t => !!t.due_date && t.due_date >= dati.oggi && t.due_date <= settimana)],
    ['Più avanti', da.filter(t => !!t.due_date && t.due_date > settimana)],
    ['Senza data', da.filter(t => !t.due_date)],
  ]
  const fatte = mie.filter(t => t.status === 'completato')
  return (
    <div className="space-y-4">
      <Titolo occhiello="Il lavoro in carico" titolo={vista === 'mie' ? 'Le mie task' : 'I progetti dei miei clienti'} spiega={`${da.length} task aperte in carico a te.`}
        azione={<div role="radiogroup" aria-label="Vista" className="flex gap-1">
          {([['mie', 'Le mie task'], ['progetti', 'Progetti']] as const).map(([k, n]) => (
            <button key={k} type="button" role="radio" aria-checked={vista === k} onClick={() => setVista(k)} className={`${bottone} ${vista === k ? 'border-gold bg-gold-dim text-gold-text' : ''}`}>{n}</button>
          ))}
        </div>} />
      {vista === 'mie' ? (
        <>
          {!da.length && <Pannello><Vuoto>Nessuna task aperta in carico a te.</Vuoto></Pannello>}
          {gruppi.filter(g => g[1].length).map(([nome, righe]) => (
            <Pannello key={nome} titolo={`${nome} · ${righe.length}`}><ul className="divide-y divide-border">{righe.map(t => <RigaTask key={t.id} t={t} io={io} oggi={dati.oggi} sotto={contesto(l, t)} onApri={apri} />)}</ul></Pannello>
          ))}
          {fatte.length > 0 && (
            <details className="rounded-2xl border border-border bg-surface">
              <summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold text-text-secondary">Completate ({fatte.length})</summary>
              <ul className="divide-y divide-border border-t border-border">{fatte.slice(-50).reverse().map(t => <RigaTask key={t.id} t={t} io={io} oggi={dati.oggi} sotto={contesto(l, t)} onApri={apri} />)}</ul>
            </details>
          )}
        </>
      ) : (
        <>
          {!l.progetti.length && <Pannello><Vuoto>Nessun progetto: serve un cliente assegnato.</Vuoto></Pannello>}
          {l.progetti.map(p => {
            const sue = l.milestone.filter(m => m.project_id === p.id)
            return (
              <Pannello key={p.id} titolo={p.cliente} spiega={p.nome}>
                {sue.map(m => <Milestone key={m.id} m={m} task={l.task.filter(t => t.milestone_id === m.id)} io={io} oggi={dati.oggi} onApri={apri} />)}
                {!sue.length && <Vuoto>Nessuna milestone in questo progetto.</Vuoto>}
              </Pannello>
            )
          })}
        </>
      )}
      {aperta && <Scheda key={aperta.id} t={aperta} sotto={contesto(l, aperta)} onChiudi={() => setApertaId(null)} />}
    </div>
  )
}
