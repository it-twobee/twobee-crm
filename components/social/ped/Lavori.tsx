'use client'

/**
 * §513, §514 — Social → Lavori: i progetti social in un posto solo, uguale per
 * il team e per le SMM. In cima i numeri che filtrano; sotto, per progetto (con
 * l'avanzamento) o per scadenza. Si crea, si cambia stato e si assegna dalla
 * riga. Struttura ed eliminazioni stanno nella pagina del progetto.
 *
 * Le task non social in carico a chi guarda stanno a parte, in fondo.
 */
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowUpRight, CalendarClock, CheckCircle2, ChevronRight, CircleDashed, ListTodo, Loader2, Plus, Search, UserX } from 'lucide-react'
import { assegnaLavoro, commentaLavoro, creaLavoro, datiLavoro, leggiLavoro, milestoneLavoro, scadenzaLavoro, spuntaLavoro, statoLavoro, type SchedaTask } from '@/app/actions/social-lavori'
import { STATI_MILESTONE, inCarico, passa, senzaResponsabile, type FiltroLavoro } from '@/lib/social-lavori'
import { giornoBreve } from '@/lib/social-ped'
import type { DatiSocial, MilestoneLavoro, TaskLavoro } from '@/lib/social-ped-types'
import { COLUMNS } from '@/components/tasks/task-ui'
import { Chip, Foglio, Pannello, Titolo, Vuoto, bottone, campo, collegamento, nomeDi, primario, quando, useAzione } from './parti'
import type { BaseSocial } from './SocialApp'

const STATO_M: Record<string, string> = { da_fare: 'Da fare', in_corso: 'In corso', in_approvazione: 'In approvazione', completata: 'Completata' }
const NUMERI: { k: FiltroLavoro; nome: string; icona: typeof ListTodo; tono: string }[] = [
  { k: 'aperte', nome: 'Aperte', icona: ListTodo, tono: 'text-text-primary' },
  { k: 'ritardo', nome: 'In ritardo', icona: AlertTriangle, tono: 'text-error' },
  { k: 'settimana', nome: 'Entro 7 giorni', icona: CalendarClock, tono: 'text-warning' },
  { k: 'senza', nome: 'Senza responsabile', icona: UserX, tono: 'text-info' },
  { k: 'fatte', nome: 'Completate', icona: CheckCircle2, tono: 'text-success' },
]

type Ctx = { dati: DatiSocial; apri: (t: TaskLavoro) => void }
const puoGovernare = (d: DatiSocial) => d.capacita.gestione && !d.capacita.sola_lettura
const puoToccare = (d: DatiSocial, t: TaskLavoro) => !d.capacita.sola_lettura && (inCarico(t, d.io.id) || (d.capacita.gestione && t.social) || (senzaResponsabile(t) && t.social))
const contesto = (d: DatiSocial, t: TaskLavoro) => {
  const p = d.lavori.progetti.find(x => x.id === t.project_id)
  return p ? p.cliente : [t.client_id && d.lavori.contesti[t.client_id], t.project_id ? d.lavori.contesti[t.project_id] : 'Senza progetto'].filter(Boolean).join(' · ')
}

/** chi ce l'ha: menu per chi assegna, nome per gli altri. Con più persone non si sovrascrive */
function Chi({ dati, t }: { dati: DatiSocial; t: TaskLavoro }) {
  const { esegui, inCorso } = useAzione()
  const tutti = Array.from(new Set([t.assignee_id, ...t.assegnatari].filter((x): x is string => !!x)))
  if (!puoGovernare(dati) || !t.social || tutti.length > 1) {
    return <span className="text-2xs text-text-secondary">{tutti.length > 1 ? `${nomeDi(dati, tutti[0])} +${tutti.length - 1}` : tutti[0] ? nomeDi(dati, tutti[0]) : 'Nessuno'}</span>
  }
  return (
    <select value={tutti[0] ?? ''} disabled={inCorso} aria-label={`Responsabile di ${t.title}`}
      onChange={e => esegui(() => assegnaLavoro(t.id, e.target.value || null), 'Assegnata')} className={`${campo} !w-44`}>
      <option value="">Da assegnare</option>
      {tutti[0] && !dati.team.some(p => p.id === tutti[0]) && <option value={tutti[0]}>{nomeDi(dati, tutti[0])}</option>}
      {dati.team.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
    </select>
  )
}

function RigaTask({ dati, t, apri, sotto }: Ctx & { t: TaskLavoro; sotto?: string }) {
  const { esegui, inCorso } = useAzione()
  const fatta = t.status === 'completato'
  const tardi = !!t.due_date && t.due_date < dati.oggi && !fatta
  const tocca = puoToccare(dati, t)
  return (
    <li className="flex flex-wrap items-center gap-2 px-4 py-2 sm:flex-nowrap">
      <button type="button" disabled={!tocca || inCorso} onClick={() => esegui(() => statoLavoro(t.id, fatta ? 'da_fare' : 'completato'), fatta ? 'Riaperta' : 'Completata')}
        aria-label={fatta ? `Riapri ${t.title}` : `Completa ${t.title}`} className={`shrink-0 rounded-full p-1 disabled:opacity-40 ${fatta ? 'text-success' : 'text-text-tertiary hover:text-success'}`}>
        {fatta ? <CheckCircle2 className="h-5 w-5" /> : <CircleDashed className="h-5 w-5" />}
      </button>
      <button type="button" onClick={() => apri(t)} className="min-w-40 flex-1 text-left">
        <span className={`block break-words text-sm font-semibold hover:text-gold-text ${fatta ? 'text-text-tertiary line-through' : 'text-text-primary'}`}>{t.title}</span>
        {sotto && <span className="block break-words text-2xs text-text-tertiary">{sotto}</span>}
      </button>
      {tocca ? (
        <input key={t.due_date ?? ''} type="date" defaultValue={t.due_date ?? ''} disabled={inCorso} aria-label={`Scadenza di ${t.title}`}
          onBlur={e => { if (e.target.value !== (t.due_date ?? '')) esegui(() => scadenzaLavoro(t.id, e.target.value || null), 'Scadenza aggiornata') }}
          className={`${campo} !w-36 ${tardi ? '!text-error' : ''}`} />
      ) : <span className={`w-20 shrink-0 text-2xs tabular ${tardi ? 'font-semibold text-error' : 'text-text-secondary'}`}>{t.due_date ? giornoBreve(t.due_date) : 'Senza data'}</span>}
      <Chi dati={dati} t={t} />
      {tocca ? (
        <select value={t.status} disabled={inCorso} aria-label={`Stato di ${t.title}`} onChange={e => esegui(() => statoLavoro(t.id, e.target.value), 'Stato aggiornato')} className={`${campo} !w-36`}>
          {COLUMNS.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
      ) : <span className="w-36 shrink-0"><Chip>{COLUMNS.find(c => c.key === t.status)?.label ?? t.status}</Chip></span>}
    </li>
  )
}

function Scheda({ dati, t, onChiudi }: { dati: DatiSocial; t: TaskLavoro; onChiudi: () => void }) {
  const [s, setS] = useState<SchedaTask | null>(null)
  const [errore, setErrore] = useState('')
  const [note, setNote] = useState('')
  const [scadenza, setScadenza] = useState(t.due_date ?? '')
  const [commento, setCommento] = useState('')
  const { esegui, inCorso } = useAzione()
  const carica = useCallback(async (anche = false) => {
    const r = await leggiLavoro(t.id).catch(() => null)
    if (!r || !r.ok) { setErrore(r ? r.errore : 'Collegamento non riuscito'); return }
    setS(r.valore)
    if (anche) setNote(r.valore.descrizione)
  }, [t.id])
  useEffect(() => { void carica(true) }, [carica])
  return (
    <Foglio occhiello={contesto(dati, t)} titolo={t.title} onChiudi={onChiudi}>
      {errore ? <p role="alert" className="text-sm text-error">{errore}</p> : !s ? <p className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-text-tertiary" aria-label="Carico" /></p> : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {s.mia ? (
              <select value={t.status} disabled={inCorso} aria-label="Stato" onChange={e => esegui(() => statoLavoro(t.id, e.target.value), 'Stato aggiornato')} className={`${campo} !w-auto`}>
                {COLUMNS.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            ) : <Chip>{COLUMNS.find(c => c.key === t.status)?.label}</Chip>}
            <span className="text-2xs text-text-secondary">In carico a: {s.assegnatari.join(', ') || 'nessuno'}</span>
          </div>
          <form onSubmit={e => { e.preventDefault(); esegui(() => datiLavoro(t.id, { scadenza: scadenza || null, note }), 'Salvata', () => void carica()) }} className="space-y-3">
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
                    onChange={() => esegui(() => spuntaLavoro(t.id, v.id, !v.is_done), 'Checklist aggiornata', () => void carica())} />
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
            {!dati.capacita.sola_lettura && (
              <form onSubmit={e => { e.preventDefault(); esegui(() => commentaLavoro(t.id, commento), 'Commento aggiunto', () => { setCommento(''); void carica() }) }} className="space-y-2">
                <textarea rows={2} maxLength={4000} value={commento} onChange={e => setCommento(e.target.value)} aria-label="Nuovo commento" placeholder="Scrivi un commento" className={campo} />
                <button type="submit" disabled={inCorso || !commento.trim()} className={bottone}>Commenta</button>
              </form>
            )}
          </section>
        </div>
      )}
    </Foglio>
  )
}

function Milestone({ dati, apri, m, tutte, visibili, filtrato }: Ctx & { m: MilestoneLavoro; tutte: TaskLavoro[]; visibili: TaskLavoro[]; filtrato: boolean }) {
  const [titolo, setTitolo] = useState('')
  const [giorno, setGiorno] = useState('')
  const [chi, setChi] = useState('')
  const [scelta, setScelta] = useState<boolean | null>(null)
  const { esegui, inCorso } = useAzione()
  const governa = puoGovernare(dati)
  const tocca = !dati.capacita.sola_lettura && (m.owner_id === dati.io.id || governa) && m.status !== 'in_approvazione'
  const fatte = tutte.filter(t => t.status === 'completato').length
  // aperta da sé quando c'è qualcosa da vedere; poi decide chi guarda
  const aperta = scelta ?? (visibili.length > 0 && m.status !== 'completata')
  return (
    <div className="border-t border-border">
      <button type="button" onClick={() => setScelta(!aperta)} aria-expanded={aperta} className="flex w-full flex-wrap items-center gap-2 px-4 py-2.5 text-left hover:bg-surface-hover">
        <ChevronRight className={`h-4 w-4 shrink-0 text-text-tertiary transition-transform ${aperta ? 'rotate-90' : ''}`} aria-hidden />
        <span className="min-w-40 flex-1 break-words text-sm font-bold">{m.title}</span>
        <span className="text-2xs tabular text-text-tertiary">{fatte}/{tutte.length} fatte</span>
        <span className={`text-2xs ${m.due_date && m.due_date < dati.oggi && m.status !== 'completata' ? 'font-semibold text-error' : 'text-text-secondary'}`}>{m.due_date ? giornoBreve(m.due_date) : 'Senza data'}</span>
        <Chip tono={m.status === 'completata' ? 'verde' : m.status === 'in_corso' ? 'blu' : 'neutro'}>{STATO_M[m.status] ?? m.status}</Chip>
      </button>
      {aperta && (
        <div className="bg-background">
          {tocca && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2 text-2xs font-semibold text-text-secondary">
              Milestone{m.owner_id ? ` di ${nomeDi(dati, m.owner_id)}` : ''}:
              <select value={m.status} disabled={inCorso} aria-label={`Stato di ${m.title}`} onChange={e => esegui(() => milestoneLavoro(m.id, { status: e.target.value, scadenza: m.due_date }), 'Milestone aggiornata')} className={`${campo} !w-auto`}>
                {STATI_MILESTONE.map(s => <option key={s} value={s}>{STATO_M[s]}</option>)}
              </select>
              <input key={m.due_date ?? ''} type="date" defaultValue={m.due_date ?? ''} disabled={inCorso} aria-label={`Scadenza di ${m.title}`}
                onBlur={e => { if (e.target.value !== (m.due_date ?? '')) esegui(() => milestoneLavoro(m.id, { status: m.status, scadenza: e.target.value || null }), 'Scadenza aggiornata') }} className={`${campo} !w-auto`} />
            </div>
          )}
          <ul className="divide-y divide-border border-t border-border">{visibili.map(t => <RigaTask key={t.id} dati={dati} t={t} apri={apri} />)}</ul>
          {!visibili.length && <p className="border-t border-border px-4 py-3 text-2xs text-text-tertiary">{filtrato ? 'Nessuna task con questi filtri.' : 'Nessuna task.'}</p>}
          {!dati.capacita.sola_lettura && (
            <form onSubmit={e => { e.preventDefault(); esegui(() => creaLavoro({ milestoneId: m.id, titolo, scadenza: giorno || null, assegnatario: chi || null }), 'Task creata', () => { setTitolo(''); setGiorno('') }) }}
              className="flex flex-wrap gap-2 border-t border-border px-4 py-2">
              <input required maxLength={200} value={titolo} onChange={e => setTitolo(e.target.value)} placeholder="+ Nuova task" aria-label={`Nuova task in ${m.title}`} className={`${campo} !w-auto min-w-40 flex-1`} />
              <input type="date" value={giorno} onChange={e => setGiorno(e.target.value)} aria-label="Scadenza della nuova task" className={`${campo} !w-auto`} />
              {governa && (
                <select value={chi} onChange={e => setChi(e.target.value)} aria-label="Responsabile della nuova task" className={`${campo} !w-44`}>
                  <option value="">A me</option>{dati.team.filter(p => p.id !== dati.io.id).map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              )}
              <button type="submit" disabled={inCorso || !titolo.trim()} className={bottone}><Plus className="h-4 w-4" aria-hidden />Aggiungi</button>
            </form>
          )}
        </div>
      )}
    </div>
  )
}

/** `progetti`: il lavoro dei clienti social, con chi fa cosa. `miei`: la lista personale, anche fuori dal social */
export function Lavori({ dati, base, modo = 'progetti' }: { dati: DatiSocial; base: BaseSocial; modo?: 'progetti' | 'miei' }) {
  const miei = modo === 'miei'
  const l = dati.lavori
  const io = dati.io.id
  const vista = miei ? 'scadenza' : 'progetti'
  const [filtro, setFiltro] = useState<FiltroLavoro>('aperte')
  const [cliente, setCliente] = useState('')
  const [persona, setPersona] = useState(miei ? io : '')
  const [q, setQ] = useState('')
  const [apertaId, setApertaId] = useState<string | null>(null)
  const aperta = l.task.find(t => t.id === apertaId)
  const apri = (t: TaskLavoro) => setApertaId(t.id)

  const idProgetti = new Set(l.progetti.map(p => p.id))
  // fuori dai progetti del perimetro, le social restano visibili se sono mie
  const social = miei ? l.task.filter(t => inCarico(t, io)) : l.task.filter(t => t.social)
  const cerca = q.trim().toLowerCase()
  const perimetro = social.filter(t => (!persona || inCarico(t, persona))
    && (!cliente || l.progetti.find(p => p.id === t.project_id)?.client_id === cliente || t.client_id === cliente)
    && (!cerca || `${t.title} ${contesto(dati, t)}`.toLowerCase().includes(cerca)))
  const filtrate = perimetro.filter(t => passa(t, filtro, dati.oggi)).sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9'))
  const carico = new Map<string, { aperte: number; ritardo: number }>()
  for (const t of social.filter(t => t.status !== 'completato')) for (const id of Array.from(new Set([t.assignee_id, ...t.assegnatari].filter((x): x is string => !!x)))) {
    const c = carico.get(id) ?? { aperte: 0, ritardo: 0 }
    carico.set(id, { aperte: c.aperte + 1, ritardo: c.ritardo + (passa(t, 'ritardo', dati.oggi) ? 1 : 0) })
  }
  const clienti = Array.from(new Map(l.progetti.map(p => [p.client_id, p.cliente])).entries()).sort((a, b) => a[1].localeCompare(b[1], 'it'))
  const stretto = (!miei && !!persona) || !!cerca || filtro !== 'aperte'
  const progetti = l.progetti.filter(p => (!cliente || p.client_id === cliente) && (!stretto || filtrate.some(t => t.project_id === p.id)))
    .sort((a, b) => filtrate.filter(t => t.project_id === b.id).length - filtrate.filter(t => t.project_id === a.id).length || a.cliente.localeCompare(b.cliente, 'it'))
  const settimana = new Date(Date.parse(`${dati.oggi}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
  const gruppi: [string, TaskLavoro[]][] = filtro === 'fatte' ? [['Completate', filtrate.slice(-100).reverse()]] : [
    ['In ritardo', filtrate.filter(t => !!t.due_date && t.due_date < dati.oggi)],
    ['Prossimi 7 giorni', filtrate.filter(t => !!t.due_date && t.due_date >= dati.oggi && t.due_date <= settimana)],
    ['Più avanti', filtrate.filter(t => !!t.due_date && t.due_date > settimana)],
    ['Senza data', filtrate.filter(t => !t.due_date)],
  ]
  const fuoriPerimetro = filtrate.filter(t => !idProgetti.has(t.project_id ?? ''))

  return (
    <div className="space-y-4">
      <Titolo occhiello={miei ? 'Solo tue' : 'Progetti social'} titolo={miei ? 'Le mie attività' : 'Lavori'}
        spiega={miei ? 'Tutto ciò che hai in carico, dentro e fuori dai progetti social, per scadenza. Cambia stato e data dalla riga.' : 'I progetti social per cliente: avanzamento, milestone e task di tutti. Tocca un numero o una persona per filtrare.'} />
      {!miei && carico.size > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Carico per persona">
          {Array.from(carico.entries()).sort((a, b) => b[1].ritardo - a[1].ritardo || b[1].aperte - a[1].aperte).map(([id, c]) => (
            <button key={id} type="button" aria-pressed={persona === id} onClick={() => setPersona(persona === id ? '' : id)}
              className={`rounded-2xl border-2 px-3 py-2 text-left ${persona === id ? 'border-gold bg-gold-dim' : 'border-border bg-surface hover:bg-surface-hover'}`}>
              <span className="block text-sm font-bold">{nomeDi(dati, id)}</span>
              <span className="block text-2xs text-text-secondary">{c.aperte} aperte{c.ritardo > 0 && <span className="font-semibold text-error"> · {c.ritardo} in ritardo</span>}</span>
            </button>
          ))}
        </div>
      )}
      <div role="radiogroup" aria-label="Filtro" className="grid grid-cols-2 gap-2 sm:grid-cols-5 [&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1">
        {NUMERI.filter(n => !miei || n.k !== 'senza').map(({ k, nome, icona: I, tono }) => (
          <button key={k} type="button" role="radio" aria-checked={filtro === k} onClick={() => setFiltro(k)}
            className={`rounded-2xl border-2 p-3 text-left ${filtro === k ? 'border-gold bg-gold-dim' : 'border-border bg-surface hover:bg-surface-hover'}`}>
            <span className="flex items-center justify-between"><span className={`font-heading text-2xl font-bold tabular ${tono}`}>{perimetro.filter(t => passa(t, k, dati.oggi)).length}</span><I className={`h-4 w-4 ${tono}`} aria-hidden /></span>
            <span className="text-2xs font-semibold text-text-secondary">{nome}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-48 flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" aria-hidden />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca task o cliente" aria-label="Cerca" className={`${campo} pl-9`} />
        </label>
        {!miei && <select value={cliente} onChange={e => setCliente(e.target.value)} aria-label="Cliente" className={`${campo} !w-auto`}>
          <option value="">Tutti i clienti</option>{clienti.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
        </select>}
        {!miei && <select value={persona} onChange={e => setPersona(e.target.value)} aria-label="Persona" className={`${campo} !w-auto`}>
          <option value="">Tutte le persone</option><option value={io}>Solo le mie</option>
          {dati.team.filter(p => p.id !== io).map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>}
        {(q || cliente || (!miei && persona) || filtro !== 'aperte') && <button type="button" onClick={() => { setQ(''); setCliente(''); setPersona(miei ? io : ''); setFiltro('aperte') }} className={collegamento}>Azzera</button>}
      </div>

      {vista === 'progetti' ? (
        <>
          {!progetti.length && <Pannello><Vuoto>{l.progetti.length ? 'Nessun progetto con questi filtri.' : 'Nessun progetto social: serve un cliente assegnato.'}</Vuoto></Pannello>}
          {progetti.map(p => {
            const sue = social.filter(t => t.project_id === p.id)
            const fatte = sue.filter(t => t.status === 'completato').length
            const tardi = sue.filter(t => passa(t, 'ritardo', dati.oggi)).length
            const milestone = l.milestone.filter(m => m.project_id === p.id && (!stretto || filtrate.some(t => t.milestone_id === m.id)))
            const sciolte = filtrate.filter(t => t.project_id === p.id && !l.milestone.some(m => m.id === t.milestone_id))
            return (
              <section key={p.id} className="overflow-hidden rounded-2xl border border-border bg-surface">
                <div className="space-y-2 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-0 flex-1"><h3 className="break-words font-heading text-lg font-bold">{p.cliente}</h3><p className="break-words text-2xs text-text-tertiary">{p.nome}</p></div>
                    {tardi > 0 && <Chip tono="rosso">{tardi} in ritardo</Chip>}
                    {base !== '/smm' && <Link href={`${base}/progetti/${p.id}`} className={bottone}>Apri progetto<ArrowUpRight className="h-4 w-4" aria-hidden /></Link>}
                  </div>
                  <div className="flex items-center gap-3">
                    <div role="progressbar" aria-label={`Avanzamento di ${p.cliente}`} aria-valuemin={0} aria-valuemax={sue.length} aria-valuenow={fatte} className="h-2 flex-1 overflow-hidden rounded-full bg-surface-active">
                      <div className="h-full rounded-full bg-gold" style={{ width: `${sue.length ? (fatte / sue.length) * 100 : 0}%` }} />
                    </div>
                    <span className="text-2xs font-semibold tabular text-text-secondary">{fatte} di {sue.length}</span>
                  </div>
                </div>
                {milestone.map(m => <Milestone key={m.id} dati={dati} apri={apri} m={m} filtrato={stretto} tutte={social.filter(t => t.milestone_id === m.id)} visibili={filtrate.filter(t => t.milestone_id === m.id)} />)}
                {sciolte.length > 0 && <div className="border-t border-border"><p className="px-4 pt-2 text-2xs font-semibold text-text-tertiary">Senza milestone</p><ul className="divide-y divide-border">{sciolte.map(t => <RigaTask key={t.id} dati={dati} t={t} apri={apri} />)}</ul></div>}
                {!milestone.length && !sciolte.length && <p className="border-t border-border px-4 py-3 text-2xs text-text-tertiary">Nessuna milestone.</p>}
              </section>
            )
          })}
          {fuoriPerimetro.length > 0 && <Pannello titolo="Le mie task su altri progetti social"><ul className="divide-y divide-border">{fuoriPerimetro.map(t => <RigaTask key={t.id} dati={dati} t={t} apri={apri} sotto={contesto(dati, t)} />)}</ul></Pannello>}
        </>
      ) : (
        <>
          {!filtrate.length && <Pannello><Vuoto>Nessuna task con questi filtri.</Vuoto></Pannello>}
          {gruppi.filter(g => g[1].length).map(([nome, righe]) => (
            <Pannello key={nome} titolo={`${nome} · ${righe.length}`}><ul className="divide-y divide-border">{righe.map(t => <RigaTask key={t.id} dati={dati} t={t} apri={apri} sotto={contesto(dati, t)} />)}</ul></Pannello>
          ))}
        </>
      )}

      {aperta && <Scheda key={aperta.id} dati={dati} t={aperta} onChiudi={() => setApertaId(null)} />}
    </div>
  )
}
