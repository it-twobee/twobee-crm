'use client'

import { useEffect, useState } from 'react'
import { LayoutList, Plus, SquareKanban } from 'lucide-react'
import { PED_DA_FARE, PED_GRUPPI, nomeMese, puoConsegnare, type PedStato } from '@/lib/social-ped'
import type { DatiSocial } from '@/lib/social-ped-types'
import { Chip, ChipStato, IconaDoc, Pannello, Scadenza, Titolo, Vuoto, bottone, campo, collegamento, nomeDi, primario, quando, rigaDi, type RigaPed } from './parti'
import type { Navigazione } from './SocialApp'

type Props = { dati: DatiSocial; nav: Navigazione }
const righeDelMese = (dati: DatiSocial, mese: string) => dati.clienti.map(c => rigaDi(dati, c, mese))
const senzaClienti = (dati: DatiSocial) => dati.capacita.gestione
  ? 'Nessun cliente ha un progetto social.' : 'Non hai ancora clienti assegnati. Un admin o un manager può assegnartene uno.'

/** l'azione della riga: apre il PED, o il caricamento se non c'è ancora niente */
function Azione({ dati, nav, r }: Props & { r: RigaPed }) {
  const carica = !r.versione && puoConsegnare(dati.capacita, dati.io.id, r.cliente.smm)
  return (
    <button type="button" onClick={() => nav.apri(r.cliente.id, r.periodo, carica)} className={carica ? primario : bottone}
      aria-label={`${carica ? 'Carica' : 'Apri'} il PED di ${r.cliente.nome}, ${nomeMese(r.periodo)}`}>
      {carica ? <><Plus className="h-4 w-4" aria-hidden />Carica PED</> : 'Apri PED'}
    </button>
  )
}

/** una tabella sul desktop, schede sotto i 900px: le etichette restano */
function Elenco({ dati, nav, righe }: Props & { righe: RigaPed[] }) {
  const cella = 'flex items-center justify-between gap-3 px-4 py-1 min-[900px]:table-cell min-[900px]:py-3'
  const etichetta = 'text-2xs font-semibold text-text-tertiary min-[900px]:hidden'
  return (
    <table className="block w-full text-left text-sm min-[900px]:table">
      <thead className="sr-only min-[900px]:not-sr-only">
        <tr className="border-b border-border text-2xs uppercase tracking-wider text-text-tertiary">
          {['Cliente e periodo', 'Documento', 'Responsabile', 'Stato', 'Consegna', 'Azione'].map(h => <th key={h} scope="col" className="px-4 py-2 font-semibold">{h}</th>)}
        </tr>
      </thead>
      <tbody className="block min-[900px]:table-row-group">
        {righe.map(r => {
          const v = r.ped?.versioni.at(-1)
          return (
            <tr key={r.chiave} className="block border-b border-border py-2 last:border-0 min-[900px]:table-row min-[900px]:py-0">
              <td className={cella}>
                <span className="flex min-w-0 items-center gap-3"><IconaDoc />
                  <span className="min-w-0"><strong className="block break-words">{r.cliente.nome}</strong>
                    <span className="block text-2xs text-text-tertiary">{nomeMese(r.periodo)} · {r.cliente.brand.length} brand</span></span></span>
              </td>
              <td className={cella}><span className={etichetta}>Documento</span><span className="text-2xs text-text-secondary">{v ? `${v.kind === 'pdf' ? 'PDF' : 'Canva'} · versione ${v.number}` : 'Nessun documento'}</span></td>
              <td className={cella}><span className={etichetta}>Responsabile</span><span>{nomeDi(dati, r.cliente.smm)}</span></td>
              <td className={cella}><span className={etichetta}>Stato</span><ChipStato stato={r.stato} /></td>
              <td className={cella}><span className={etichetta}>Consegna</span><span className="text-sm"><Scadenza r={r} oggi={dati.oggi} /></span></td>
              <td className={`${cella} min-[900px]:text-right`}><span className="w-full min-[900px]:w-auto [&>button]:w-full min-[900px]:[&>button]:w-auto"><Azione dati={dati} nav={nav} r={r} /></span></td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Feedback({ dati, nav, quanti }: Props & { quanti?: number }) {
  const righe = dati.ped.flatMap(p => p.eventi.filter(e => e.kind === 'modifiche').map(e => ({ e, p })))
    .sort((a, b) => b.e.created_at.localeCompare(a.e.created_at)).slice(0, quanti)
  if (!righe.length) return <Vuoto>Le richieste di modifica compaiono qui, legate al piano e alla sua versione.</Vuoto>
  return (
    <ul className="divide-y divide-border">
      {righe.map(({ e, p }) => (
        <li key={e.id} className="space-y-1 px-4 py-3">
          <p className="text-2xs font-semibold text-text-secondary">{dati.clienti.find(c => c.id === p.client_id)?.nome} · {nomeMese(p.period)} · v{e.version}</p>
          <p className="whitespace-pre-line break-words text-sm">{e.note}</p>
          <p className="text-2xs text-text-tertiary">{nomeDi(dati, e.actor_id)} · {quando(e.created_at)}</p>
          <button type="button" onClick={() => nav.apri(p.client_id, p.period)} className={collegamento}>Apri il PED</button>
        </li>
      ))}
    </ul>
  )
}

function SceltaMese({ nav }: { nav: Navigazione }) {
  return (
    <label className="flex items-center gap-2 text-sm font-semibold">Mese
      <input type="month" value={nav.mese} onChange={e => { if (e.target.value) nav.imposta({ mese: e.target.value }) }} className={`${campo} !w-auto`} />
    </label>
  )
}

export function Panoramica({ dati, nav }: Props) {
  const righe = righeDelMese(dati, nav.mese)
  const gestione = dati.capacita.gestione
  const conta = (s: PedStato[]) => righe.filter(r => s.includes(r.stato)).length
  const ordinate = [...righe].sort((a, b) => Number(!PED_DA_FARE.includes(a.stato)) - Number(!PED_DA_FARE.includes(b.stato)) || (a.scadenza ?? '9').localeCompare(b.scadenza ?? '9'))
  return (
    <div className="space-y-4">
      <Titolo occhiello={gestione ? 'La regia dei piani editoriali' : 'Il tuo spazio operativo'}
        titolo={gestione ? 'I PED del team' : `Ciao ${dati.io.nome.split(' ')[0]}, ecco i tuoi PED`}
        spiega={gestione ? 'Assegna i clienti, verifica i piani consegnati e restituisci feedback.' : 'Prepara il piano del mese, carica il PDF o collega Canva e mandalo in verifica.'}
        azione={<div className="flex flex-wrap items-center gap-2"><SceltaMese nav={nav} />
          <button type="button" onClick={() => nav.imposta({ vista: gestione ? 'clienti' : 'ped' })} className={primario}>{gestione ? 'Gestisci assegnazioni' : 'Apri i miei PED'}</button></div>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[[gestione ? 'Clienti nel team' : 'I miei clienti', righe.length, nomeMese(nav.mese)],
          ['Da consegnare', conta(['da_caricare', 'bozza', 'modifiche']), 'da caricare o aggiornare'],
          ['In verifica', conta(['in_revisione']), 'piani consegnati'],
          ['Approvati', conta(['approvato', 'approvato_cliente']), 'sulla versione corrente']].map(([t, n, s]) => (
          <div key={t} className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-2xs font-semibold text-text-secondary">{t}</p><p className="font-heading text-3xl font-bold tabular">{n}</p><p className="text-2xs text-text-tertiary">{s}</p>
          </div>
        ))}
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Pannello titolo={gestione ? 'Le consegne del team' : 'Le prossime consegne'} spiega="Una scheda per cliente e mese; il documento comprende tutti i suoi brand.">
            {righe.length ? <Elenco dati={dati} nav={nav} righe={ordinate} /> : <Vuoto>{senzaClienti(dati)}</Vuoto>}
          </Pannello>
          <Pannello titolo={gestione ? 'Dal brief al piano' : 'Come consegnare il PED'}>
            <ol className="grid gap-3 p-4 sm:grid-cols-3">
              {[['Leggi il brief', 'Segui obiettivi e direzione.'], ['Carica il PED', 'PDF completo o link al progetto Canva.'], ['Invia in verifica', 'Il feedback resta sulla versione consegnata.']].map(([t, s], i) => (
                <li key={t} className="space-y-1"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-gold text-sm font-bold text-on-gold">{i + 1}</span><p className="text-sm font-semibold">{t}</p><p className="text-2xs text-text-secondary">{s}</p></li>
              ))}
            </ol>
          </Pannello>
        </div>
        <Pannello titolo="Ultimi feedback"><Feedback dati={dati} nav={nav} quanti={3} /></Pannello>
      </div>
    </div>
  )
}

const COLONNE: [string, PedStato[]][] = [['Da consegnare', ['da_caricare', 'bozza']], ['In verifica', ['in_revisione']], ['Da aggiornare', ['modifiche']], ['Attesa cliente', ['cliente']], ['Approvati', ['approvato', 'approvato_cliente']]]

export function ListaPed({ dati, nav }: Props) {
  const [vista, setVista] = useState<'elenco' | 'bacheca'>('elenco')
  const [largo, setLargo] = useState(false)
  useEffect(() => {
    try { if (localStorage.getItem('twobee-ped-vista') === 'bacheca') setVista('bacheca') } catch {}
    const m = window.matchMedia('(min-width: 900px)')
    const aggiorna = () => setLargo(m.matches)
    aggiorna(); m.addEventListener('change', aggiorna)
    return () => m.removeEventListener('change', aggiorna)
  }, [])
  const cambia = (v: 'elenco' | 'bacheca') => { setVista(v); try { localStorage.setItem('twobee-ped-vista', v) } catch {} }
  const q = nav.q.trim().toLowerCase()
  const nelPerimetro = righeDelMese(dati, nav.mese).filter(r => (!nav.cliente || r.cliente.id === nav.cliente)
    && (!q || `${r.cliente.nome} ${r.cliente.brand.map(b => b.nome).join(' ')}`.toLowerCase().includes(q)))
  const gruppo = PED_GRUPPI.find(g => g.chiave === nav.stato) ?? PED_GRUPPI[0]
  const righe = nelPerimetro.filter(r => !gruppo.stati || gruppo.stati.includes(r.stato))
  const quanti = (stati: readonly PedStato[] | null) => nelPerimetro.filter(r => !stati || stati.includes(r.stato)).length
  const bacheca = vista === 'bacheca' && largo
  const primoCliente = dati.clienti.find(c => (!nav.cliente || c.id === nav.cliente) && puoConsegnare(dati.capacita, dati.io.id, c.smm))
  return (
    <div className="space-y-4">
      <Titolo occhiello="Piani editoriali mensili" titolo={dati.capacita.gestione ? 'I PED del team' : 'I miei PED'}
        spiega="Un piano per cliente, una versione chiara. Carica il PDF o collega Canva."
        azione={primoCliente && <button type="button" onClick={() => nav.apri(primoCliente.id, nav.mese, true)} className={primario}><Plus className="h-4 w-4" aria-hidden />Carica PED</button>} />
      <div className="flex flex-wrap items-center gap-2">
        <select value={nav.cliente} onChange={e => nav.imposta({ cliente: e.target.value })} aria-label="Filtra per cliente" className={`${campo} sm:w-auto`}>
          <option value="">Tutti i clienti</option>{dati.clienti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <SceltaMese nav={nav} />
        <input value={nav.q} onChange={e => nav.imposta({ q: e.target.value })} placeholder="Cerca cliente o brand" aria-label="Cerca fra i PED" className={`${campo} sm:ml-auto sm:w-64`} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select value={gruppo.chiave} onChange={e => nav.imposta({ stato: e.target.value })} aria-label="Stato del PED" className={`${campo} min-[900px]:hidden`}>
          {PED_GRUPPI.map(g => <option key={g.chiave} value={g.chiave}>{g.etichetta} ({quanti(g.stati)})</option>)}
        </select>
        <div role="group" aria-label="Filtra per stato" className="hidden flex-wrap gap-1.5 min-[900px]:flex">
          {PED_GRUPPI.map(g => (
            <button key={g.chiave} type="button" aria-pressed={g.chiave === gruppo.chiave} onClick={() => nav.imposta({ stato: g.chiave })}
              className={`rounded-xl border px-3 py-1.5 text-sm font-semibold ${g.chiave === gruppo.chiave ? 'border-gold bg-gold-dim text-gold-text' : 'border-border text-text-secondary hover:bg-surface-hover'}`}>
              {g.etichetta} <span className="tabular text-text-tertiary">{quanti(g.stati)}</span>
            </button>
          ))}
        </div>
        <div role="group" aria-label="Visualizzazione" className="ml-auto hidden gap-1 min-[900px]:flex">
          {([['elenco', 'Elenco', LayoutList], ['bacheca', 'Bacheca', SquareKanban]] as const).map(([k, t, I]) => (
            <button key={k} type="button" aria-pressed={vista === k} onClick={() => cambia(k)} className={`${bottone} ${vista === k ? 'border-gold bg-gold-dim text-gold-text' : ''}`}><I className="h-4 w-4" aria-hidden />{t}</button>
          ))}
        </div>
      </div>
      {!righe.length ? (
        <Pannello><Vuoto>{!dati.clienti.length ? senzaClienti(dati) : <>Nessun piano con questi filtri. <button type="button" onClick={() => nav.imposta({ cliente: '', q: '', stato: 'tutti' })} className={collegamento}>Reimposta i filtri</button></>}</Vuoto></Pannello>
      ) : bacheca ? (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {COLONNE.map(([nome, stati]) => {
            const mie = righe.filter(r => stati.includes(r.stato))
            return (
              <section key={nome} aria-label={nome} className="w-60 shrink-0 space-y-2">
                <h3 className="flex justify-between text-sm font-bold">{nome}<span className="tabular text-text-tertiary">{mie.length}</span></h3>
                {mie.map(r => (
                  <article key={r.chiave} className="space-y-2 rounded-2xl border border-border bg-surface p-3">
                    <p className="break-words text-sm font-bold">{r.cliente.nome}</p>
                    <p className="text-2xs text-text-tertiary">{r.cliente.brand.map(b => b.nome).join(' · ')}</p>
                    <div className="flex flex-wrap items-center gap-2 text-2xs"><Chip>{r.versione ? `v${r.versione}` : 'Da caricare'}</Chip><Scadenza r={r} oggi={dati.oggi} /></div>
                    <p className="text-2xs text-text-secondary">{nomeDi(dati, r.cliente.smm)}</p>
                    <Azione dati={dati} nav={nav} r={r} />
                  </article>
                ))}
                {!mie.length && <p className="rounded-2xl border border-dashed border-border px-3 py-4 text-2xs text-text-tertiary">Nessun PED in questo passaggio.</p>}
              </section>
            )
          })}
        </div>
      ) : <Pannello><Elenco dati={dati} nav={nav} righe={righe} /></Pannello>}
    </div>
  )
}

export function Scadenze({ dati, nav }: Props) {
  const righe = righeDelMese(dati, nav.mese).sort((a, b) => (a.scadenza ?? '9').localeCompare(b.scadenza ?? '9'))
  return (
    <div className="space-y-4">
      <Titolo occhiello="Consegne mensili" titolo={dati.capacita.gestione ? 'Le scadenze dei PED' : 'Le mie scadenze PED'}
        spiega="La scadenza di ogni piano la indica chi lo consegna o chi coordina. Dove non c’è, è da indicare." azione={<SceltaMese nav={nav} />} />
      <Pannello titolo={`Consegne di ${nomeMese(nav.mese)}`}>{righe.length ? <Elenco dati={dati} nav={nav} righe={righe} /> : <Vuoto>{senzaClienti(dati)}</Vuoto>}</Pannello>
    </div>
  )
}

export function VistaFeedback({ dati, nav }: Props) {
  return (
    <div className="space-y-4">
      <Titolo occhiello="Feedback sui piani editoriali" titolo="Le indicazioni sui PED" spiega="Ogni richiesta riguarda un piano e la versione esaminata." />
      <Pannello><Feedback dati={dati} nav={nav} /></Pannello>
    </div>
  )
}
