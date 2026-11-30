'use client'

import { useState } from 'react'
import { assegnaCliente } from '@/app/actions/social-ped'
import { nomeMese, puoConsegnare } from '@/lib/social-ped'
import type { ClienteSocial, DatiSocial } from '@/lib/social-ped-types'
import { Chip, ChipStato, Foglio, Pannello, Titolo, Vuoto, bottone, campo, collegamento, nomeDi, primario, rigaDi, useAzione } from './parti'
import type { Navigazione } from './SocialApp'
import { AccessiSmm } from './AccessiSmm'

type Props = { dati: DatiSocial; nav: Navigazione }
const ultimoBrief = (dati: DatiSocial, brand: string) => dati.brief.filter(b => b.project_id === brand).at(-1) ?? null

function Assegnazioni({ dati, nav }: Props) {
  const [scelte, setScelte] = useState<Record<string, string>>({})
  const [conferma, setConferma] = useState<ClienteSocial | null>(null)
  const { esegui, inCorso } = useAzione()
  const conta = new Map<string, { clienti: number; brand: number }>()
  for (const c of dati.clienti) {
    const k = c.smm ?? ''
    const x = conta.get(k) ?? { clienti: 0, brand: 0 }
    conta.set(k, { clienti: x.clienti + 1, brand: x.brand + c.brand.length })
  }
  const nuovo = conferma ? scelte[conferma.id] ?? '' : ''
  const piani = conferma ? dati.ped.filter(p => p.client_id === conferma.id).length : 0
  return (
    <div className="space-y-4">
      <Titolo occhiello="Admin e manager" titolo="Clienti e assegnazioni" spiega="Assegna il cliente a una persona: brand e piani editoriali la seguono." />
      <div className="flex flex-wrap gap-2">
        {Array.from(conta.entries()).sort((a, b) => b[1].clienti - a[1].clienti).map(([id, n]) => (
          <div key={id || 'nessuno'} className="rounded-2xl border border-border bg-surface px-4 py-3">
            <p className="text-sm font-bold">{nomeDi(dati, id || null)}</p><p className="text-2xs text-text-secondary">{n.clienti} {n.clienti === 1 ? 'cliente' : 'clienti'} · {n.brand} brand</p>
          </div>
        ))}
      </div>
      <Pannello titolo="Il portafoglio del team">
        {!dati.clienti.length && <Vuoto>Nessun cliente ha un progetto social.</Vuoto>}
        <ul className="divide-y divide-border">
          {dati.clienti.map(c => {
            const scelto = scelte[c.id] ?? c.smm ?? ''
            return (
              <li key={c.id} className="flex flex-col gap-2 px-4 py-3 lg:flex-row lg:items-center">
                <div className="min-w-0 lg:w-64">
                  <button type="button" onClick={() => nav.imposta({ vista: 'clienti', scheda: c.id })} className="break-words text-left text-sm font-bold hover:text-gold-text">{c.nome}</button>
                  {c.interno && <p className="text-2xs text-text-tertiary">Spazio interno</p>}
                </div>
                <div className="flex min-w-0 flex-1 flex-wrap gap-1">{c.brand.map(b => <Chip key={b.id}>{b.nome}{b.stato === 'draft' ? ' · bozza' : ''}</Chip>)}{!c.brand.length && <Chip tono="attesa">Nessun progetto social</Chip>}</div>
                <select value={scelto} onChange={e => setScelte(s => ({ ...s, [c.id]: e.target.value }))} aria-label={`Responsabile social di ${c.nome}`}
                  disabled={dati.capacita.sola_lettura} className={`${campo} lg:w-56`}>
                  <option value="">Non assegnato</option>
                  {c.smm && !dati.team.some(p => p.id === c.smm) && <option value={c.smm}>{nomeDi(dati, c.smm)} (non più attivo)</option>}
                  {dati.team.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
                <button type="button" disabled={inCorso || scelto === (c.smm ?? '')} onClick={() => { setScelte(s => ({ ...s, [c.id]: scelto })); setConferma(c) }} className={bottone}>Salva assegnazione</button>
              </li>
            )
          })}
        </ul>
      </Pannello>
      {dati.accessi && <AccessiSmm accessi={dati.accessi} />}
      <Pannello titolo="Cosa cambia quando assegni un cliente">
        <p className="p-4 text-sm text-text-secondary">La nuova persona trova cliente, brief, feedback e PED di tutti i mesi. Chi lo aveva prima non li vede più, subito. Autori e decisioni già registrati restano come sono.</p>
      </Pannello>
      {conferma && (
        <Foglio occhiello="Conferma assegnazione" titolo={conferma.nome} onChiudi={() => setConferma(null)}>
          <div className="space-y-3 text-sm">
            <p>Da <strong>{nomeDi(dati, conferma.smm)}</strong> a <strong>{nomeDi(dati, nuovo || null)}</strong>.</p>
            <p>Brand coinvolti: {conferma.brand.map(b => b.nome).join(' · ') || 'nessuno'}.</p>
            <p><strong>{piani}</strong> piani editoriali seguono l’assegnazione.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={inCorso} className={primario}
                onClick={() => esegui(() => assegnaCliente(conferma.id, nuovo || null, conferma.smm), 'Assegnazione aggiornata', () => { setScelte(({ [conferma.id]: _, ...resto }) => resto); setConferma(null) })}>Conferma assegnazione</button>
              <button type="button" onClick={() => setConferma(null)} className={bottone}>Annulla</button>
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
