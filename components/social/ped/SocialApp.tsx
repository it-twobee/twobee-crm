'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Archive, BookOpen, Briefcase, ListTodo, CalendarClock, Compass, Gauge, LayoutDashboard, MessageSquare, Users, FileText } from 'lucide-react'
import { meseValido } from '@/lib/social-ped'
import type { DatiSocial } from '@/lib/social-ped-types'
import { ListaPed, Panoramica, Scadenze, VistaFeedback } from './VistePed'
import { Clienti } from './VisteClienti'
import { Direzione } from './Direzione'
import { Calendario, Capacita, Metodo } from './VisteGestione'
import { Lavori } from './Lavori'
import { PedScheda } from './PedScheda'

const VISTE = [
  ['panoramica', 'Panoramica', LayoutDashboard], ['lavori', 'Lavori', ListTodo], ['ped', 'PED', FileText], ['clienti', 'Clienti', Users], ['scadenze', 'Scadenze', CalendarClock],
  ['feedback', 'Feedback', MessageSquare], ['direzione', 'Direzione', Compass], ['capacita', 'Capacità', Gauge], ['metodo', 'Metodo', BookOpen],
] as const
type Vista = typeof VISTE[number][0]
const CHIAVI = ['vista', 'mese', 'cliente', 'q', 'stato', 'scheda', 'brand', 'ped', 'carica'] as const
/** da quale portale si guarda: admin, workspace, o l'accesso «solo Social» */
export type BaseSocial = '' | '/workspace' | '/smm'
export type Stato = Record<typeof CHIAVI[number], string>
export type Navigazione = Stato & { imposta: (s: Partial<Stato>) => void; apri: (cliente: string, periodo: string, carica?: boolean) => void }

/* §508 — la sezione Social: una barra di viste dentro la pagina di TwoBee OS
   (menu, tema e sessione restano quelli). Quello che si guarda sta
   nell'indirizzo: «indietro» e un ricarico tornano allo stesso punto. */
export function SocialApp({ dati, base, iniziale }: { dati: DatiSocial; base: BaseSocial; iniziale: Partial<Stato> }) {
  const [stato, setStato] = useState<Stato>(() => ({
    ...(Object.fromEntries(CHIAVI.map(k => [k, iniziale[k] ?? ''])) as Stato),
    mese: meseValido(iniziale.mese) ? iniziale.mese : dati.oggi.slice(0, 7),
  }))
  useEffect(() => {
    const q = new URLSearchParams()
    for (const k of CHIAVI) if (stato[k]) q.set(k, stato[k])
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?${q}`)
  }, [stato])
  const viste = VISTE.filter(([k]) => (k !== 'capacita' || dati.capacita.gestione) && (k !== 'lavori' || !!dati.lavori))
  const vista = (viste.find(v => v[0] === stato.vista)?.[0] ?? 'panoramica') as Vista
  const nav: Navigazione = {
    ...stato,
    imposta: s => {
      setStato(p => ({ ...p, ...s }))
      // cambiando vista si riparte dall'alto: scorre `main`, non la finestra
      if (s.vista) document.querySelector('main')?.scrollTo({ top: 0 })
    },
    apri: (cliente, periodo, carica) => setStato(p => ({ ...p, ped: `${cliente}:${periodo}`, carica: carica ? '1' : '' })),
  }
  const [clienteAperto, periodoAperto] = stato.ped.split(':')
  const aperto = dati.clienti.some(c => c.id === clienteAperto) && meseValido(periodoAperto)
  return (
    <div className="min-h-full">
      <nav aria-label="Sezioni di Social" className="sticky top-0 z-20 flex gap-1 overflow-x-auto border-b border-border bg-background px-3 py-2 sm:px-6">
        {viste.map(([k, nome, I]) => (
          <button key={k} type="button" aria-current={vista === k ? 'page' : undefined} onClick={() => nav.imposta({ vista: k, scheda: '' })}
            className={`flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-semibold ${vista === k ? 'bg-gold text-on-gold' : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'}`}>
            <I className="h-4 w-4" aria-hidden />{nome}
          </button>
        ))}
        {/* §512 — il lavoro social con le stesse pagine di Progetti e Task. Gli
            account «solo Social» hanno la vista «Lavori» (§513): quelle pagine
            leggono dal database, che per loro resta chiuso */}
        {base !== '/smm' && ([['progetti', 'Progetti', Briefcase], ['task', 'Task', ListTodo]] as const).map(([k, nome, I]) => (
          <Link key={k} href={`${base}/social/${k}`} className="flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-text-secondary hover:bg-surface-hover hover:text-text-primary"><I className="h-4 w-4" aria-hidden />{nome}</Link>
        ))}
        {dati.archivio > 0 && <Link href={`${base}/social/archivio`} className="ml-auto flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-text-secondary hover:bg-surface-hover"><Archive className="h-4 w-4" aria-hidden />Archivio</Link>}
      </nav>
      <div className="space-y-4 p-3 sm:p-6">
        <h1 className="sr-only">Social</h1>
        {vista === 'panoramica' && <Panoramica dati={dati} nav={nav} />}
        {vista === 'lavori' && <Lavori dati={dati} />}
        {vista === 'ped' && <ListaPed dati={dati} nav={nav} />}
        {vista === 'clienti' && <Clienti dati={dati} nav={nav} />}
        {vista === 'scadenze' && <><Scadenze dati={dati} nav={nav} />{dati.capacita.gestione && <Calendario dati={dati} nav={nav} />}</>}
        {vista === 'feedback' && <VistaFeedback dati={dati} nav={nav} />}
        {vista === 'direzione' && <Direzione dati={dati} nav={nav} />}
        {vista === 'capacita' && <Capacita dati={dati} nav={nav} />}
        {vista === 'metodo' && <Metodo dati={dati} />}
      </div>
      {aperto && <PedScheda key={`${stato.ped}:${stato.carica}`} dati={dati} clienteId={clienteAperto} periodo={periodoAperto} carica={stato.carica === '1'}
        onChiudi={() => nav.imposta({ ped: '', carica: '' })} onApri={nav.apri} />}
    </div>
  )
}
