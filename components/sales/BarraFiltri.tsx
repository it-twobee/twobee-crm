'use client'

/**
 * §440 — cercare, filtrare, ordinare, e ritrovare quello che si è fatto.
 *
 * Prima i filtri stavano in un pannello di chip che si apriva sotto la barra,
 * l'ordinamento era un `select` con una freccia a parte, e al ricarico sparivano
 * tutti e due. Qui ogni filtro attivo è **una frase che si legge** («Fase:
 * Nuovo lead, In contatto ×») e si cambia cliccandola; se ne aggiunge uno da
 * «+ Filtro», che elenca solo le variabili che hanno valori; le date hanno gli
 * intervalli pronti e il calendario per quello libero. Sopra, le tre domande
 * che si fanno ogni mattina sono un clic: miei, da richiamare, fermi.
 *
 * Lo stato non vive qui: arriva dal componente e torna al componente, che lo
 * scrive nell'indirizzo e lo ricorda (`lib/sales-vista.ts`).
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  Search, Plus, X, ArrowUpDown, ArrowUp, ArrowDown, ChevronLeft, Bookmark, Check, Trash2, Share2, Users, PhoneCall, Hourglass, CalendarRange,
  SlidersHorizontal, ChevronDown,
} from 'lucide-react'
import { FILTRABILI, opzioni, type Riga, type Scelte } from '@/lib/sales-filtri'
import {
  CAMPI_DATA, CRITERI, CRITERI_FREQUENTI, ETICHETTA_DATA, ETICHETTA_RAPIDA, ORDINE_BASE, PRONTI, RAPIDE, VUOTO,
  etichettaFiltroData, quantiAttivi, scrivi, type CampoData, type Criterio, type FiltroData, type Rapida, type StatoElenco,
} from '@/lib/sales-vista'
import { leggiViste, salvaVista, eliminaVista, type VistaSalvata } from '@/app/actions/sales-viste'
import { giornoEOraRoma } from '@/lib/sales-timeline'
import { Popover } from '@/components/shared/Popover'
import { MiniCalendario } from '@/components/shared/MiniCalendario'

const chip = (on: boolean) =>
  `text-xs font-semibold px-3 py-1.5 rounded-xl border transition-colors ${on
    ? 'border-[color:color-mix(in_srgb,var(--color-gold)_40%,transparent)] bg-gold-dim text-gold-text'
    : 'border-border text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`
const voce = 'w-full flex items-center gap-2 px-3 py-2 text-left text-xs text-text-primary hover:bg-surface-hover'
const ICONA_RAPIDA: Record<Rapida, typeof Users> = { miei: Users, richiamare: PhoneCall, fermi: Hourglass }

type Etichette = {
  valore: (campo: string, v: string) => string
}

/** una variabile da filtrare: una scelta multipla o una data */
type Variabile = { tipo: 'scelta'; campo: string; etichetta: string } | { tipo: 'data'; campo: CampoData; etichetta: string }

function PassoScelta({ campo, etichetta, righe, scelti, onCambia, etichette, onIndietro }: {
  campo: string; etichetta: string; righe: Riga[]; scelti: string[]
  onCambia: (v: string[]) => void; etichette: Etichette; onIndietro?: () => void
}) {
  const f = FILTRABILI.find(x => x.campo === campo)!
  const ops = opzioni(righe, f)
  const [q, setQ] = useState('')
  const viste = ops.filter(o => !q || etichette.valore(campo, o.valore).toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="py-1">
      <div className="flex items-center gap-1 px-2 py-1.5 border-b border-border">
        {onIndietro && <button type="button" onClick={onIndietro} aria-label="Torna alle variabili" className="p-1 text-text-tertiary hover:text-text-primary"><ChevronLeft className="w-4 h-4" /></button>}
        <span className="text-xs font-semibold text-text-primary flex-1">{etichetta}</span>
        {scelti.length > 0 && <button type="button" onClick={() => onCambia([])} className="text-2xs text-text-tertiary hover:text-text-primary">Nessuno</button>}
      </div>
      {ops.length > 8 && (
        <div className="px-2 pt-2">
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={`Cerca in ${etichetta.toLowerCase()}`} aria-label={`Cerca in ${etichetta}`}
            className="w-full bg-background border border-border-interactive rounded-lg px-2 py-1 text-xs text-text-primary" />
        </div>
      )}
      <div role="group" aria-label={etichetta} className="py-1">
        {viste.map(o => {
          const on = scelti.includes(o.valore)
          return (
            <button key={o.valore} type="button" role="checkbox" aria-checked={on}
              onClick={() => onCambia(on ? scelti.filter(x => x !== o.valore) : [...scelti, o.valore])} className={voce}>
              <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-gold border-gold text-on-gold' : 'border-border-strong'}`}>
                {on && <Check className="w-3 h-3" strokeWidth={3} />}
              </span>
              <span className="flex-1 truncate">{etichette.valore(campo, o.valore)}</span>
              <span className="text-2xs text-text-tertiary tabular">{o.quante}</span>
            </button>
          )
        })}
        {!viste.length && <p className="px-3 py-2 text-2xs text-text-tertiary">Nessun valore</p>}
      </div>
    </div>
  )
}

function PassoData({ campo, attuale, onCambia, onIndietro }: {
  campo: CampoData; attuale: FiltroData | undefined; onCambia: (f: FiltroData | undefined) => void; onIndietro?: () => void
}) {
  const oggi = giornoEOraRoma(Date.now()).giorno
  const [libero, setLibero] = useState(attuale?.tipo === 'intervallo')
  const [dal, setDal] = useState(attuale?.tipo === 'intervallo' ? attuale.dal : null)
  const [al, setAl] = useState(attuale?.tipo === 'intervallo' ? attuale.al : null)
  /* il primo clic è l'inizio, il secondo la fine; un terzo ricomincia.
     Cliccare prima della data di partenza la sposta invece di fare un
     intervallo rovesciato. */
  const clic = (g: string) => {
    if (!dal || (dal && al)) { setDal(g); setAl(null); return }
    if (g < dal) { setDal(g); return }
    setAl(g)
    onCambia({ tipo: 'intervallo', dal, al: g })
  }
  return (
    <div className="py-1">
      <div className="flex items-center gap-1 px-2 py-1.5 border-b border-border">
        {onIndietro && <button type="button" onClick={onIndietro} aria-label="Torna alle variabili" className="p-1 text-text-tertiary hover:text-text-primary"><ChevronLeft className="w-4 h-4" /></button>}
        <span className="text-xs font-semibold text-text-primary flex-1">{ETICHETTA_DATA[campo]}</span>
        {attuale && <button type="button" onClick={() => onCambia(undefined)} className="text-2xs text-text-tertiary hover:text-text-primary">Togli</button>}
      </div>
      <div className="py-1">
        {PRONTI[campo].map(p => {
          const on = JSON.stringify(p.filtro) === JSON.stringify(attuale)
          return (
            <button key={p.etichetta} type="button" role="radio" aria-checked={on} onClick={() => { setLibero(false); onCambia(p.filtro) }} className={voce}>
              <span className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${on ? 'bg-gold border-gold' : 'border-border-strong'}`}>
                {on && <Check className="w-3 h-3 text-on-gold" strokeWidth={3} />}
              </span>
              {p.etichetta}
            </button>
          )
        })}
        <button type="button" onClick={() => setLibero(v => !v)} aria-expanded={libero} className={voce}>
          <CalendarRange className="w-4 h-4 text-text-tertiary" />Intervallo dal calendario…
        </button>
      </div>
      {libero && (
        <div className="px-3 pb-3 space-y-2">
          <p className="text-2xs text-text-tertiary">
            {!dal ? 'Clicca il primo giorno' : !al ? 'Ora l’ultimo giorno' : etichettaFiltroData(campo, { tipo: 'intervallo', dal, al })}
          </p>
          <MiniCalendario valore={al ?? dal ?? oggi} oggi={oggi} intervallo={{ dal, al }} onScegli={clic} etichetta={`Intervallo di ${ETICHETTA_DATA[campo].toLowerCase()}`} />
          {dal && !al && (
            <div className="flex gap-2">
              <button type="button" onClick={() => onCambia({ tipo: 'intervallo', dal, al: null })} className="text-2xs text-gold-text underline">Solo dal {dal.slice(8)}/{dal.slice(5, 7)} in poi</button>
              <button type="button" onClick={() => { setAl(dal); onCambia({ tipo: 'intervallo', dal, al: dal }) }} className="text-2xs text-gold-text underline">Solo quel giorno</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Filtro({ variabile, stato, setStato, righe, etichette }: {
  variabile: Variabile; stato: StatoElenco; setStato: (s: StatoElenco) => void; righe: Riga[]; etichette: Etichette
}) {
  const [aperto, setAperto] = useState(false)
  const bottone = useRef<HTMLButtonElement>(null)
  const togli = () => variabile.tipo === 'scelta'
    ? setStato({ ...stato, scelte: { ...stato.scelte, [variabile.campo]: [] } })
    : setStato({ ...stato, date: Object.fromEntries(Object.entries(stato.date).filter(([k]) => k !== variabile.campo)) })
  let testo = ''
  if (variabile.tipo === 'scelta') {
    const v = stato.scelte[variabile.campo] ?? []
    const nomi = v.map(x => etichette.valore(variabile.campo, x))
    testo = nomi.length > 2 ? `${nomi.slice(0, 2).join(', ')} +${nomi.length - 2}` : nomi.join(', ')
  } else {
    testo = etichettaFiltroData(variabile.campo, stato.date[variabile.campo]!)
  }
  return (
    <span className="inline-flex items-center rounded-xl border border-[color:color-mix(in_srgb,var(--color-gold)_40%,transparent)] bg-gold-dim text-gold-text text-xs max-w-full">
      <button ref={bottone} type="button" onClick={() => setAperto(v => !v)} aria-expanded={aperto}
        className="pl-3 pr-1 py-1.5 truncate max-w-[18rem]" title={`${variabile.etichetta}: ${testo}`}>
        <span className="text-text-secondary">{variabile.etichetta}:</span> <span className="font-semibold">{testo}</span>
      </button>
      <button type="button" onClick={togli} aria-label={`Togli il filtro ${variabile.etichetta}`} className="px-1.5 py-1.5 hover:text-text-primary">
        <X className="w-3.5 h-3.5" />
      </button>
      <Popover ancora={bottone} aperto={aperto} onChiudi={() => setAperto(false)} etichetta={`Filtro ${variabile.etichetta}`} larghezza={300}>
        {variabile.tipo === 'scelta'
          ? <PassoScelta campo={variabile.campo} etichetta={variabile.etichetta} righe={righe} scelti={stato.scelte[variabile.campo] ?? []}
              etichette={etichette} onCambia={v => setStato({ ...stato, scelte: { ...stato.scelte, [variabile.campo]: v } })} />
          : <PassoData campo={variabile.campo} attuale={stato.date[variabile.campo]}
              onCambia={f => { setStato({ ...stato, date: f ? { ...stato.date, [variabile.campo]: f } : Object.fromEntries(Object.entries(stato.date).filter(([k]) => k !== variabile.campo)) }); if (f && f.tipo !== 'intervallo') setAperto(false) }} />}
      </Popover>
    </span>
  )
}

function AggiungiFiltro({ stato, setStato, righe, etichette }: {
  stato: StatoElenco; setStato: (s: StatoElenco) => void; righe: Riga[]; etichette: Etichette
}) {
  const [aperto, setAperto] = useState(false)
  const [passo, setPasso] = useState<Variabile | null>(null)
  const [q, setQ] = useState('')
  const bottone = useRef<HTMLButtonElement>(null)
  const variabili: Variabile[] = useMemo(() => [
    ...CAMPI_DATA.map(c => ({ tipo: 'data' as const, campo: c, etichetta: ETICHETTA_DATA[c] })),
    // si offrono solo le variabili che hanno valori: un filtro senza opzioni è un vicolo cieco
    ...FILTRABILI.filter(f => opzioni(righe, f).length > 0).map(f => ({ tipo: 'scelta' as const, campo: f.campo, etichetta: f.etichetta })),
  ], [righe])
  const chiudi = () => { setAperto(false); setPasso(null); setQ('') }
  const filtrate = variabili.filter(v => !q || v.etichetta.toLowerCase().includes(q.toLowerCase()))

  return (
    <>
      <button ref={bottone} type="button" onClick={() => aperto ? chiudi() : setAperto(true)} aria-expanded={aperto}
        className="inline-flex items-center gap-1 text-xs font-semibold text-text-secondary border border-dashed border-border-strong px-3 py-1.5 rounded-xl hover:text-text-primary hover:bg-surface-hover">
        <Plus className="w-3.5 h-3.5" />Filtro
      </button>
      <Popover ancora={bottone} aperto={aperto} onChiudi={chiudi} etichetta="Aggiungi un filtro" larghezza={300}>
        {!passo ? (
          <div className="py-1">
            <div className="px-2 py-1.5 border-b border-border">
              <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Filtra per…" aria-label="Cerca una variabile"
                className="w-full bg-background border border-border-interactive rounded-lg px-2 py-1 text-xs text-text-primary" />
            </div>
            {filtrate.map((v, i) => {
              const attivo = v.tipo === 'data' ? !!stato.date[v.campo] : !!stato.scelte[v.campo]?.length
              const primaScelta = v.tipo === 'scelta' && filtrate[i - 1]?.tipo === 'data'
              return (
                <div key={v.campo}>
                  {primaScelta && <div className="border-t border-border my-1" />}
                  <button type="button" onClick={() => setPasso(v)} className={voce}>
                    {v.tipo === 'data' ? <CalendarRange className="w-3.5 h-3.5 text-text-tertiary" /> : <span className="w-3.5" />}
                    <span className="flex-1">{v.etichetta}</span>
                    {attivo && <span className="w-1.5 h-1.5 rounded-full bg-gold" aria-label="attivo" />}
                  </button>
                </div>
              )
            })}
          </div>
        ) : passo.tipo === 'scelta' ? (
          <PassoScelta campo={passo.campo} etichetta={passo.etichetta} righe={righe} scelti={stato.scelte[passo.campo] ?? []} etichette={etichette}
            onIndietro={() => setPasso(null)} onCambia={v => setStato({ ...stato, scelte: { ...stato.scelte, [passo.campo]: v } })} />
        ) : (
          <PassoData campo={passo.campo} attuale={stato.date[passo.campo]} onIndietro={() => setPasso(null)}
            onCambia={f => {
              setStato({ ...stato, date: f ? { ...stato.date, [passo.campo]: f } : Object.fromEntries(Object.entries(stato.date).filter(([k]) => k !== passo.campo)) })
              if (f && f.tipo !== 'intervallo') chiudi()
            }} />
        )}
      </Popover>
    </>
  )
}

function Ordina({ stato, setStato }: { stato: StatoElenco; setStato: (s: StatoElenco) => void }) {
  const [aperto, setAperto] = useState(false)
  const [tutti, setTutti] = useState(false)
  const bottone = useRef<HTMLButtonElement>(null)
  const ordine = stato.ordine.length ? stato.ordine : ORDINE_BASE
  const nome = (campo: string) => CRITERI.find(c => c.campo === campo)?.etichetta ?? campo
  const primo = ordine[0], secondo = ordine[1]
  const imposta = (o: Criterio[]) => setStato({ ...stato, ordine: o })
  const elenco = tutti ? CRITERI : CRITERI.slice(0, CRITERI_FREQUENTI)
  /* il verso che ci si aspetta: le date dalla più recente, i nomi dalla A */
  const versoNaturale = (campo: string) => ['company_name', 'stage', 'priority'].includes(campo) ? 'su' as const : 'giu' as const

  const riga = (c: { campo: string; etichetta: string }, n: 0 | 1) => {
    const sel = n === 0 ? primo : secondo
    const on = sel?.campo === c.campo
    return (
      <div key={c.campo} className={`flex items-center ${on ? 'bg-gold-dim' : ''}`}>
        <button type="button" role="radio" aria-checked={on}
          onClick={() => n === 0
            ? imposta([{ campo: c.campo, verso: on ? primo.verso : versoNaturale(c.campo) }, ...(secondo && secondo.campo !== c.campo ? [secondo] : [])])
            : imposta([primo, { campo: c.campo, verso: on ? secondo!.verso : versoNaturale(c.campo) }])}
          className="flex-1 flex items-center gap-2 px-3 py-1.5 text-left text-xs text-text-primary hover:bg-surface-hover">
          <span className="w-3.5">{on && <Check className="w-3.5 h-3.5 text-gold-text" />}</span>{c.etichetta}
        </button>
        {on && (
          <div className="flex pr-2" role="radiogroup" aria-label="Verso">
            {(['su', 'giu'] as const).map(v => (
              <button key={v} type="button" role="radio" aria-checked={sel!.verso === v} aria-label={v === 'su' ? 'Crescente' : 'Decrescente'}
                onClick={() => n === 0 ? imposta([{ ...primo, verso: v }, ...(secondo ? [secondo] : [])]) : imposta([primo, { ...secondo!, verso: v }])}
                className={`p-1 rounded ${sel!.verso === v ? 'text-gold-text' : 'text-text-tertiary hover:text-text-primary'}`}>
                {v === 'su' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <button ref={bottone} type="button" onClick={() => setAperto(v => !v)} aria-expanded={aperto}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary border border-border px-3 py-1.5 rounded-xl hover:text-text-primary hover:bg-surface-hover">
        <ArrowUpDown className="w-3.5 h-3.5" />
        <span className="truncate max-w-[14rem]">{nome(primo.campo)} {primo.verso === 'su' ? '↑' : '↓'}{secondo ? `, poi ${nome(secondo.campo).toLowerCase()} ${secondo.verso === 'su' ? '↑' : '↓'}` : ''}</span>
      </button>
      <Popover ancora={bottone} aperto={aperto} onChiudi={() => setAperto(false)} etichetta="Ordina l'elenco" larghezza={280}>
        <div className="py-1">
          <p className="px-3 pt-1.5 pb-1 text-2xs font-semibold text-text-tertiary uppercase tracking-wide">Ordina per</p>
          <div role="radiogroup" aria-label="Ordina per">{elenco.map(c => riga(c, 0))}</div>
          {!tutti && <button type="button" onClick={() => setTutti(true)} className="px-3 py-1.5 text-2xs text-gold-text underline">Altri campi…</button>}
          <div className="border-t border-border mt-1 pt-1">
            <p className="px-3 pt-1 pb-1 text-2xs font-semibold text-text-tertiary uppercase tracking-wide">Poi per</p>
            <button type="button" role="radio" aria-checked={!secondo} onClick={() => imposta([primo])}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs text-text-secondary hover:bg-surface-hover">
              <span className="w-3.5">{!secondo && <Check className="w-3.5 h-3.5 text-gold-text" />}</span>Nient’altro
            </button>
            <div role="radiogroup" aria-label="Poi per">{elenco.filter(c => c.campo !== primo.campo).map(c => riga(c, 1))}</div>
          </div>
        </div>
      </Popover>
    </>
  )
}

function Viste({ stato, setStato, leggiQuery }: { stato: StatoElenco; setStato: (s: StatoElenco) => void; leggiQuery: (q: string) => StatoElenco }) {
  const [aperto, setAperto] = useState(false)
  const [viste, setViste] = useState<VistaSalvata[] | null>(null)
  const [nome, setNome] = useState('')
  const [condivisa, setCondivisa] = useState(false)
  const [lavoro, setLavoro] = useState(false)
  const bottone = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (aperto && !viste) leggiViste().then(setViste).catch(() => setViste([])) }, [aperto, viste])
  const attuale = scrivi(stato)
  const corrente = viste?.find(v => v.query === attuale)

  const esegui = async (fn: () => Promise<VistaSalvata[]>, ok?: string) => {
    setLavoro(true)
    try { setViste(await fn()); if (ok) toast.success(ok) } catch (e) { toast.error((e as Error).message) } finally { setLavoro(false) }
  }
  const mie = (viste ?? []).filter(v => v.mia)
  const altrui = (viste ?? []).filter(v => !v.mia)

  const riga = (v: VistaSalvata) => (
    <div key={v.id} className={`group flex items-center ${v.query === attuale ? 'bg-gold-dim' : ''}`}>
      <button type="button" onClick={() => { setStato(leggiQuery(v.query)); setAperto(false) }} className="flex-1 min-w-0 px-3 py-1.5 text-left hover:bg-surface-hover">
        <span className="block text-xs text-text-primary truncate">{v.nome}</span>
        {!v.mia && <span className="block text-2xs text-text-tertiary truncate">di {v.autore}</span>}
      </button>
      {v.mia && (
        <div className="flex items-center pr-2 gap-0.5">
          {v.query !== attuale && (
            <button type="button" disabled={lavoro} title="Salva i filtri di adesso in questa vista" aria-label={`Aggiorna ${v.nome} con i filtri di adesso`}
              onClick={() => void esegui(() => salvaVista({ id: v.id, nome: v.nome, query: attuale, condivisa: v.condivisa }), 'Vista aggiornata')}
              className="p-1 text-text-tertiary hover:text-text-primary"><Check className="w-3.5 h-3.5" /></button>
          )}
          <button type="button" disabled={lavoro} aria-pressed={v.condivisa} aria-label={v.condivisa ? `Smetti di condividere ${v.nome}` : `Condividi ${v.nome} con il team`}
            title={v.condivisa ? 'Condivisa con il team' : 'Solo tua'}
            onClick={() => void esegui(() => salvaVista({ id: v.id, nome: v.nome, query: v.query, condivisa: !v.condivisa }))}
            className={`p-1 ${v.condivisa ? 'text-gold-text' : 'text-text-tertiary hover:text-text-primary'}`}><Share2 className="w-3.5 h-3.5" /></button>
          <button type="button" disabled={lavoro} aria-label={`Elimina ${v.nome}`}
            onClick={() => void esegui(() => eliminaVista(v.id))}
            className="p-1 text-text-tertiary hover:text-error"><Trash2 className="w-3.5 h-3.5" /></button>
        </div>
      )}
    </div>
  )

  return (
    <>
      <button ref={bottone} type="button" onClick={() => setAperto(v => !v)} aria-expanded={aperto}
        className={`inline-flex items-center gap-1.5 ${chip(!!corrente)}`}>
        <Bookmark className="w-3.5 h-3.5" /><span className="truncate max-w-[10rem]">{corrente ? corrente.nome : 'Viste'}</span>
      </button>
      <Popover ancora={bottone} aperto={aperto} onChiudi={() => setAperto(false)} etichetta="Viste salvate" larghezza={300}>
        <div className="py-1">
          {!viste && <p className="px-3 py-2 text-2xs text-text-tertiary">Carico…</p>}
          {viste && !viste.length && <p className="px-3 py-2 text-2xs text-text-tertiary">Nessuna vista salvata. Imposta filtri e ordine, poi dagli un nome qui sotto.</p>}
          {mie.length > 0 && <p className="px-3 pt-1.5 pb-0.5 text-2xs font-semibold text-text-tertiary uppercase tracking-wide">Le mie</p>}
          {mie.map(riga)}
          {altrui.length > 0 && <p className="px-3 pt-2 pb-0.5 text-2xs font-semibold text-text-tertiary uppercase tracking-wide">Del team</p>}
          {altrui.map(riga)}
          <form className="border-t border-border mt-1 px-3 py-2 space-y-1.5"
            onSubmit={e => { e.preventDefault(); if (!nome.trim()) return; void esegui(() => salvaVista({ nome, query: attuale, condivisa }), 'Vista salvata').then(() => { setNome(''); setCondivisa(false) }) }}>
            <p className="text-2xs font-semibold text-text-tertiary uppercase tracking-wide">Salva la vista di adesso</p>
            <div className="flex gap-1.5">
              <input value={nome} onChange={e => setNome(e.target.value)} maxLength={60} placeholder="Nome, es. «I miei caldi»" aria-label="Nome della vista"
                className="flex-1 min-w-0 bg-background border border-border-interactive rounded-lg px-2 py-1 text-xs text-text-primary" />
              <button type="submit" disabled={lavoro || !nome.trim()} className="text-xs font-semibold bg-gold text-on-gold px-2.5 py-1 rounded-lg disabled:opacity-40">Salva</button>
            </div>
            <label className="flex items-center gap-1.5 text-2xs text-text-secondary">
              <input type="checkbox" checked={condivisa} onChange={e => setCondivisa(e.target.checked)} className="accent-gold" />Visibile a tutto il team
            </label>
          </form>
        </div>
      </Popover>
    </>
  )
}

export function BarraFiltri({ stato, setStato, righe, etichette, conteggio, gruppi, fasi, moduli, conOrdine, leggiQuery }: {
  stato: StatoElenco
  setStato: (s: StatoElenco) => void
  /** tutte le righe: le opzioni dei filtri si contano su quello che esiste */
  righe: Riga[]
  etichette: Etichette
  conteggio: { mostrate: number; totali: number }
  /** i gruppi di fase, col loro numero; assenti nella vista dei numeri */
  gruppi?: { chiave: string; etichetta: string; quante: number }[]
  /** §461 — una fase per chip, col suo numero: quanti lead ci sono ora, dato il resto dei filtri */
  fasi?: { chiave: string; etichetta: string; quante: number }[]
  /** §495 — un modulo Meta per chip, con lo stesso conteggio delle fasi */
  moduli?: { chiave: string; etichetta: string; quante: number }[]
  conOrdine: boolean
  leggiQuery: (q: string) => StatoElenco
}) {
  const attivi = quantiAttivi(stato)
  /* un chip accende o spegne un valore della sua scelta, e la scelta vuota
     sparisce dallo stato: fasi e moduli passano tutti e due da qui */
  const alterna = (campo: string, valore: string) => {
    const scelte = stato.scelte[campo] ?? []
    const prossime = scelte.includes(valore) ? scelte.filter(x => x !== valore) : [...scelte, valore]
    const { [campo]: _tolta, ...resto } = stato.scelte
    setStato({ ...stato, scelte: prossime.length ? { ...resto, [campo]: prossime } : resto })
  }
  const righeChip = (campo: string, voci: { chiave: string; etichetta: string; quante: number }[], etichetta: string) => (
    <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label={etichetta}>
      {voci.map(v => {
        const on = (stato.scelte[campo] ?? []).includes(v.chiave)
        return (
          <button key={v.chiave} type="button" aria-pressed={on} onClick={() => alterna(campo, v.chiave)} className={chip(on)}>
            {v.etichetta}<span className="ml-1.5 tabular text-text-tertiary">{v.quante}</span>
          </button>
        )
      })}
    </div>
  )
  const filtriScelta = FILTRABILI.filter(f => stato.scelte[f.campo]?.length)
  const filtriData = CAMPI_DATA.filter(c => stato.date[c])
  const [q, setQ] = useState(stato.q)
  // la ricerca aspetta che smetti di scrivere: l'indirizzo non cambia a ogni tasto
  useEffect(() => { setQ(stato.q) }, [stato.q])
  useEffect(() => {
    if (q === stato.q) return
    const t = setTimeout(() => setStato({ ...stato, q }), 250)
    return () => clearTimeout(t)
  }, [q, stato, setStato])

  /* §507 — chiuso di partenza, e come lo si lascia in questo browser */
  const [espanso, setEspanso] = useState(false)
  useEffect(() => { try { setEspanso(localStorage.getItem('twobee-crm-filtri') === '1') } catch {} }, [])
  const apriChiudi = () => setEspanso(v => {
    try { localStorage.setItem('twobee-crm-filtri', v ? '0' : '1') } catch {}
    return !v
  })
  const [pannello, setPannello] = useState(false)
  useEffect(() => {
    if (!pannello) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPannello(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [pannello])

  /* §496 — ogni pezzo una volta sola: sul desktop sta in riga, sotto i 1024px
     dentro il pannello dei filtri. Due copie della stessa barra sarebbero due
     barre che divergono al primo ritocco. */
  const cerca = (
    <label className="relative flex-1 min-w-0 lg:min-w-48 lg:max-w-sm">
      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-tertiary" aria-hidden />
      <input value={q} onChange={e => setQ(e.target.value)} aria-label="Cerca fra i lead" placeholder="Azienda, referente, telefono…"
        className="w-full bg-surface border border-border-interactive rounded-xl pl-8 pr-8 py-2 text-sm text-text-primary" />
      {q && <button type="button" onClick={() => { setQ(''); setStato({ ...stato, q: '' }) }} aria-label="Svuota la ricerca"
        className="absolute right-2 top-1/2 -translate-y-1/2 text-text-tertiary hover:text-text-primary"><X className="w-4 h-4" /></button>}
    </label>
  )
  /* le tre domande di ogni mattina, a un clic: si escludono a vicenda */
  const rapide = (
    <div className="flex items-center gap-1.5 flex-wrap" role="radiogroup" aria-label="Viste rapide">
      {RAPIDE.map(r => {
        const I = ICONA_RAPIDA[r]
        const on = stato.rapida === r
        return (
          <button key={r} type="button" role="radio" aria-checked={on} onClick={() => setStato({ ...stato, rapida: on ? null : r })}
            className={`inline-flex items-center gap-1.5 ${chip(on)}`}>
            <I className="w-3.5 h-3.5" />{ETICHETTA_RAPIDA[r]}
          </button>
        )
      })}
    </div>
  )
  const chipGruppi = gruppi?.map(g => (
    <button key={g.chiave} type="button" onClick={() => setStato({ ...stato, gruppo: g.chiave })} aria-pressed={stato.gruppo === g.chiave}
      className={`shrink-0 whitespace-nowrap ${chip(stato.gruppo === g.chiave)}`}>
      {g.etichetta}<span className="ml-1.5 tabular text-text-tertiary">{g.quante}</span>
    </button>
  ))
  /* §495 — da quale modulo Meta sono arrivati: con un modulo solo la riga
     non dice niente, e non si mostra */
  const conModuli = !!moduli && moduli.length > 1
  const altriFiltri = (
    <>
      {filtriData.map(c => <Filtro key={c} variabile={{ tipo: 'data', campo: c, etichetta: ETICHETTA_DATA[c] }} stato={stato} setStato={setStato} righe={righe} etichette={etichette} />)}
      {filtriScelta.map(f => <Filtro key={f.campo} variabile={{ tipo: 'scelta', campo: f.campo, etichetta: f.etichetta }} stato={stato} setStato={setStato} righe={righe} etichette={etichette} />)}
      <AggiungiFiltro stato={stato} setStato={setStato} righe={righe} etichette={etichette} />
    </>
  )
  const scelti = filtriScelta.length + filtriData.length + (gruppi && stato.gruppo !== 'tutti' ? 1 : 0)
  const filtrato = attivi > 0 || !!stato.q || stato.gruppo !== 'tutti'
  const azzera = filtrato && (
    <button type="button" onClick={() => { setQ(''); setStato({ ...VUOTO, ordine: stato.ordine }) }}
      className="inline-flex items-center gap-1 text-xs text-text-tertiary hover:text-text-primary px-1">
      <X className="w-3.5 h-3.5" />Azzera
    </button>
  )
  const quanti = conteggio.mostrate === conteggio.totali ? `${conteggio.totali} lead` : `${conteggio.mostrate} di ${conteggio.totali} lead`

  return (
    <div className="space-y-2">
      {/* §496 — sotto i 1024px: la ricerca, un bottone per tutto il resto, e i
          gruppi in una riga che scorre di lato. Prima erano quindici righe di
          chip a 390px, e il primo lead cominciava sotto il primo schermo. */}
      <div className="lg:hidden space-y-2">
        <div className="flex items-center gap-2">
          {cerca}
          <button type="button" onClick={() => setPannello(true)} aria-haspopup="dialog"
            className={`inline-flex items-center gap-1.5 shrink-0 self-stretch ${chip(attivi > 0)}`}>
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden />Filtri
            {attivi > 0 && <span className="tabular">{attivi}</span>}
          </button>
        </div>
        {gruppi && (
          <div className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto">
            <div className="flex items-center gap-1.5 w-max">{chipGruppi}</div>
          </div>
        )}
        {filtrato && (
          <div className="flex items-center gap-2">
            <span className="text-2xs text-text-tertiary tabular" aria-live="polite">{quanti}</span>
            {azzera}
          </div>
        )}
      </div>

      {/* §507 — sul desktop una riga sola: cerca, le tre domande del mattino e
          «Filtri». Stati, fasi e moduli stanno nel pannello che si apre; da
          chiuso, quello che sta filtrando resta scritto sotto. */}
      <div className="hidden lg:block space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          {cerca}
          <button type="button" onClick={apriChiudi} aria-expanded={espanso} aria-controls="filtri-lead"
            className={`inline-flex items-center gap-1.5 ${chip(espanso || scelti > 0)}`}>
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden />Filtri
            {scelti > 0 && <span className="min-w-5 px-1 rounded-full bg-gold text-on-gold text-2xs tabular text-center">{scelti}</span>}
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${espanso ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          {rapide}
          <Viste stato={stato} setStato={setStato} leggiQuery={leggiQuery} />
          <span className="ml-auto flex items-center gap-2">
            {conOrdine && <Ordina stato={stato} setStato={setStato} />}
            <span className="text-2xs text-text-tertiary tabular" aria-live="polite">{quanti}</span>
          </span>
        </div>

        {espanso && (
          <div id="filtri-lead" className="bg-surface border border-border rounded-2xl p-3 space-y-2.5">
            {gruppi && <RigaFiltri titolo="Mostra"><div className="flex items-center gap-1.5 flex-wrap">{chipGruppi}</div></RigaFiltri>}
            {fasi && <RigaFiltri titolo="Fase">{righeChip('stage', fasi, 'Filtra per stato')}</RigaFiltri>}
            {conModuli && <RigaFiltri titolo="Modulo">{righeChip('form', moduli!, 'Filtra per modulo')}</RigaFiltri>}
            <RigaFiltri titolo="Altro"><div className="flex items-center gap-1.5 flex-wrap">{altriFiltri}{azzera}</div></RigaFiltri>
          </div>
        )}

        {!espanso && (scelti > 0 || filtrato) && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {gruppi && stato.gruppo !== 'tutti' && (
              <button type="button" onClick={() => setStato({ ...stato, gruppo: 'tutti' })}
                aria-label="Togli il filtro per gruppo" className={`inline-flex items-center gap-1 ${chip(true)}`}>
                {gruppi.find(g => g.chiave === stato.gruppo)?.etichetta}<X className="w-3.5 h-3.5" />
              </button>
            )}
            {filtriData.map(c => <Filtro key={c} variabile={{ tipo: 'data', campo: c, etichetta: ETICHETTA_DATA[c] }} stato={stato} setStato={setStato} righe={righe} etichette={etichette} />)}
            {filtriScelta.map(f => <Filtro key={f.campo} variabile={{ tipo: 'scelta', campo: f.campo, etichetta: f.etichetta }} stato={stato} setStato={setStato} righe={righe} etichette={etichette} />)}
            {azzera}
          </div>
        )}
      </div>

      {pannello && (
        <div className="lg:hidden fixed inset-0 z-50 bg-background flex flex-col" role="dialog" aria-modal="true" aria-label="Filtri">
          <div className="flex items-center justify-between gap-3 px-4 h-14 border-b border-border shrink-0">
            <h2 className="text-base font-bold text-text-primary">Filtri</h2>
            <button type="button" onClick={() => setPannello(false)} aria-label="Chiudi i filtri"
              className="p-2 -mr-2 text-text-secondary hover:text-text-primary"><X className="w-5 h-5" /></button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
            <Sezione titolo="Viste rapide">
              <div className="space-y-2">{rapide}<Viste stato={stato} setStato={setStato} leggiQuery={leggiQuery} /></div>
            </Sezione>
            {fasi && <Sezione titolo="Fase">{righeChip('stage', fasi, 'Filtra per stato')}</Sezione>}
            {conModuli && <Sezione titolo="Modulo">{righeChip('form', moduli!, 'Filtra per modulo')}</Sezione>}
            <Sezione titolo="Altri filtri"><div className="flex items-center gap-1.5 flex-wrap">{altriFiltri}</div></Sezione>
            {conOrdine && <Sezione titolo="Ordine"><Ordina stato={stato} setStato={setStato} /></Sezione>}
          </div>
          <div className="flex items-center gap-3 px-4 py-3 border-t border-border shrink-0">
            {azzera}
            <button type="button" onClick={() => setPannello(false)}
              className="ml-auto text-sm font-semibold bg-gold text-on-gold px-4 py-2.5 rounded-xl press">
              Mostra {conteggio.mostrate} lead
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function RigaFiltri({ titolo, children }: { titolo: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <h3 className="w-16 shrink-0 pt-2 text-2xs font-semibold text-text-tertiary uppercase tracking-wide">{titolo}</h3>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  )
}

function Sezione({ titolo, children }: { titolo: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="text-2xs font-semibold text-text-tertiary mb-2">{titolo}</h3>
      {children}
    </section>
  )
}

export type { Scelte }
