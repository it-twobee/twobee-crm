'use client'

import { useState } from 'react'
import { Download, Trash2 } from 'lucide-react'
import { aggiungiPassaggio, salvaIpotesi, salvaOre, togliPassaggio } from '@/app/actions/social-ped'
import { SCENARI_ADS, carico, giornoBreve, nomeMese } from '@/lib/social-ped'
import type { DatiSocial } from '@/lib/social-ped-types'
import { Chip, Pannello, Titolo, Vuoto, bottone, campo, nomeDi, quando, useAzione } from './parti'
import type { Navigazione } from './SocialApp'

type Props = { dati: DatiSocial; nav: Navigazione }
const numero = (v: string) => v.trim() === '' ? null : Number(v.replace(',', '.'))

export function Calendario({ dati, nav }: Props) {
  const passi = dati.passaggi.filter(p => p.period === nav.mese)
  const [v, setV] = useState({ giorno: '', titolo: '', dettaglio: '', chi: '' })
  const { esegui, inCorso } = useAzione()
  const scrive = dati.capacita.gestione && !dati.capacita.sola_lettura
  return (
    <Pannello titolo={`Calendario di regia · ${nomeMese(nav.mese)}`} spiega="I passaggi del ciclo di questo mese, scritti da chi coordina.">
      <ul className="divide-y divide-border">
        {passi.map(p => (
          <li key={p.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
            <span className="w-20 shrink-0 text-sm font-bold tabular">{giornoBreve(p.day)}</span>
            <span className="min-w-40 flex-1"><strong className="block text-sm">{p.title}</strong><span className="block text-2xs text-text-secondary">{p.detail}</span></span>
            {p.owner && <Chip>{p.owner}</Chip>}
            {scrive && <button type="button" disabled={inCorso} onClick={() => esegui(() => togliPassaggio(p.id), 'Passaggio tolto')} aria-label={`Togli ${p.title}`} className="p-2 text-text-tertiary hover:text-error"><Trash2 className="h-4 w-4" /></button>}
          </li>
        ))}
        {!passi.length && <li><Vuoto>Nessun passaggio per questo mese.</Vuoto></li>}
      </ul>
      {scrive && (
        <form onSubmit={e => { e.preventDefault(); esegui(() => aggiungiPassaggio(nav.mese, v), 'Passaggio aggiunto', () => setV({ giorno: '', titolo: '', dettaglio: '', chi: '' })) }}
          className="grid gap-2 border-t border-border p-4 sm:grid-cols-2 lg:grid-cols-5">
          <input type="date" required value={v.giorno} onChange={e => setV({ ...v, giorno: e.target.value })} aria-label="Data" className={campo} />
          <input required maxLength={160} value={v.titolo} onChange={e => setV({ ...v, titolo: e.target.value })} placeholder="Passaggio" aria-label="Passaggio" className={campo} />
          <input maxLength={1000} value={v.dettaglio} onChange={e => setV({ ...v, dettaglio: e.target.value })} placeholder="Dettaglio" aria-label="Dettaglio" className={campo} />
          <input maxLength={120} value={v.chi} onChange={e => setV({ ...v, chi: e.target.value })} placeholder="Chi" aria-label="Responsabile" className={campo} />
          <button type="submit" disabled={inCorso} className={bottone}>Aggiungi</button>
        </form>
      )}
    </Pannello>
  )
}

function Ipotesi({ dati, nav }: Props) {
  const salvate = dati.ipotesi.find(i => i.period === nav.mese)
  const [v, setV] = useState({ ore_organico: salvate?.ore_organico?.toString() ?? '', ore_ads_2: salvate?.ore_ads_2?.toString() ?? '', ore_ads_3: salvate?.ore_ads_3?.toString() ?? '' })
  const { esegui, inCorso } = useAzione()
  return (
    <Pannello titolo="Ipotesi del mese" spiega="Ore stimate per brand. Sono ipotesi di pianificazione, non volumi venduti né ore consuntivate.">
      <form onSubmit={e => { e.preventDefault(); esegui(() => salvaIpotesi(nav.mese, { ore_organico: numero(v.ore_organico), ore_ads_2: numero(v.ore_ads_2), ore_ads_3: numero(v.ore_ads_3) }), 'Ipotesi salvate') }}
        className="grid items-end gap-3 p-4 sm:grid-cols-4">
        {([['ore_organico', 'Organico, per brand'], ['ore_ads_2', 'In più con 2 ads'], ['ore_ads_3', 'In più con 3 ads']] as const).map(([k, t]) => (
          <label key={k} className="block space-y-1 text-sm font-semibold">{t}
            <input inputMode="decimal" value={v[k]} disabled={dati.capacita.sola_lettura} onChange={e => setV({ ...v, [k]: e.target.value })} placeholder="n/d" className={campo} />
          </label>
        ))}
        <button type="submit" disabled={inCorso || dati.capacita.sola_lettura} className={bottone}>Salva ipotesi</button>
      </form>
    </Pannello>
  )
}

function Ore({ dati, nav, persona }: Props & { persona: string }) {
  const salvate = dati.ore.find(o => o.period === nav.mese && o.profile_id === persona)?.hours
  const [v, setV] = useState(salvate?.toString() ?? '')
  const { esegui, inCorso } = useAzione()
  return (
    <form onSubmit={e => { e.preventDefault(); esegui(() => salvaOre(nav.mese, persona, numero(v)), 'Disponibilità salvata') }} className="flex items-center gap-2">
      <input inputMode="decimal" value={v} disabled={dati.capacita.sola_lettura} onChange={e => setV(e.target.value)} placeholder="n/d" aria-label={`Ore disponibili di ${nomeDi(dati, persona)}`} className={`${campo} !w-24`} />
      <button type="submit" disabled={inCorso || v === (salvate?.toString() ?? '') || dati.capacita.sola_lettura} className={bottone}>Salva</button>
    </form>
  )
}

export function Capacita({ dati, nav }: Props) {
  const [scenario, setScenario] = useState<typeof SCENARI_ADS[number]>(0)
  const ipotesi = dati.ipotesi.find(i => i.period === nav.mese) ?? { ore_organico: null, ore_ads_2: null, ore_ads_3: null }
  const persone = Array.from(new Set([...dati.clienti.map(c => c.smm).filter((x): x is string => !!x), ...dati.ore.filter(o => o.period === nav.mese).map(o => o.profile_id)]))
  const senza = dati.clienti.filter(c => !c.smm)
  return (
    <div className="space-y-4">
      <Titolo occhiello="Pianificazione" titolo="Capacità del team" spiega="Disponibilità contro stima di carico. Il budget è l’80% delle ore disponibili."
        azione={<div className="flex flex-wrap items-center gap-2">
          <input type="month" value={nav.mese} aria-label="Mese" onChange={e => { if (e.target.value) nav.imposta({ mese: e.target.value }) }} className={`${campo} !w-auto`} />
          <div role="radiogroup" aria-label="Scenario ads" className="flex gap-1">
            {SCENARI_ADS.map(s => <button key={s} type="button" role="radio" aria-checked={scenario === s} onClick={() => setScenario(s)} className={`${bottone} ${scenario === s ? 'border-gold bg-gold-dim text-gold-text' : ''}`}>{s} ads</button>)}
          </div>
        </div>} />
      <Ipotesi key={`i-${nav.mese}`} dati={dati} nav={nav} />
      <Pannello titolo="Per persona" spiega={`Scenario con ${scenario} contenuti ads aggiuntivi per brand. Stima, non consuntivo.`}>
        <ul className="divide-y divide-border">
          {persone.map(p => {
            const brand = dati.clienti.filter(c => c.smm === p).reduce((n, c) => n + c.brand.length, 0)
            const c = carico(ipotesi, brand, scenario, dati.ore.find(o => o.period === nav.mese && o.profile_id === p)?.hours ?? null)
            return (
              <li key={p} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-40 flex-1"><strong className="block text-sm">{nomeDi(dati, p)}</strong><span className="text-2xs text-text-tertiary">{brand} brand assegnati</span></span>
                <Ore key={`${nav.mese}:${p}`} dati={dati} nav={nav} persona={p} />
                <span className="text-sm text-text-secondary">Stima {c.stima === null ? 'n/d' : `${c.stima} h`} · budget {c.budget === null ? 'n/d' : `${c.budget} h`}</span>
                {c.oltre === null ? <Chip>Dati mancanti</Chip> : c.oltre ? <Chip tono="rosso">Oltre il budget</Chip> : <Chip tono="verde">Nel budget</Chip>}
              </li>
            )
          })}
          {!persone.length && <li><Vuoto>Assegna almeno un cliente per vedere il carico.</Vuoto></li>}
        </ul>
        {senza.length > 0 && <p className="border-t border-border px-4 py-3 text-2xs text-warning">Senza responsabile: {senza.map(c => c.nome).join(', ')}. Il loro carico non è contato.</p>}
      </Pannello>
    </div>
  )
}

export function Metodo({ dati }: { dati: DatiSocial }) {
  const cliente = (id: string) => dati.clienti.find(c => c.id === id)?.nome ?? 'Cliente'
  const pedDi = new Map(dati.ped.map(p => [p.id, p]))
  const brandDi = new Map(dati.clienti.flatMap(c => c.brand.map(b => [b.id, `${c.nome} · ${b.nome}`] as const)))
  const FRASI: Record<string, string> = { bozza: 'bozza salvata', consegna: 'consegnato in verifica', invio: 'inviato in verifica', modifiche: 'modifiche richieste', approvazione: 'approvato da TwoBee', invio_cliente: 'invio al cliente registrato', approvazione_cliente: 'approvazione cliente registrata', scadenza: 'scadenza fissata' }
  const registro = [
    ...dati.ped.flatMap(p => p.eventi.map(e => ({ id: e.id, quando: e.created_at, chi: e.actor_id, testo: `PED ${cliente(p.client_id)} · ${nomeMese(pedDi.get(p.id)!.period)}${e.version ? ` v${e.version}` : ''}: ${FRASI[e.kind] ?? e.kind}` }))),
    ...dati.cambi.map(c => ({ id: c.id, quando: c.changed_at, chi: c.changed_by, testo: `${cliente(c.client_id)}: assegnazione ${nomeDi(dati, c.from_id)} → ${nomeDi(dati, c.to_id)}` })),
    ...dati.brief.filter(b => b.approved_at).map(b => ({ id: `${b.project_id}:${b.version}`, quando: b.approved_at!, chi: b.approved_by, testo: `Brief ${brandDi.get(b.project_id) ?? ''} v${b.version} approvato` })),
  ].sort((a, b) => b.quando.localeCompare(a.quando))
  const blocco = (titolo: string, voci: React.ReactNode[]) => (
    <Pannello titolo={titolo}><ul className="list-disc space-y-1 py-4 pl-8 pr-4 text-sm text-text-secondary">{voci.map((v, i) => <li key={i}>{v}</li>)}</ul></Pannello>
  )
  return (
    <div className="space-y-4">
      <Titolo occhiello="Il metodo condiviso" titolo="La direzione è chiara, la creatività è libera" spiega="Chi decide cosa, i passaggi e che cosa contiene una consegna."
        azione={<a href="/api/social/export" className={bottone}><Download className="h-4 w-4" aria-hidden />Esporta i miei dati</a>} />
      <div className="grid items-start gap-3 lg:grid-cols-3">
        {blocco('Chi decide cosa', ['Direzione (admin): approva brief, obiettivo, pubblico, messaggio e variazioni strategiche.', 'Admin e manager: brief, assegnazioni, revisione dei PED, invio e decisione del cliente, scadenze.', 'SMM assegnata: idee, produzione, consegna del PED e nuove versioni.', 'Cliente: materiali corretti e approvazione finale, registrata da noi con il riferimento.'])}
        {blocco('I passaggi', ['Brief scritto e approvato.', 'PED del mese in PDF o link Canva.', 'Verifica interna sulla versione consegnata.', 'Invio al cliente e approvazione registrata.', 'Il silenzio del cliente non autorizza a pubblicare. Il gestionale non pubblica e non invia email.'])}
        {blocco('Una consegna completa', ['Pubblico, apertura e messaggio.', 'Prova specifica del brand e fonte.', 'Calendario, format, materiali e CTA.', 'Ogni modifica è una nuova versione e riapre le approvazioni.'])}
      </div>
      <Pannello titolo={dati.capacita.gestione ? 'Registro delle decisioni' : 'Le attività dei miei clienti'} spiega="Le ultime cento.">
        <ul className="divide-y divide-border">
          {registro.slice(0, 100).map(r => <li key={r.id} className="px-4 py-2"><p className="break-words text-sm">{r.testo}</p><p className="text-2xs text-text-tertiary">{nomeDi(dati, r.chi)} · {quando(r.quando)}</p></li>)}
          {!registro.length && <li><Vuoto>Ancora nessuna attività.</Vuoto></li>}
        </ul>
      </Pannello>
    </div>
  )
}
