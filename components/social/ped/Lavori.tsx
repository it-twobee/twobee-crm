'use client'

/**
 * §513, §514 — Social → Le mie attività: le task dei progetti social che ho in
 * carico, per scadenza. Si cambia stato e data dalla riga, il resto dalla scheda.
 * Struttura ed eliminazioni stanno nella pagina del progetto.
 */
import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CalendarClock, CheckCircle2, CircleDashed, ListTodo, Loader2, Plus, Search, Trash2, Undo2, UserX } from 'lucide-react'
import { assegnaLavoro, cestinoLavori, commentaLavoro, creaLavoro, datiLavoro, eliminaLavoro, leggiLavoro, modificaLavoro, ripristinaLavoro, scadenzaLavoro, spuntaLavoro, statoLavoro, type SchedaTask, type TaskNelCestino } from '@/app/actions/social-lavori'
import { inCarico, passa, senzaResponsabile, type FiltroLavoro } from '@/lib/social-lavori'
import { giornoBreve } from '@/lib/social-ped'
import type { DatiSocial, TaskLavoro } from '@/lib/social-ped-types'
import { COLUMNS } from '@/components/tasks/task-ui'
import { Chip, Foglio, Pannello, Titolo, Vuoto, bottone, campo, collegamento, nomeDi, primario, quando, useAzione } from './parti'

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
  const [titolo, setTitolo] = useState(t.title)
  const [progetto, setProgetto] = useState(t.project_id ?? '')
  const [conferma, setConferma] = useState(false)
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
          {s.mia && (
            <form onSubmit={e => { e.preventDefault(); esegui(() => modificaLavoro(t.id, { titolo, progettoId: progetto || null }), 'Task aggiornata', onChiudi) }} className="space-y-3 rounded-2xl border border-border bg-surface p-3">
              <label className="block space-y-1 text-sm font-semibold">Titolo
                <input value={titolo} onChange={e => setTitolo(e.target.value)} maxLength={200} required className={campo} />
              </label>
              {t.social && dati.lavori.progetti.length > 0 && (
                <label className="block space-y-1 text-sm font-semibold">Progetto <span className="font-normal text-text-tertiary">(il cliente lo decide lui)</span>
                  <select value={progetto} onChange={e => setProgetto(e.target.value)} className={campo}>
                    {dati.lavori.progetti.map(p => <option key={p.id} value={p.id}>{p.cliente} · {p.nome}</option>)}
                  </select>
                </label>
              )}
              <button type="submit" disabled={inCorso || !titolo.trim() || (titolo.trim() === t.title && progetto === (t.project_id ?? ''))} className={bottone}>Salva titolo e progetto</button>
            </form>
          )}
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
          {s.mia && (
            <section className="border-t border-border pt-4">
              {!conferma ? (
                <button type="button" onClick={() => setConferma(true)} className={`${bottone} inline-flex items-center gap-2 text-error`}><Trash2 className="h-4 w-4" aria-hidden />Elimina task</button>
              ) : (
                <div className="space-y-2 rounded-2xl border border-error/40 bg-error-dim p-3">
                  <p className="text-sm font-semibold text-error">Va nel cestino: la ritrovi per 30 giorni e la ripristini da lì.</p>
                  <div className="flex gap-2">
                    <button type="button" disabled={inCorso} onClick={() => esegui(() => eliminaLavoro(t.id), 'Task nel cestino', onChiudi)} className={primario}>Sì, elimina</button>
                    <button type="button" onClick={() => setConferma(false)} className={bottone}>Annulla</button>
                  </div>
                </div>
              )}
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

/**
 * §583 — «Nuova task» per chi lavora i progetti social. Il **cliente non si sceglie**: lo dice il progetto
 * (e lo rilegge il server in `creaLavoro`), così una task non può finire su un altro cliente. **Niente milestone**:
 * la task cade in «Operatività continua», la milestone di sistema del progetto. Si sceglie progetto, titolo, scadenza.
 */
function NuovaTask({ dati, onChiudi }: { dati: DatiSocial; onChiudi: () => void }) {
  const progetti = dati.lavori.progetti
  const [progetto, setProgetto] = useState(progetti.length === 1 ? progetti[0].id : '')
  const [titolo, setTitolo] = useState('')
  const [scadenza, setScadenza] = useState('')
  const { esegui, inCorso } = useAzione()
  const cliente = progetti.find(p => p.id === progetto)?.cliente
  return (
    <Foglio occhiello="Social" titolo="Nuova task" onChiudi={onChiudi}>
      <form onSubmit={e => { e.preventDefault(); esegui(() => creaLavoro({ progettoId: progetto, titolo, scadenza: scadenza || null }), 'Task creata', onChiudi) }} className="space-y-4">
        <label className="block space-y-1 text-sm font-semibold">Progetto
          <select value={progetto} onChange={e => setProgetto(e.target.value)} required className={campo}>
            <option value="">Scegli il progetto social</option>
            {progetti.map(p => <option key={p.id} value={p.id}>{p.cliente} · {p.nome}</option>)}
          </select>
        </label>
        {cliente && <p className="text-sm text-text-secondary">Cliente: <span className="font-semibold text-text-primary">{cliente}</span> <span className="text-2xs text-text-tertiary">(lo decide il progetto)</span></p>}
        <label className="block space-y-1 text-sm font-semibold">Titolo
          <input value={titolo} onChange={e => setTitolo(e.target.value)} maxLength={200} required placeholder="Es. Carosello 3 · slide e copy" className={campo} />
        </label>
        <label className="block space-y-1 text-sm font-semibold">Scadenza <span className="font-normal text-text-tertiary">(facoltativa)</span>
          <input type="date" value={scadenza} onChange={e => setScadenza(e.target.value)} className={campo} />
        </label>
        <button type="submit" disabled={inCorso || !progetto || !titolo.trim()} className={primario}>Crea task</button>
        <p className="text-2xs text-text-tertiary">La task nasce in carico a te. Se hai sbagliato progetto, lo cambi dalla scheda.</p>
      </form>
    </Foglio>
  )
}

/** §583 — le task tolte negli ultimi 30 giorni: chi le ha tolte (o chi governa) le ripristina */
function Cestino({ onChiudi }: { onChiudi: () => void }) {
  const [righe, setRighe] = useState<TaskNelCestino[] | null>(null)
  const [errore, setErrore] = useState('')
  const { esegui, inCorso } = useAzione()
  const carica = useCallback(async () => {
    const r = await cestinoLavori().catch(() => null)
    if (!r || !r.ok) { setErrore(r ? r.errore : 'Collegamento non riuscito'); return }
    setRighe(r.valore)
  }, [])
  useEffect(() => { void carica() }, [carica])
  return (
    <Foglio occhiello="Ultimi 30 giorni" titolo="Cestino" onChiudi={onChiudi}>
      {errore ? <p role="alert" className="text-sm text-error">{errore}</p> : !righe ? <p className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-text-tertiary" aria-label="Carico" /></p>
        : !righe.length ? <p className="py-6 text-center text-sm text-text-secondary">Il cestino è vuoto.</p> : (
          <ul className="divide-y divide-border">
            {righe.map(r => (
              <li key={r.id} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{r.title}</p><p className="text-2xs text-text-tertiary">{r.progetto} · tolta {quando(r.quando)}</p></div>
                <button type="button" disabled={inCorso} onClick={() => esegui(() => ripristinaLavoro(r.id), 'Task ripristinata', () => void carica())} className={bottone}><Undo2 className="mr-1 inline h-4 w-4" aria-hidden />Ripristina</button>
              </li>
            ))}
          </ul>
        )}
    </Foglio>
  )
}

export function LeMieAttivita({ dati }: { dati: DatiSocial }) {
  const l = dati.lavori
  const io = dati.io.id
  const [filtro, setFiltro] = useState<FiltroLavoro>('aperte')
  const [cliente, setCliente] = useState('')
  const [q, setQ] = useState('')
  const [apertaId, setApertaId] = useState<string | null>(null)
  const [nuova, setNuova] = useState(false)
  const [cestino, setCestino] = useState(false)
  const aperta = l.task.find(t => t.id === apertaId)
  const apri = (t: TaskLavoro) => setApertaId(t.id)

  // le task in carico a me, dei soli progetti social
  const mie = l.task.filter(t => t.social && inCarico(t, io))
  const cerca = q.trim().toLowerCase()
  const perimetro = mie.filter(t => (!cliente || l.progetti.find(p => p.id === t.project_id)?.client_id === cliente || t.client_id === cliente)
    && (!cerca || `${t.title} ${contesto(dati, t)}`.toLowerCase().includes(cerca)))
  const filtrate = perimetro.filter(t => passa(t, filtro, dati.oggi)).sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9'))
  const clienti = Array.from(new Map(l.progetti.map(p => [p.client_id, p.cliente])).entries()).sort((a, b) => a[1].localeCompare(b[1], 'it'))
  const settimana = new Date(Date.parse(`${dati.oggi}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
  const gruppi: [string, TaskLavoro[]][] = filtro === 'fatte' ? [['Completate', filtrate.slice(-100).reverse()]] : [
    ['In ritardo', filtrate.filter(t => !!t.due_date && t.due_date < dati.oggi)],
    ['Prossimi 7 giorni', filtrate.filter(t => !!t.due_date && t.due_date >= dati.oggi && t.due_date <= settimana)],
    ['Più avanti', filtrate.filter(t => !!t.due_date && t.due_date > settimana)],
    ['Senza data', filtrate.filter(t => !t.due_date)],
  ]

  return (
    <div className="space-y-4">
      <Titolo occhiello="Solo tue" titolo="Le mie attività" spiega="Le task dei progetti social che hai in carico, per scadenza. Cambia stato e data dalla riga." />
      {!dati.capacita.sola_lettura && l.progetti.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setNuova(true)} className={`${primario} inline-flex items-center gap-2`}><Plus className="h-4 w-4" aria-hidden />Nuova task</button>
          <button type="button" onClick={() => setCestino(true)} className={`${bottone} inline-flex items-center gap-2`}><Trash2 className="h-4 w-4" aria-hidden />Cestino</button>
        </div>
      )}
      <div role="radiogroup" aria-label="Filtro" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {NUMERI.filter(n => n.k !== 'senza').map(({ k, nome, icona: I, tono }) => (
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
        <select value={cliente} onChange={e => setCliente(e.target.value)} aria-label="Cliente" className={`${campo} !w-auto`}>
          <option value="">Tutti i clienti</option>{clienti.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
        </select>
        {(q || cliente || filtro !== 'aperte') && <button type="button" onClick={() => { setQ(''); setCliente(''); setFiltro('aperte') }} className={collegamento}>Azzera</button>}
      </div>
      {!filtrate.length && <Pannello><Vuoto>{mie.length ? 'Nessuna task con questi filtri.' : 'Non hai task sui progetti social.'}</Vuoto></Pannello>}
      {gruppi.filter(g => g[1].length).map(([nome, righe]) => (
        <Pannello key={nome} titolo={`${nome} · ${righe.length}`}><ul className="divide-y divide-border">{righe.map(t => <RigaTask key={t.id} dati={dati} t={t} apri={apri} sotto={contesto(dati, t)} />)}</ul></Pannello>
      ))}
      {cestino && <Cestino onChiudi={() => setCestino(false)} />}
      {nuova && <NuovaTask dati={dati} onChiudi={() => setNuova(false)} />}
      {aperta && <Scheda key={aperta.id} dati={dati} t={aperta} onChiudi={() => setApertaId(null)} />}
    </div>
  )
}
