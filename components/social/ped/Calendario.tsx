'use client'

/** §516 — il flusso del mese su un calendario che va avanti. Sperimentale. */
import { useState } from 'react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { salvaTappa } from '@/app/actions/social-ped'
import { REGOLA, TAPPE, eventiDelMese, griglia, meseAccanto, type Evento, type Tappa } from '@/lib/social-calendario'
import { giornoBreve, nomeMese } from '@/lib/social-ped'
import type { DatiSocial } from '@/lib/social-ped-types'
import { Chip, Foglio, Pannello, Titolo, Vuoto, bottone, campo, primario, useAzione } from './parti'
import type { Navigazione } from './SocialApp'

const COLORE: Record<Tappa, string> = {
  pubblicazione: 'bg-success-dim text-success', brainstorming: 'bg-gold-dim text-gold-text', realizzazione: 'bg-info-dim text-info',
  approvazione: 'bg-warning-dim text-warning', shooting: 'bg-error-dim text-error', editing: 'bg-surface-active text-text-secondary',
}

function Riga({ e }: { e: Evento }) {
  const [giorno, setGiorno] = useState(e.giorno)
  const [nota, setNota] = useState(e.nota)
  const { esegui, inCorso } = useAzione()
  const salva = (fatto: boolean, ok: string) => esegui(() => salvaTappa(e.mese, e.tappa, e.soggetto.id, { giorno, fatto, nota }), ok)
  return (
    <li className="space-y-2 rounded-2xl border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-lg px-2 py-0.5 text-2xs font-bold ${COLORE[e.tappa]}`}>{REGOLA[e.tappa].nome}</span>
        <strong className="min-w-0 flex-1 break-words text-sm">{e.soggetto.nome}</strong>
        {e.spostato && <Chip>Spostata</Chip>}{e.fatto && <Chip tono="verde">Fatta</Chip>}
      </div>
      <div className="flex flex-wrap gap-2">
        <input type="date" value={giorno} onChange={x => setGiorno(x.target.value)} aria-label="Data" className={`${campo} !w-auto`} />
        <input value={nota} maxLength={1000} onChange={x => setNota(x.target.value)} placeholder="Nota" aria-label="Nota" className={`${campo} !w-auto min-w-40 flex-1`} />
        {(giorno !== e.giorno || nota !== e.nota) && <button type="button" disabled={inCorso || !giorno} onClick={() => salva(e.fatto, 'Salvata')} className={primario}>Salva</button>}
        <button type="button" disabled={inCorso} onClick={() => salva(!e.fatto, e.fatto ? 'Riaperta' : 'Fatta')} className={bottone}><Check className="h-4 w-4" aria-hidden />{e.fatto ? 'Riapri' : 'Fatta'}</button>
      </div>
    </li>
  )
}

export function Calendario({ dati, nav }: { dati: DatiSocial; nav: Navigazione }) {
  const [filtro, setFiltro] = useState<Tappa | ''>('')
  const [aperto, setAperto] = useState<string | null>(null)
  if (!dati.flusso) return <Pannello><Vuoto>Il calendario è da attivare: manca la migration sul database.</Vuoto></Pannello>
  // clienti con un progetto social attivo; le SMM sono quelle che li hanno in carico
  const clienti = dati.clienti.filter(c => c.brand.some(b => b.stato === 'active')).map(c => ({ id: c.id, nome: c.nome }))
  const smm = Array.from(new Set(dati.clienti.map(c => c.smm).filter((x): x is string => !!x))).map(id => ({ id, nome: dati.nomi[id] ?? 'Ex collega' }))
  // una tappa spostata può uscire dal suo mese: si guardano anche i due accanto
  const eventi = [-1, 0, 1].flatMap(n => eventiDelMese(meseAccanto(nav.mese, n), clienti, smm, dati.flusso!.calendario)).filter(e => !filtro || e.tappa === filtro)
  const giorni = griglia(nav.mese)
  const delMese = eventi.filter(e => e.giorno.slice(0, 7) === nav.mese).sort((a, b) => a.giorno.localeCompare(b.giorno))
  const nelGiorno = (g: string) => eventi.filter(e => e.giorno === g)
  const date = Array.from(new Set(delMese.map(e => e.giorno)))
  return (
    <div className="space-y-4">
      <Titolo occhiello="Sperimentale · solo super admin" titolo="Calendario del flusso" spiega="Le date nascono dalla regola delle quattro settimane, per ogni mese. Tocca un giorno per spostarle, spuntarle o annotarle."
        azione={<div className="flex items-center gap-2">
          <button type="button" onClick={() => nav.imposta({ mese: meseAccanto(nav.mese, -1) })} aria-label="Mese precedente" className={bottone}><ChevronLeft className="h-4 w-4" /></button>
          <span className="min-w-36 text-center font-heading text-lg font-bold capitalize">{nomeMese(nav.mese)}</span>
          <button type="button" onClick={() => nav.imposta({ mese: meseAccanto(nav.mese, 1) })} aria-label="Mese successivo" className={bottone}><ChevronRight className="h-4 w-4" /></button>
          <button type="button" onClick={() => nav.imposta({ mese: dati.oggi.slice(0, 7) })} className={bottone}>Oggi</button>
        </div>} />
      <div role="radiogroup" aria-label="Tappa" className="flex flex-wrap gap-1.5">
        <button type="button" role="radio" aria-checked={!filtro} onClick={() => setFiltro('')} className={`rounded-xl border px-3 py-1.5 text-2xs font-semibold ${!filtro ? 'border-gold bg-gold-dim text-gold-text' : 'border-border text-text-secondary'}`}>Tutte</button>
        {TAPPE.map(t => <button key={t} type="button" role="radio" aria-checked={filtro === t} title={REGOLA[t].spiega} onClick={() => setFiltro(filtro === t ? '' : t)}
          className={`rounded-xl border-2 px-3 py-1.5 text-2xs font-semibold ${COLORE[t]} ${filtro === t ? 'border-gold' : 'border-transparent'}`}>{REGOLA[t].settimana}ª · {REGOLA[t].nome}</button>)}
      </div>
      <div className="hidden overflow-hidden rounded-2xl border border-border md:block">
        <div className="grid grid-cols-7 border-b border-border bg-surface-active text-2xs font-bold uppercase text-text-tertiary">
          {['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'].map(d => <span key={d} className="px-2 py-1.5">{d}</span>)}
        </div>
        <div className="grid grid-cols-7">
          {giorni.map(g => {
            const ev = nelGiorno(g)
            const gruppi = TAPPE.map(t => [t, ev.filter(e => e.tappa === t)] as const).filter(x => x[1].length)
            return (
              <button key={g} type="button" disabled={!ev.length} onClick={() => setAperto(g)} aria-label={`${giornoBreve(g)}: ${ev.length} tappe`}
                className={`min-h-24 border-b border-r border-border p-1.5 text-left align-top ${g.slice(0, 7) === nav.mese ? 'bg-surface' : 'bg-background opacity-50'} ${ev.length ? 'hover:bg-surface-hover' : ''}`}>
                <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-2xs font-bold ${g === dati.oggi ? 'bg-gold text-on-gold' : 'text-text-secondary'}`}>{Number(g.slice(8))}</span>
                <span className="mt-1 block space-y-1">
                  {gruppi.map(([t, lista]) => (
                    <span key={t} className={`block truncate rounded-md px-1.5 py-0.5 text-2xs font-semibold ${COLORE[t]} ${lista.every(e => e.fatto) ? 'line-through opacity-60' : ''}`}>
                      {lista.length === 1 ? lista[0].soggetto.nome : `${REGOLA[t].nome} · ${lista.length}`}
                    </span>
                  ))}
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <ul className="space-y-2 md:hidden">
        {date.map(g => <li key={g}><button type="button" onClick={() => setAperto(g)} className="block w-full rounded-2xl border border-border bg-surface p-3 text-left">
          <strong className="text-sm">{giornoBreve(g)}</strong>
          <span className="mt-1 flex flex-wrap gap-1">{nelGiorno(g).map(e => <span key={`${e.tappa}${e.soggetto.id}`} className={`rounded-md px-1.5 py-0.5 text-2xs font-semibold ${COLORE[e.tappa]}`}>{REGOLA[e.tappa].nome} · {e.soggetto.nome}</span>)}</span>
        </button></li>)}
        {!date.length && <li><Vuoto>Nessuna tappa in questo mese.</Vuoto></li>}
      </ul>
      {!clienti.length && <p className="text-sm text-text-tertiary">Nessun cliente con un progetto social attivo.</p>}
      {aperto && (
        <Foglio occhiello="Tappe del giorno" titolo={giornoBreve(aperto)} onChiudi={() => setAperto(null)}>
          <ul className="space-y-2">{nelGiorno(aperto).map(e => <Riga key={`${e.mese}:${e.tappa}:${e.soggetto.id}:${e.giorno}:${e.fatto}:${e.nota}`} e={e} />)}</ul>
          {!nelGiorno(aperto).length && <Vuoto>Nessuna tappa in questo giorno.</Vuoto>}
        </Foglio>
      )}
    </div>
  )
}
