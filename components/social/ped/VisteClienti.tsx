'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { assegnaClienti } from '@/app/actions/social-ped'
import { nomeMese, puoConsegnare } from '@/lib/social-ped'
import type { ClienteSocial, DatiSocial } from '@/lib/social-ped-types'
import { Chip, ChipStato, Foglio, Pannello, Titolo, Vuoto, bottone, campo, collegamento, nomeDi, primario, rigaDi } from './parti'
import type { Navigazione } from './SocialApp'
import { AccessiSmm } from './AccessiSmm'

type Props = { dati: DatiSocial; nav: Navigazione }
const ultimoBrief = (dati: DatiSocial, brand: string) => dati.brief.filter(b => b.project_id === brand).at(-1) ?? null

/* §511 — si cambiano quante righe si vuole, anche tutte insieme dalla
   selezione, e si salva una volta sola con il riepilogo davanti */
function Assegnazioni({ dati, nav }: Props) {
  const [scelte, setScelte] = useState<Record<string, string>>({})
  const [selezione, setSelezione] = useState<string[]>([])
  const [conferma, setConferma] = useState(false)
  const [inCorso, start] = useTransition()
  const router = useRouter()
  const conta = new Map<string, { clienti: number; brand: number }>()
  for (const c of dati.clienti) {
    const k = c.smm ?? ''
    const x = conta.get(k) ?? { clienti: 0, brand: 0 }
    conta.set(k, { clienti: x.clienti + 1, brand: x.brand + c.brand.length })
  }
  const cambi = dati.clienti.filter(c => scelte[c.id] !== undefined && scelte[c.id] !== (c.smm ?? ''))
  const scrive = !dati.capacita.sola_lettura
  const tutti = dati.clienti.length > 0 && selezione.length === dati.clienti.length
  const assegnaSelezionati = (persona: string) => {
    setScelte(s => ({ ...s, ...Object.fromEntries(selezione.map(id => [id, persona])) }))
    setSelezione([])
  }
  const salva = () => start(async () => {
    try {
      const r = await assegnaClienti(cambi.map(c => ({ clientId: c.id, smmId: scelte[c.id] || null, attuale: c.smm })))
      if (r.salvati.length) toast.success(r.salvati.length === 1 ? '1 assegnazione salvata' : `${r.salvati.length} assegnazioni salvate`)
      for (const f of r.falliti) toast.error(`${dati.clienti.find(c => c.id === f.clientId)?.nome ?? 'Cliente'}: ${f.errore}`)
      setScelte(s => Object.fromEntries(Object.entries(s).filter(([id]) => !r.salvati.includes(id))))
      setConferma(false)
    } catch { toast.error('Collegamento non riuscito: controlla le assegnazioni e riprova.') }
    router.refresh()
  })
  return (
    <div className="space-y-4">
      <Titolo occhiello="Admin e manager" titolo="Clienti e assegnazioni" spiega="Cambia i responsabili che vuoi e salvali tutti insieme: brand e piani editoriali li seguono." />
      <div className="flex flex-wrap gap-2">
        {Array.from(conta.entries()).sort((a, b) => b[1].clienti - a[1].clienti).map(([id, n]) => (
          <div key={id || 'nessuno'} className="rounded-2xl border border-border bg-surface px-4 py-3">
            <p className="text-sm font-bold">{nomeDi(dati, id || null)}</p><p className="text-2xs text-text-secondary">{n.clienti} {n.clienti === 1 ? 'cliente' : 'clienti'} · {n.brand} brand</p>
          </div>
        ))}
      </div>
      <Pannello titolo="Il portafoglio del team">
        {!dati.clienti.length && <Vuoto>Nessun cliente ha un progetto social.</Vuoto>}
        {scrive && dati.clienti.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2">
            <label className="flex min-h-10 items-center gap-3 text-sm font-semibold">
              <input type="checkbox" checked={tutti} onChange={() => setSelezione(tutti ? [] : dati.clienti.map(c => c.id))} className="h-4 w-4 accent-gold" />
              {selezione.length ? `${selezione.length} selezionati` : 'Seleziona tutti'}
            </label>
            {selezione.length > 0 && (
              <select value="" onChange={e => { if (e.target.value) assegnaSelezionati(e.target.value === '-' ? '' : e.target.value) }}
                aria-label="Assegna i clienti selezionati a" className={`${campo} !w-auto`}>
                <option value="">Assegna i selezionati a…</option>
                {dati.team.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                <option value="-">Non assegnato</option>
              </select>
            )}
          </div>
        )}
        <ul className="divide-y divide-border">
          {dati.clienti.map(c => {
            const scelto = scelte[c.id] ?? c.smm ?? ''
            const cambiato = scelto !== (c.smm ?? '')
            return (
              <li key={c.id} className={`flex flex-col gap-2 px-4 py-3 lg:flex-row lg:items-center ${cambiato ? 'bg-gold-dim' : ''}`}>
                <div className="flex min-w-0 items-start gap-3 lg:w-72">
                  {scrive && <input type="checkbox" checked={selezione.includes(c.id)} aria-label={`Seleziona ${c.nome}`}
                    onChange={() => setSelezione(s => s.includes(c.id) ? s.filter(x => x !== c.id) : [...s, c.id])} className="mt-1 h-4 w-4 shrink-0 accent-gold" />}
                  <div className="min-w-0">
                    <button type="button" onClick={() => nav.imposta({ vista: 'clienti', scheda: c.id })} className="break-words text-left text-sm font-bold hover:text-gold-text">{c.nome}</button>
                    {c.interno && <p className="text-2xs text-text-tertiary">Spazio interno</p>}
                  </div>
                </div>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">{c.brand.map(b => <Chip key={b.id}>{b.nome}{b.stato === 'draft' ? ' · bozza' : ''}</Chip>)}{!c.brand.length && <Chip tono="attesa">Nessun progetto social</Chip>}
                  {cambiato && <Chip tono="attesa">Da salvare · prima: {nomeDi(dati, c.smm)}</Chip>}</div>
                <select value={scelto} onChange={e => setScelte(s => ({ ...s, [c.id]: e.target.value }))} aria-label={`Responsabile social di ${c.nome}`}
                  disabled={!scrive} className={`${campo} lg:w-64`}>
                  <option value="">Non assegnato</option>
                  {c.smm && !dati.team.some(p => p.id === c.smm) && <option value={c.smm}>{nomeDi(dati, c.smm)} (non più attivo)</option>}
                  {dati.team.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </li>
            )
          })}
        </ul>
      </Pannello>
      {cambi.length > 0 && (
        <div className="sticky bottom-2 z-10 flex flex-wrap items-center gap-2 rounded-2xl border-2 border-gold bg-surface px-4 py-3 shadow-pop">
          <span className="min-w-40 flex-1 text-sm font-semibold">{cambi.length} {cambi.length === 1 ? 'assegnazione' : 'assegnazioni'} da salvare</span>
          <button type="button" disabled={inCorso} onClick={() => setScelte({})} className={bottone}>Annulla modifiche</button>
          <button type="button" disabled={inCorso} onClick={() => setConferma(true)} className={primario}>Salva tutte</button>
        </div>
      )}
      {dati.accessi && <AccessiSmm accessi={dati.accessi} />}
      <Pannello titolo="Cosa cambia quando assegni un cliente">
        <p className="p-4 text-sm text-text-secondary">La nuova persona trova cliente, brief, feedback e PED di tutti i mesi. Chi lo aveva prima non li vede più, subito. Autori e decisioni già registrati restano come sono.</p>
      </Pannello>
      {conferma && cambi.length > 0 && (
        <Foglio occhiello="Conferma assegnazioni" titolo={`${cambi.length} ${cambi.length === 1 ? 'cliente' : 'clienti'}`} onChiudi={() => setConferma(false)}>
          <div className="space-y-3 text-sm">
            <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
              {cambi.map(c => (
                <li key={c.id} className="px-3 py-2">
                  <p className="font-bold">{c.nome}</p>
                  <p className="text-text-secondary">{nomeDi(dati, c.smm)} → <strong className="text-text-primary">{nomeDi(dati, scelte[c.id] || null)}</strong></p>
                  <p className="text-2xs text-text-tertiary">{c.brand.map(b => b.nome).join(' · ') || 'nessun brand'} · {dati.ped.filter(p => p.client_id === c.id).length} piani editoriali</p>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={inCorso} onClick={salva} className={primario}>Conferma e salva</button>
              <button type="button" onClick={() => setConferma(false)} className={bottone}>Torna all’elenco</button>
            </div>
          </div>
        </Foglio>
      )}
    </div>
  )
}

function SchedaCliente({ dati, nav, cliente }: Props & { cliente: ClienteSocial }) {
  const mesi = Array.from(new Set([nav.mese, ...dati.ped.filter(p => p.client_id === cliente.id).map(p => p.period)])).sort().reverse()
  const consegna = puoConsegnare(dati.capacita, dati.io.id, cliente.smm)
  return (
    <div className="space-y-4">
      <button type="button" onClick={() => nav.imposta({ scheda: '' })} className={collegamento}>← {dati.capacita.gestione ? 'Tutti i clienti' : 'I miei clienti'}</button>
      <Titolo occhiello="Scheda cliente" titolo={cliente.nome} spiega={`Responsabile social: ${nomeDi(dati, cliente.smm)}`}
        azione={consegna && <button type="button" onClick={() => nav.apri(cliente.id, nav.mese, true)} className={primario}>Carica PED</button>} />
      <Pannello titolo="Piani editoriali mensili">
        <ul className="divide-y divide-border">
          {mesi.map(m => {
            const r = rigaDi(dati, cliente, m)
            return (
              <li key={m} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-40 flex-1 text-sm font-semibold">{nomeMese(m)}{r.versione ? ` · v${r.versione}` : ''}</span><ChipStato stato={r.stato} />
                <button type="button" onClick={() => nav.apri(cliente.id, m, !r.versione && consegna)} className={bottone}>{r.versione || !consegna ? 'Apri PED' : 'Carica PED'}</button>
              </li>
            )
          })}
        </ul>
      </Pannello>
      <div className="grid gap-3 md:grid-cols-2">
        {cliente.brand.map(b => {
          const brief = ultimoBrief(dati, b.id)
          return (
            <Pannello key={b.id} titolo={b.nome} destra={<Chip tono={brief?.approved_at ? 'verde' : brief ? 'attesa' : 'neutro'}>{brief?.approved_at ? `Brief v${brief.version} approvato` : brief ? `Brief v${brief.version} da approvare` : 'Brief da scrivere'}</Chip>}>
              <div className="space-y-2 p-4">
                <p className="text-sm text-text-secondary">{brief?.fields.obiettivo || 'Nessun obiettivo scritto.'}</p>
                <button type="button" onClick={() => nav.imposta({ vista: 'direzione', brand: b.id })} className={bottone}>Leggi il brief strategico</button>
              </div>
            </Pannello>
          )
        })}
      </div>
    </div>
  )
}

export function Clienti({ dati, nav }: Props) {
  const scelto = dati.clienti.find(c => c.id === nav.scheda)
  if (scelto) return <SchedaCliente dati={dati} nav={nav} cliente={scelto} />
  if (dati.capacita.gestione) return <Assegnazioni dati={dati} nav={nav} />
  return (
    <div className="space-y-4">
      <Titolo occhiello="Portafoglio assegnato" titolo="I miei clienti" spiega="Ogni scheda raccoglie brand, brief e PED del cliente." />
      {!dati.clienti.length && <Pannello><Vuoto>Non hai ancora clienti assegnati. Un admin o un manager può assegnartene uno.</Vuoto></Pannello>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {dati.clienti.map(c => (
          <article key={c.id} className="space-y-3 rounded-2xl border border-border bg-surface p-4">
            <Chip tono={c.interno ? 'neutro' : 'verde'}>{c.interno ? 'Spazio interno' : 'Cliente assegnato'}</Chip>
            <h3 className="font-heading text-lg font-bold">{c.nome}</h3>
            <p className="text-sm text-text-secondary">{c.brand.map(b => b.nome).join(' · ')}</p>
            <p className="text-2xs text-text-tertiary">{c.brand.length} brand · {dati.ped.filter(p => p.client_id === c.id && !['approvato', 'approvato_cliente'].includes(p.status)).length} PED da completare</p>
            <button type="button" onClick={() => nav.imposta({ scheda: c.id })} className={primario}>Apri il cliente</button>
          </article>
        ))}
      </div>
    </div>
  )
}
