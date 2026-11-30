'use client'

/**
 * §515 — il ciclo del mese: una riga per cliente che dice a che punto è e che
 * cosa è fermo; aprendola, periodo, passaggi e richieste ADV in un posto solo.
 */
import { useState } from 'react'
import { Check, Clapperboard, Clock, Hourglass, Plus } from 'lucide-react'
import { aggiornaAdv, richiediAdv, salvaPasso, salvaPeriodo, type DatiAdv } from '@/app/actions/social-ciclo'
import { ATTESA_FERMA_GIORNI, NOME_ADV, NOME_PASSO, STATI_ADV, dovSiamo, giorniDiAttesa, mancaAdv, meseIntero, nomeStato, passiDelCiclo, periodoValido, statiDi, type Passo } from '@/lib/social-ciclo'
import { giornoBreve, nomeMese, puoConsegnare } from '@/lib/social-ped'
import type { ClienteSocial, DatiSocial, RichiestaAdv } from '@/lib/social-ped-types'
import { Chip, Foglio, Pannello, Titolo, Vuoto, bottone, campo, collegamento, nomeDi, primario, useAzione } from './parti'
import type { Navigazione } from './SocialApp'

const COLORE: Record<Passo['stato'], string> = {
  da_fare: 'border-border bg-surface text-text-tertiary', in_corso: 'border-info bg-info-dim text-info',
  attesa: 'border-warning bg-warning-dim text-warning', confermato: 'border-success bg-success-dim text-success',
}
const ADV_TONO = { richiesta: 'attesa', in_lavorazione: 'blu', consegnata: 'verde', annullata: 'neutro' } as const

function cicloDi(dati: DatiSocial, c: ClienteSocial, mese: string) {
  const periodo = dati.ciclo?.periodi.find(p => p.client_id === c.id && p.period === mese) ?? null
  const ped = dati.ped.find(p => p.client_id === c.id && p.period === mese) ?? null
  const passi = passiDelCiclo(dati.ciclo?.passi.filter(p => p.client_id === c.id && p.period === mese) ?? [], ped)
  const adv = dati.ciclo?.adv.filter(a => a.client_id === c.id && a.period === mese) ?? []
  const adesso = Date.parse(`${dati.oggi}T23:59:00Z`)
  const attese = passi.filter(p => p.stato === 'attesa').map(p => ({ ...p, giorni: giorniDiAttesa(p.attesaDal, adesso) ?? 0 }))
  return { periodo, passi, adv, attese, qui: dovSiamo(passi), advAperte: adv.filter(a => a.status === 'richiesta' || a.status === 'in_lavorazione') }
}
const intervallo = (p: { start_date: string | null; end_date: string | null } | null) =>
  p?.start_date ? `dal ${giornoBreve(p.start_date)} al ${giornoBreve(p.end_date)}` : 'Periodo da indicare'

function EditaPasso({ dati, c, mese, p, scrive, nav }: { dati: DatiSocial; c: ClienteSocial; mese: string; p: Passo; scrive: boolean; nav: Navigazione }) {
  const [data, setData] = useState(p.data ?? '')
  const [nota, setNota] = useState(p.nota)
  const { esegui, inCorso } = useAzione()
  const giorni = giorniDiAttesa(p.attesaDal, Date.parse(`${dati.oggi}T23:59:00Z`))
  const salva = (stato: Passo['stato']) => esegui(() => salvaPasso(c.id, mese, p.passo, { stato, data: data || null, nota }), 'Passaggio aggiornato')
  return (
    <section className="space-y-2 rounded-2xl border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="flex-1 font-heading text-base font-bold">{NOME_PASSO[p.passo]}</h4>
        {p.stato === 'attesa' && giorni !== null && <Chip tono={giorni >= ATTESA_FERMA_GIORNI ? 'rosso' : 'attesa'}>in attesa da {giorni} {giorni === 1 ? 'giorno' : 'giorni'}</Chip>}
        {p.passo === 'ped' && <Chip tono={p.stato === 'confermato' ? 'verde' : p.stato === 'attesa' ? 'attesa' : 'neutro'}>{nomeStato(p.passo, p.stato)}</Chip>}
      </div>
      {p.passo === 'ped' ? (
        <button type="button" onClick={() => nav.apri(c.id, mese)} className={bottone}>Apri il PED</button>
      ) : (
        <>
          <div role="radiogroup" aria-label={`Stato di ${NOME_PASSO[p.passo]}`} className="flex flex-wrap gap-1.5">
            {statiDi(p.passo).map(s => (
              <button key={s} type="button" role="radio" aria-checked={p.stato === s} disabled={!scrive || inCorso} onClick={() => { if (s !== p.stato) salva(s) }}
                className={`min-h-10 rounded-xl border-2 px-3 text-sm font-semibold disabled:opacity-60 ${p.stato === s ? (s === 'da_fare' ? 'border-text-secondary bg-surface-active text-text-primary' : COLORE[s]) : 'border-border text-text-secondary hover:bg-surface-hover'}`}>{nomeStato(p.passo, s)}</button>
            ))}
          </div>
          <form onSubmit={e => { e.preventDefault(); salva(p.stato) }} className="flex flex-wrap gap-2">
            <input type="date" value={data} disabled={!scrive} onChange={e => setData(e.target.value)} aria-label={`Data di ${NOME_PASSO[p.passo]}`} className={`${campo} !w-auto`} />
            <input value={nota} maxLength={1000} disabled={!scrive} onChange={e => setNota(e.target.value)} placeholder="Nota: con chi, cosa manca" aria-label={`Nota di ${NOME_PASSO[p.passo]}`} className={`${campo} !w-auto min-w-40 flex-1`} />
            {scrive && (data !== (p.data ?? '') || nota !== p.nota) && <button type="submit" disabled={inCorso} className={primario}>Salva</button>}
          </form>
        </>
      )}
    </section>
  )
}

const ADV_VUOTA: DatiAdv = { hook: '', promo: '', cta: '', nota: '', entro: null }
function ModuloAdv({ iniziale, onSalva, onChiudi, inCorso }: { iniziale: DatiAdv; onSalva: (v: DatiAdv) => void; onChiudi: () => void; inCorso: boolean }) {
  const [v, setV] = useState(iniziale)
  const area = (k: 'hook' | 'promo' | 'cta' | 'nota', nome: string, esempio: string, righe: number) => (
    <label className="block space-y-1 text-sm font-semibold">{nome}
      <textarea rows={righe} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} placeholder={esempio} required={k !== 'nota'} className={campo} />
    </label>
  )
  return (
    <form onSubmit={e => { e.preventDefault(); onSalva(v) }} className="space-y-2 rounded-2xl border-2 border-gold bg-surface p-3">
      {area('hook', 'Hook', 'La prima frase o immagine che ferma lo scroll', 2)}
      {area('promo', 'Idea promo', 'Che cosa offriamo e come lo raccontiamo', 3)}
      {area('cta', 'CTA', 'Es. «Prenota la consulenza dal link»', 1)}
      {area('nota', 'Note per le riprese', 'Formato, durata, luogo, cosa serve (facoltativo)', 2)}
      <label className="block space-y-1 text-sm font-semibold">Serve entro
        <input type="date" value={v.entro ?? ''} onChange={e => setV({ ...v, entro: e.target.value || null })} className={campo} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={inCorso || mancaAdv(v).length > 0} className={primario}>Salva richiesta</button>
        <button type="button" onClick={onChiudi} className={bottone}>Annulla</button>
      </div>
    </form>
  )
}

function CartaAdv({ dati, a, scrive }: { dati: DatiSocial; a: RichiestaAdv; scrive: boolean }) {
  const [modifica, setModifica] = useState(false)
  const { esegui, inCorso } = useAzione()
  const governa = dati.capacita.gestione && !dati.capacita.sola_lettura
  if (modifica) {
    return <ModuloAdv inCorso={inCorso} iniziale={{ hook: a.hook, promo: a.promo, cta: a.cta, nota: a.note, entro: a.due_date }} onChiudi={() => setModifica(false)}
      onSalva={v => esegui(() => aggiornaAdv(a.id, { dati: v }), 'Richiesta aggiornata', () => setModifica(false))} />
  }
  return (
    <article className={`space-y-2 rounded-2xl border border-border bg-surface p-3 ${a.status === 'annullata' ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Chip tono={ADV_TONO[a.status]}>{NOME_ADV[a.status]}</Chip>
        {a.due_date && <span className={`text-2xs ${a.due_date < dati.oggi && a.status !== 'consegnata' && a.status !== 'annullata' ? 'font-semibold text-error' : 'text-text-secondary'}`}>entro {giornoBreve(a.due_date)}</span>}
        <span className="text-2xs text-text-tertiary">chiesta da {nomeDi(dati, a.requested_by)}</span>
      </div>
      <dl className="space-y-1 text-sm">
        {([['Hook', a.hook], ['Idea promo', a.promo], ['CTA', a.cta], ['Note', a.note]] as const).filter(x => x[1]).map(([n, t]) => (
          <div key={n}><dt className="text-2xs font-bold uppercase tracking-wider text-text-tertiary">{n}</dt><dd className="whitespace-pre-line break-words">{t}</dd></div>
        ))}
      </dl>
      {scrive && (
        <div className="flex flex-wrap items-center gap-2">
          <select value={a.status} disabled={inCorso} aria-label="Stato della richiesta" onChange={e => esegui(() => aggiornaAdv(a.id, { stato: e.target.value }), 'Stato aggiornato')} className={`${campo} !w-auto`}>
            {STATI_ADV.filter(s => governa || s !== 'annullata' || a.status === s).map(s => <option key={s} value={s}>{NOME_ADV[s]}</option>)}
          </select>
          {governa && <button type="button" onClick={() => setModifica(true)} className={collegamento}>Correggi il brief</button>}
        </div>
      )}
    </article>
  )
}

function Scheda({ dati, c, nav }: { dati: DatiSocial; c: ClienteSocial; nav: Navigazione }) {
  const x = cicloDi(dati, c, nav.mese)
  const scrive = puoConsegnare(dati.capacita, dati.io.id, c.smm)
  const [dal, setDal] = useState(x.periodo?.start_date ?? '')
  const [al, setAl] = useState(x.periodo?.end_date ?? '')
  const [nuova, setNuova] = useState(false)
  const { esegui, inCorso } = useAzione()
  const errore = periodoValido(dal || null, al || null)
  const cambiato = dal !== (x.periodo?.start_date ?? '') || al !== (x.periodo?.end_date ?? '')
  return (
    <Foglio occhiello={`Ciclo di ${nomeMese(nav.mese)} · ${nomeDi(dati, c.smm)}`} titolo={c.nome} onChiudi={() => nav.imposta({ scheda: '' })}>
      <div className="space-y-5">
        <form onSubmit={e => { e.preventDefault(); esegui(() => salvaPeriodo(c.id, nav.mese, dal || null, al || null), 'Periodo salvato') }} className="space-y-2">
          <h3 className="font-heading text-base font-bold">Periodo del piano</h3>
          <div className="flex flex-wrap items-end gap-2">
            <label className="space-y-1 text-2xs font-semibold text-text-secondary">Dal<input type="date" value={dal} disabled={!scrive} onChange={e => setDal(e.target.value)} className={campo} /></label>
            <label className="space-y-1 text-2xs font-semibold text-text-secondary">Al<input type="date" value={al} disabled={!scrive} onChange={e => setAl(e.target.value)} className={campo} /></label>
            {scrive && !dal && !al && <button type="button" onClick={() => { const m = meseIntero(nav.mese); setDal(m.dal); setAl(m.al) }} className={bottone}>Mese intero</button>}
            {scrive && cambiato && <button type="submit" disabled={inCorso || !!errore} className={primario}>Salva periodo</button>}
          </div>
          {cambiato && errore && <p className="text-2xs text-warning">{errore}</p>}
        </form>
        <div className="space-y-2">
          <h3 className="font-heading text-base font-bold">Passaggi</h3>
          <p className="text-2xs text-text-tertiary">Le conferme del cliente si registrano qui. Il gestionale non gli scrive.</p>
          {x.passi.map(p => <EditaPasso key={`${p.passo}:${p.data}:${p.nota}`} dati={dati} c={c} mese={nav.mese} p={p} scrive={scrive} nav={nav} />)}
        </div>
        <div className="space-y-2 border-t border-border pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex-1 font-heading text-base font-bold">Video ADV per lo shooting</h3>
            {dati.capacita.gestione && !dati.capacita.sola_lettura && !nuova && <button type="button" onClick={() => setNuova(true)} className={primario}><Plus className="h-4 w-4" aria-hidden />Richiedi video</button>}
          </div>
          {nuova && <ModuloAdv inCorso={inCorso} iniziale={ADV_VUOTA} onChiudi={() => setNuova(false)} onSalva={v => esegui(() => richiediAdv(c.id, nav.mese, v), 'Richiesta inviata', () => setNuova(false))} />}
          {x.adv.map(a => <CartaAdv key={a.id} dati={dati} a={a} scrive={scrive} />)}
          {!x.adv.length && !nuova && <p className="text-sm text-text-tertiary">Nessuna richiesta per questo mese.</p>}
        </div>
      </div>
    </Foglio>
  )
}

export function Ciclo({ dati, nav }: { dati: DatiSocial; nav: Navigazione }) {
  const [filtro, setFiltro] = useState<'tutti' | 'attesa' | 'ferme' | 'adv'>('tutti')
  if (!dati.ciclo) return <Pannello><Vuoto>Il ciclo del mese è da attivare: manca la migration sul database.</Vuoto></Pannello>
  const righe = dati.clienti.map(c => ({ c, ...cicloDi(dati, c, nav.mese) }))
  const ferme = (r: typeof righe[number]) => r.attese.some(a => a.giorni >= ATTESA_FERMA_GIORNI)
  const filtri = {
    tutti: () => true, attesa: (r: typeof righe[number]) => r.attese.length > 0, ferme, adv: (r: typeof righe[number]) => r.advAperte.length > 0,
  }
  // in cima chi è fermo da più tempo
  const viste = righe.filter(filtri[filtro]).sort((a, b) => Math.max(-1, ...b.attese.map(x => x.giorni)) - Math.max(-1, ...a.attese.map(x => x.giorni)) || a.c.nome.localeCompare(b.c.nome, 'it'))
  const aperta = dati.clienti.find(c => c.id === nav.scheda)
  return (
    <div className="space-y-4">
      <Titolo occhiello="A che punto siamo" titolo={`Ciclo di ${nomeMese(nav.mese)}`} spiega="Script, shooting, PED e pubblicazione di ogni cliente, con quello che aspetta il cliente."
        azione={<input type="month" value={nav.mese} aria-label="Mese" onChange={e => { if (e.target.value) nav.imposta({ mese: e.target.value }) }} className={`${campo} !w-auto`} />} />
      <div role="radiogroup" aria-label="Filtro" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {([['tutti', 'Clienti', Check, 'text-text-primary'], ['attesa', 'In attesa del cliente', Hourglass, 'text-warning'], ['ferme', `Fermi da ${ATTESA_FERMA_GIORNI}+ giorni`, Clock, 'text-error'], ['adv', 'Con ADV aperte', Clapperboard, 'text-info']] as const).map(([k, nome, I, tono]) => (
          <button key={k} type="button" role="radio" aria-checked={filtro === k} onClick={() => setFiltro(k)} className={`rounded-2xl border-2 p-3 text-left ${filtro === k ? 'border-gold bg-gold-dim' : 'border-border bg-surface hover:bg-surface-hover'}`}>
            <span className="flex items-center justify-between"><span className={`font-heading text-2xl font-bold tabular ${tono}`}>{righe.filter(filtri[k]).length}</span><I className={`h-4 w-4 ${tono}`} aria-hidden /></span>
            <span className="text-2xs font-semibold text-text-secondary">{nome}</span>
          </button>
        ))}
      </div>
      {!viste.length && <Pannello><Vuoto>{dati.clienti.length ? 'Nessun cliente con questo filtro.' : 'Nessun cliente nel tuo perimetro.'}</Vuoto></Pannello>}
      <ul className="space-y-2">
        {viste.map(r => (
          <li key={r.c.id}>
            <button type="button" onClick={() => nav.imposta({ scheda: r.c.id })} className="block w-full space-y-3 rounded-2xl border border-border bg-surface p-4 text-left hover:border-gold">
              <span className="flex flex-wrap items-center gap-2">
                <span className="min-w-40 flex-1"><span className="block break-words font-heading text-lg font-bold text-text-primary">{r.c.nome}</span>
                  <span className="block text-2xs text-text-tertiary">{intervallo(r.periodo)} · {nomeDi(dati, r.c.smm)}</span></span>
                {r.attese.map(a => <Chip key={a.passo} tono={a.giorni >= ATTESA_FERMA_GIORNI ? 'rosso' : 'attesa'}>{NOME_PASSO[a.passo]}: attesa da {a.giorni} gg</Chip>)}
                {r.advAperte.length > 0 && <Chip tono="blu">{r.advAperte.length} ADV</Chip>}
              </span>
              <span className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {r.passi.map(p => (
                  <span key={p.passo} className={`block rounded-xl border-2 px-3 py-2 ${COLORE[p.stato]} ${r.qui?.passo === p.passo ? 'ring-2 ring-gold' : ''}`}>
                    <span className="block text-sm font-bold">{p.stato === 'confermato' && <Check className="mr-1 inline h-3.5 w-3.5" aria-hidden />}{NOME_PASSO[p.passo]}</span>
                    <span className="block text-2xs">{nomeStato(p.passo, p.stato)}{p.data ? ` · ${giornoBreve(p.data)}` : ''}</span>
                  </span>
                ))}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {aperta && <Scheda key={`${aperta.id}:${nav.mese}`} dati={dati} c={aperta} nav={nav} />}
    </div>
  )
}
