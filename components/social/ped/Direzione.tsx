'use client'

/**
 * §510 — Brief e contributi. Il brief è una **tela a sette schede**: ognuna fa
 * una domanda, si compila toccandola, e «Salva e avanti» porta alla prossima
 * vuota. Accanto, i contributi: si scrivono in un gesto, e chi governa può
 * portarli dentro una scheda — resta una bozza finché non la salva.
 *
 * Quello che si sta scrivendo resta in questo browser finché non si salva una
 * versione: cambiare brand o vista non lo perde.
 */
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, BadgeCheck, BookOpenText, Check, ClipboardCopy, Heart, History, Lightbulb, MessageCircle, Mic, MousePointerClick, Palette, Pencil, Search, ShieldCheck, Target, Users } from 'lucide-react'
import { toast } from 'sonner'
import { aggiungiSegnale, approvaBrief, salvaBrief, verificaSegnale } from '@/app/actions/social-ped'
import { CAMPI_BRIEF, briefMancante, type Brief } from '@/lib/social-ped'
import type { DatiSocial } from '@/lib/social-ped-types'
import { Chip, Pannello, Titolo, Vuoto, bottone, campo, collegamento, nomeDi, primario, quando, useAzione } from './parti'
import type { Navigazione } from './SocialApp'
import { Reference } from './Reference'
import { PerAI } from './PerAI'

type Chiave = typeof CAMPI_BRIEF[number][0]
const GUIDA: Record<Chiave, { icona: typeof Target; domanda: string; esempio: string }> = {
  contesto: { icona: BookOpenText, domanda: 'Chi è il cliente e che cosa dobbiamo sapere?', esempio: 'Es. storia, offerta, stagionalità, cose da evitare, competitor' },
  obiettivo: { icona: Target, domanda: 'Che cosa deve succedere grazie ai contenuti?', esempio: 'Es. più richieste di preventivo dalle aziende della zona' },
  pubblico: { icona: Users, domanda: 'A chi stiamo parlando?', esempio: 'Es. titolari di piccole imprese, 35–55 anni, che decidono da soli' },
  messaggio: { icona: MessageCircle, domanda: 'La cosa che devono ricordare', esempio: 'Es. consegniamo nei tempi detti, e lo dimostriamo' },
  prove: { icona: ShieldCheck, domanda: 'Perché dovrebbero crederci?', esempio: 'Es. numeri verificabili, casi, recensioni, certificazioni (con la fonte)' },
  cta: { icona: MousePointerClick, domanda: 'Che cosa devono fare dopo?', esempio: 'Es. prenota una chiamata dal link in bio' },
  tono: { icona: Mic, domanda: 'Come parliamo?', esempio: 'Es. diretto, concreto, senza tecnicismi' },
  format: { icona: Palette, domanda: 'In quale forma?', esempio: 'Es. 2 reel a settimana, 1 carosello, storie dal cantiere' },
}
const FONTI = ['Cliente', 'Riunione', 'Dato o insight', 'Competitor', 'Commenti del pubblico'] as const

const ultimoBrief = (dati: DatiSocial, brand: string) => dati.brief.filter(b => b.project_id === brand).at(-1) ?? null
const pieni = (b: Brief | undefined) => CAMPI_BRIEF.filter(([k]) => (b?.[k] ?? '').trim()).length

type Voce = { id: string; nome: string; cliente: string }
type Bozza = { base: number; campi: Brief }
const chiaveBozza = (brand: string) => `twobee-brief-bozza:${brand}`
function leggiBozza(brand: string): Bozza | null {
  try { return JSON.parse(sessionStorage.getItem(chiaveBozza(brand)) ?? 'null') as Bozza | null } catch { return null }
}

/** l'anello di completamento: il numero è scritto, non si legge solo dall'arco */
function Anello({ n, approvato }: { n: number; approvato: boolean }) {
  const giro = 2 * Math.PI * 15
  return (
    <span className="relative flex h-11 w-11 shrink-0 items-center justify-center" aria-hidden>
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
        <circle cx="18" cy="18" r="15" fill="none" strokeWidth="3" stroke="var(--color-border-strong)" />
        {n > 0 && <circle cx="18" cy="18" r="15" fill="none" strokeWidth="3" strokeLinecap="round" stroke={approvato ? 'var(--color-success)' : 'var(--color-gold)'}
          strokeDasharray={`${(n / CAMPI_BRIEF.length) * giro} ${giro}`} />}
      </svg>
      {approvato ? <Check className="h-4 w-4 text-success" /> : <span className="text-2xs font-bold tabular text-text-primary">{n}/{CAMPI_BRIEF.length}</span>}
    </span>
  )
}

function SceltaBrand({ dati, voci, scelto, onScegli }: { dati: DatiSocial; voci: Voce[]; scelto: string; onScegli: (id: string) => void }) {
  const [q, setQ] = useState('')
  const filtrate = voci.filter(v => `${v.cliente} ${v.nome}`.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div className="space-y-2">
      {voci.length > 6 && (
        <label className="relative block sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" aria-hidden />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca un brand" aria-label="Cerca un brand" className={`${campo} pl-9`} />
        </label>
      )}
      <div role="radiogroup" aria-label="Brand" className="flex gap-2 overflow-x-auto pb-1">
        {filtrate.map(v => {
          const b = ultimoBrief(dati, v.id)
          const on = v.id === scelto
          const nuovi = dati.segnali.filter(s => s.project_id === v.id && !s.verified_at).length
          const stato = b?.approved_at ? 'Approvato' : b ? 'Da approvare' : 'Da scrivere'
          return (
            <button key={v.id} type="button" role="radio" aria-checked={on} onClick={() => onScegli(v.id)}
              aria-label={`${v.nome}, ${v.cliente}: ${stato}, ${pieni(b?.fields)} schede su ${CAMPI_BRIEF.length}${nuovi ? `, ${nuovi} contributi da verificare` : ''}`}
              className={`flex w-64 shrink-0 items-center gap-3 rounded-2xl border-2 p-3 text-left transition-colors ${on ? 'border-gold bg-gold-dim' : 'border-border bg-surface hover:bg-surface-hover'}`}>
              <Anello n={pieni(b?.fields)} approvato={!!b?.approved_at} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-text-primary">{v.nome}</span>
                <span className="block truncate text-2xs text-text-tertiary">{v.cliente === v.nome ? stato : `${v.cliente} · ${stato}`}</span>
              </span>
              {nuovi > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-gold px-1 text-2xs font-bold text-on-gold">{nuovi}</span>}
            </button>
          )
        })}
        {!filtrate.length && <p className="py-3 text-sm text-text-tertiary">Nessun brand con questo nome.</p>}
      </div>
    </div>
  )
}

function Scheda({ chiave, nome, valore, cambiata, aperta, scrive, obbligatoria, onApri, onCambia, onAvanti, onChiudi, ultima }: {
  chiave: Chiave; nome: string; valore: string; cambiata: boolean; aperta: boolean; scrive: boolean; obbligatoria: boolean; ultima: boolean
  onApri: () => void; onCambia: (v: string) => void; onAvanti: () => void; onChiudi: () => void
}) {
  const g = GUIDA[chiave]
  const Icona = g.icona
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (!aperta) return
    const t = area.current
    if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); t.scrollIntoView({ block: 'nearest' }) }
  }, [aperta])
  const testa = (
    <span className="flex items-start gap-3">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${valore.trim() ? 'bg-gold text-on-gold' : 'bg-surface-active text-text-tertiary'}`}><Icona className="h-4 w-4" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2"><span className="font-heading text-base font-bold text-text-primary">{nome}</span>{cambiata && <Chip tono="attesa">Da salvare</Chip>}</span>
        <span className="block text-2xs text-text-tertiary">{g.domanda}{!obbligatoria && ' · facoltativo'}</span>
      </span>
    </span>
  )
  if (aperta && scrive) {
    return (
      <div className="space-y-2 rounded-2xl border-2 border-gold bg-surface p-4 sm:col-span-2">
        {testa}
        <textarea ref={area} rows={4} maxLength={4000} value={valore} onChange={e => onCambia(e.target.value)} aria-label={nome} placeholder={g.esempio}
          onKeyDown={e => {
            if (e.key === 'Escape') { e.preventDefault(); onChiudi() }
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); onAvanti() }
          }} className={campo} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onAvanti} className={primario}>{ultima ? 'Fatto' : <>Avanti<ArrowRight className="h-4 w-4" aria-hidden /></>}</button>
          <button type="button" onClick={onChiudi} className={bottone}>Chiudi</button>
          <span className="text-2xs text-text-tertiary">⌘/Ctrl + Invio per andare avanti</span>
        </div>
      </div>
    )
  }
  const corpo = valore.trim()
    ? <span className="mt-3 block whitespace-pre-line break-words text-sm leading-relaxed text-text-primary">{valore}</span>
    : <span className="mt-3 block text-sm text-text-tertiary">{scrive ? g.esempio : 'Non ancora indicato'}</span>
  if (!scrive) return <div className="rounded-2xl border border-border bg-surface p-4">{testa}{corpo}</div>
  return (
    <button type="button" onClick={onApri}
      className={`group relative block rounded-2xl border p-4 text-left transition-colors hover:border-gold ${valore.trim() ? 'border-border bg-surface' : 'border-dashed border-border-strong'}`}>
      {testa}{corpo}
      <Pencil className="absolute right-3 top-3 h-4 w-4 text-text-tertiary group-hover:text-gold-text" aria-hidden />
    </button>
  )
}

function Tela({ dati, voce, aggiunta }: { dati: DatiSocial; voce: Voce; aggiunta: { campo: Chiave; testo: string; n: number } | null }) {
  const brief = ultimoBrief(dati, voce.id)
  const versione = brief?.version ?? 0
  const salvati = brief?.fields ?? {}
  const scrive = dati.capacita.gestione && !dati.capacita.sola_lettura
  const [campi, setCampi] = useState<Brief>(salvati)
  const [vecchia, setVecchia] = useState<Bozza | null>(null)
  const [aperta, setAperta] = useState<Chiave | null>(null)
  const [letta, setLetta] = useState(false)
  const { esegui, inCorso } = useAzione()
  const diversa = (k: Chiave, c: Brief) => (c[k] ?? '').trim() !== (salvati[k] ?? '')
  const cambiate = CAMPI_BRIEF.filter(([k]) => diversa(k, campi))

  // la bozza lasciata in questo browser: torna da sé se la versione è ancora quella
  useEffect(() => {
    const b = scrive ? leggiBozza(voce.id) : null
    if (b) { if (b.base === versione) setCampi(b.campi); else setVecchia(b) }
    setLetta(true)
  }, [voce.id, versione, scrive])
  useEffect(() => {
    if (!letta || !scrive || vecchia) return
    try {
      if (CAMPI_BRIEF.some(([k]) => (campi[k] ?? '').trim() !== (salvati[k] ?? ''))) sessionStorage.setItem(chiaveBozza(voce.id), JSON.stringify({ base: versione, campi }))
      else sessionStorage.removeItem(chiaveBozza(voce.id))
    } catch {}
  }, [campi, letta, scrive, vecchia, voce.id, versione, salvati])
  // un contributo portato dentro: si accoda alla scheda, e la apre
  useEffect(() => {
    if (!aggiunta || !scrive) return
    setCampi(c => ({ ...c, [aggiunta.campo]: [c[aggiunta.campo]?.trim(), aggiunta.testo].filter(Boolean).join('\n').slice(0, 4000) }))
    setAperta(aggiunta.campo)
  }, [aggiunta, scrive])

  const avanti = (k: Chiave) => {
    const i = CAMPI_BRIEF.findIndex(c => c[0] === k)
    const giro = [...CAMPI_BRIEF.slice(i + 1), ...CAMPI_BRIEF.slice(0, i)]
    setAperta(giro.find(([x]) => !(campi[x] ?? '').trim())?.[0] ?? null)
  }
  const mancano = briefMancante(salvati)
  const primaVuota = CAMPI_BRIEF.find(([k]) => !(campi[k] ?? '').trim())?.[0]
  const precedenti = dati.brief.filter(b => b.project_id === voce.id && b.version !== versione).reverse()
  const copia = async () => {
    const testo = [`Brief ${voce.nome}${brief ? ` · v${versione}` : ''}${brief?.approved_at ? '' : ' (non approvato)'}`,
      ...CAMPI_BRIEF.filter(([k]) => salvati[k]).map(([k, n]) => `\n${n}\n${salvati[k]}`)].join('\n')
    try { await navigator.clipboard.writeText(testo); toast.success('Brief copiato') } catch { toast.error('Copia non riuscita') }
  }
  const n = pieni(campi)

  return (
    <section aria-label={`Brief di ${voce.nome}`} className="space-y-3">
      <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="break-words font-heading text-xl font-bold text-text-primary">{voce.nome}</h3>
            <p className="text-2xs text-text-tertiary">
              {brief?.approved_at ? `Versione ${versione}, approvata da ${nomeDi(dati, brief.approved_by)} il ${quando(brief.approved_at)}`
                : brief ? `Versione ${versione} di ${nomeDi(dati, brief.author_id)}, in attesa di approvazione` : 'Ancora nessuna versione salvata'}
            </p>
          </div>
          <Chip tono={brief?.approved_at ? 'verde' : brief ? 'attesa' : 'neutro'}>{brief?.approved_at ? 'Approvato' : brief ? 'Da approvare' : 'Da scrivere'}</Chip>
          {brief && <button type="button" onClick={copia} className={bottone}><ClipboardCopy className="h-4 w-4" aria-hidden />Copia</button>}
          {dati.capacita.direzione && brief && !brief.approved_at && !cambiate.length && !mancano.length && (
            <button type="button" disabled={inCorso} onClick={() => esegui(() => approvaBrief(voce.id, versione), 'Brief approvato')} className={primario}><BadgeCheck className="h-4 w-4" aria-hidden />Approva</button>
          )}
        </div>
        <div className="flex items-center gap-3">
          <div role="progressbar" aria-label="Schede compilate" aria-valuemin={0} aria-valuemax={CAMPI_BRIEF.length} aria-valuenow={n} className="flex flex-1 gap-1">
            {CAMPI_BRIEF.map(([k, nome]) => <span key={k} title={nome} className={`h-2 flex-1 rounded-full ${(campi[k] ?? '').trim() ? 'bg-gold' : 'bg-surface-active'}`} />)}
          </div>
          <span className="text-2xs font-semibold tabular text-text-secondary">{n} di {CAMPI_BRIEF.length}</span>
          {scrive && primaVuota && !aperta && <button type="button" onClick={() => setAperta(primaVuota)} className={collegamento}>{n ? 'Continua' : 'Inizia a compilare'}</button>}
        </div>
        {dati.capacita.direzione && brief && !brief.approved_at && mancano.length > 0 && <p className="text-2xs text-warning">Per approvare completa: {mancano.join(', ')}.</p>}
      </div>

      {vecchia && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-2xl bg-warning-dim px-4 py-3 text-sm text-warning">
          <span className="flex-1">Avevi una bozza sulla versione {vecchia.base}, ma il brief è cambiato.</span>
          <button type="button" onClick={() => { setCampi(vecchia.campi); setVecchia(null) }} className={bottone}>Recupera la mia</button>
          <button type="button" onClick={() => { sessionStorage.removeItem(chiaveBozza(voce.id)); setVecchia(null) }} className={bottone}>Scarta</button>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
        {CAMPI_BRIEF.map(([k, nome], i) => (
          <Scheda key={k} chiave={k} nome={nome} valore={campi[k] ?? ''} cambiata={diversa(k, campi)} aperta={aperta === k} scrive={scrive}
            obbligatoria={k !== 'contesto' && k !== 'tono' && k !== 'format'} ultima={i === CAMPI_BRIEF.length - 1 && n >= CAMPI_BRIEF.length - 1}
            onApri={() => setAperta(k)} onChiudi={() => setAperta(null)} onAvanti={() => avanti(k)} onCambia={v => setCampi(c => ({ ...c, [k]: v }))} />
        ))}
      </div>

      {precedenti.length > 0 && (
        <details className="rounded-2xl border border-border bg-surface">
          <summary className="flex cursor-pointer select-none items-center gap-2 px-4 py-3 text-sm font-semibold text-text-secondary"><History className="h-4 w-4" aria-hidden />Versioni precedenti ({precedenti.length})</summary>
          <ul className="divide-y divide-border border-t border-border">
            {precedenti.map(p => (
              <li key={p.version} className="space-y-1 px-4 py-3">
                <p className="text-2xs font-semibold text-text-secondary">v{p.version} · {nomeDi(dati, p.author_id)} · {quando(p.created_at)}{p.approved_at ? ' · era approvata' : ''}</p>
                {CAMPI_BRIEF.filter(([k]) => p.fields[k]).map(([k, nome]) => <p key={k} className="whitespace-pre-line break-words text-sm"><strong>{nome}:</strong> {p.fields[k]}</p>)}
              </li>
            ))}
          </ul>
        </details>
      )}

      {scrive && cambiate.length > 0 && (
        <div className="sticky bottom-2 z-10 flex flex-wrap items-center gap-2 rounded-2xl border-2 border-gold bg-surface px-4 py-3 shadow-pop">
          <span className="min-w-40 flex-1 text-sm font-semibold text-text-primary">
            {cambiate.length} {cambiate.length === 1 ? 'scheda' : 'schede'} da salvare
            <span className="block text-2xs font-normal text-text-tertiary">{brief?.approved_at ? 'La nuova versione dovrà essere riapprovata.' : 'La bozza resta in questo browser finché non salvi.'}</span>
          </span>
          <button type="button" disabled={inCorso} onClick={() => { setCampi(salvati); setAperta(null) }} className={bottone}>Annulla modifiche</button>
          <button type="button" disabled={inCorso || !!vecchia} className={primario}
            onClick={() => esegui(() => salvaBrief(voce.id, versione, campi), 'Brief salvato', () => { sessionStorage.removeItem(chiaveBozza(voce.id)); setAperta(null) })}>Salva versione {versione + 1}</button>
        </div>
      )}
    </section>
  )
}

function Contributi({ dati, brand, onPorta }: { dati: DatiSocial; brand: string; onPorta: ((campo: Chiave, testo: string) => void) | null }) {
  const [testo, setTesto] = useState('')
  const [tipo, setTipo] = useState<string>('')
  const [dettaglio, setDettaglio] = useState('')
  const [filtro, setFiltro] = useState<'tutti' | 'da' | 'si'>('tutti')
  const { esegui, inCorso } = useAzione()
  const tutti = dati.segnali.filter(s => s.project_id === brand).reverse()
  const da = tutti.filter(s => !s.verified_at).length
  const righe = tutti.filter(s => filtro === 'tutti' || (filtro === 'si') === !!s.verified_at)
  const fonte = [tipo, dettaglio.trim()].filter(Boolean).join(' · ')
  return (
    <div className="space-y-3">
      <Pannello titolo="Idee e segnali" spiega="Scrivi cosa hai notato e da dove viene.">
        {!dati.capacita.sola_lettura && (
          <form className="space-y-2 p-4" onSubmit={e => {
            e.preventDefault()
            if (!testo.trim() || !fonte) { toast.error('Servono l’idea e la sua fonte'); return }
            esegui(() => aggiungiSegnale(brand, testo, fonte), 'Contributo aggiunto', () => { setTesto(''); setDettaglio(''); setTipo('') })
          }}>
            <textarea rows={3} maxLength={2000} value={testo} onChange={e => setTesto(e.target.value)} placeholder="💡 Che idea hai? Cosa hai notato?" aria-label="Idea o segnale"
              onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit() }} className={campo} />
            <div role="radiogroup" aria-label="Da dove viene" className="flex flex-wrap gap-1.5">
              {FONTI.map(f => (
                <button key={f} type="button" role="radio" aria-checked={tipo === f} onClick={() => setTipo(t => t === f ? '' : f)}
                  className={`rounded-full border px-3 py-1.5 text-2xs font-semibold ${tipo === f ? 'border-gold bg-gold text-on-gold' : 'border-border-interactive text-text-secondary hover:bg-surface-hover'}`}>{f}</button>
              ))}
            </div>
            <input maxLength={450} value={dettaglio} onChange={e => setDettaglio(e.target.value)} placeholder={tipo ? 'Dettaglio o link (facoltativo)' : 'Oppure scrivi la fonte o incolla un link'} aria-label="Fonte" className={campo} />
            <button type="submit" disabled={inCorso || !testo.trim() || !fonte} className={`${primario} w-full`}><Lightbulb className="h-4 w-4" aria-hidden />Aggiungi</button>
          </form>
        )}
      </Pannello>
      {tutti.length > 0 && (
        <div role="group" aria-label="Filtra i contributi" className="flex flex-wrap gap-1.5">
          {([['tutti', 'Tutti', tutti.length], ['da', 'Da verificare', da], ['si', 'Verificati', tutti.length - da]] as const).map(([k, nome, q]) => (
            <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}
              className={`rounded-xl border px-3 py-1.5 text-2xs font-semibold ${filtro === k ? 'border-gold bg-gold-dim text-gold-text' : 'border-border text-text-secondary hover:bg-surface-hover'}`}>{nome} {q}</button>
          ))}
        </div>
      )}
      <ul className="space-y-2">
        {righe.map(s => (
          <li key={s.id} className={`space-y-2 rounded-2xl border bg-surface p-3 ${s.verified_at ? 'border-border' : 'border-[color:color-mix(in_srgb,var(--color-warning)_40%,transparent)]'}`}>
            <p className="whitespace-pre-line break-words text-sm text-text-primary">{s.text}</p>
            <p className="break-words text-2xs text-text-tertiary">{s.source} · {nomeDi(dati, s.author_id)} · {quando(s.created_at)}</p>
            <div className="flex flex-wrap items-center gap-2">
              {s.verified_at ? <Chip tono="verde">Verificato da {nomeDi(dati, s.verified_by)}</Chip>
                : dati.capacita.gestione && !dati.capacita.sola_lettura
                  ? <button type="button" disabled={inCorso} onClick={() => esegui(() => verificaSegnale(s.id), 'Segnale verificato')} className={bottone}><Check className="h-4 w-4" aria-hidden />Verifica</button>
                  : <Chip tono="attesa">Da verificare</Chip>}
              {onPorta && (
                <select value="" aria-label="Porta questo contributo nel brief" onChange={e => { if (e.target.value) onPorta(e.target.value as Chiave, s.text) }} className={`${campo} !w-auto`}>
                  <option value="">Porta nel brief…</option>
                  {CAMPI_BRIEF.map(([k, nome]) => <option key={k} value={k}>{nome}</option>)}
                </select>
              )}
            </div>
          </li>
        ))}
      </ul>
      {!righe.length && (
        <div className="rounded-2xl border border-dashed border-border-strong px-4 py-6 text-center">
          <Heart className="mx-auto h-5 w-5 text-text-tertiary" aria-hidden />
          <p className="mt-1 text-sm text-text-secondary">{tutti.length ? 'Nessun contributo con questo filtro.' : 'Nessun contributo ancora: il primo è il tuo.'}</p>
        </div>
      )}
    </div>
  )
}

export function Direzione({ dati, nav }: { dati: DatiSocial; nav: Navigazione }) {
  const voci: Voce[] = dati.clienti.flatMap(c => c.brand.map(b => ({ id: b.id, nome: b.nome, cliente: c.nome })))
  const scelta = voci.find(v => v.id === nav.brand) ?? voci[0]
  const [aggiunta, setAggiunta] = useState<{ brand: string; campo: Chiave; testo: string; n: number } | null>(null)
  const scrive = dati.capacita.gestione && !dati.capacita.sola_lettura
  return (
    <div className="space-y-4">
      <Titolo occhiello="Direzione strategica" titolo="Brief e contributi"
        spiega={scrive ? 'Scegli il brand, tocca una scheda e scrivi. A destra le idee del team.' : 'Scegli il brand: a sinistra la direzione da seguire, a destra aggiungi le tue idee.'} />
      {!scelta ? <Pannello><Vuoto>Nessun brand nel tuo perimetro.</Vuoto></Pannello> : (
        <>
          <SceltaBrand dati={dati} voci={voci} scelto={scelta.id} onScegli={id => { setAggiunta(null); nav.imposta({ brand: id }) }} />
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <Tela key={`${scelta.id}:${ultimoBrief(dati, scelta.id)?.version ?? 0}`} dati={dati} voce={scelta} aggiunta={aggiunta?.brand === scelta.id ? aggiunta : null} />
            <div className="space-y-4">
              <PerAI key={`ai-${scelta.id}`} contesto={{
                brand: scelta.nome, cliente: scelta.cliente, brief: ultimoBrief(dati, scelta.id)?.fields ?? {}, approvato: !!ultimoBrief(dati, scelta.id)?.approved_at,
                reference: dati.ciclo?.reference.filter(r => r.project_id === scelta.id) ?? [],
                contributi: dati.segnali.filter(s => s.project_id === scelta.id).map(s => ({ text: s.text, source: s.source, verificato: !!s.verified_at })),
              }} />
              <Reference key={`r-${scelta.id}`} dati={dati} brand={scelta.id} />
              <Contributi key={scelta.id} dati={dati} brand={scelta.id}
                onPorta={scrive ? (c, testo) => setAggiunta(a => ({ brand: scelta.id, campo: c, testo, n: (a?.n ?? 0) + 1 })) : null} />
            </div>
          </div>
        </>
      )}
    </div>
  )
}
