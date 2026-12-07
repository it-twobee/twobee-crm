/**
 * §567 — la mappa dei contatti di un lead: quante interazioni, di che tipo, con che esito, e **quali contano**.
 *
 * Una voce del diario è importante quando cambia la storia del lead, non quando c'è: il primo contatto, la
 * prima volta che ha risposto, un incontro, una proposta, una richiesta di essere richiamato, la risposta
 * arrivata dopo diversi tentativi, la ripresa dopo un lungo silenzio, una nota che racconta qualcosa. Le
 * altre sono rumore (la quarta chiamata senza risposta) e si vedono solo a richiesta.
 *
 * Funzione pura: le voci in ingresso, la mappa in uscita. Gate: `npx tsx lib/sales-mappa.check.ts`.
 */
import type { TipoVoce, Voce } from './sales-timeline'

const DAY = 86_400_000
export const GIORNI_RIPRESA = 7
export const NOTA_LUNGA = 80

export type Esito = 'risposta' | 'senza_risposta' | 'neutro'

/** ha risposto lui, o non ancora: chiamata risposta, messaggio ricevuto, incontro fatto */
export function esitoDi(v: Pick<Voce, 'type' | 'outcome' | 'direction'>): Esito {
  if (v.type === 'chiamata') return v.outcome === 'risposto' ? 'risposta' : v.outcome === 'non_risposto' || v.outcome === 'segreteria' ? 'senza_risposta' : 'neutro'
  if (v.type === 'email' || v.type === 'whatsapp') return v.direction === 'entrata' ? 'risposta' : v.direction === 'uscita' ? 'senza_risposta' : 'neutro'
  if (v.type === 'meeting') return v.outcome === 'fatto' ? 'risposta' : v.outcome === 'non_presentato' ? 'senza_risposta' : 'neutro'
  return 'neutro'
}

export type Nodo = {
  voce: Voce
  esito: Esito
  importante: boolean
  perche: string | null
  /** giorni dal nodo precedente (null per il primo) */
  dopoGiorni: number | null
}

export type Conteggio = { tipo: TipoVoce; totale: number; risposte: number }

export type Mappa = {
  /** in ordine cronologico, dal più vecchio */
  nodi: Nodo[]
  conteggi: Conteggio[]
  totale: number
  risposte: number
  /** quante interazioni di fila, in fondo, senza risposta */
  seriePersa: number
  /** giorni dall'ultima interazione, o null se non ce ne sono */
  silenzioGiorni: number | null
  importanti: number
}

const CONTA: TipoVoce[] = ['chiamata', 'email', 'whatsapp', 'meeting', 'preventivo', 'contratto', 'nota']

export function mappaContatti(voci: Voce[], adessoMs: number): Mappa {
  const fatte = voci.filter(v => v.stato === 'fatta' && CONTA.includes(v.type))
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.id.localeCompare(b.id))
  const nodi: Nodo[] = []
  let primaRisposta = false, persiDiFila = 0
  fatte.forEach((v, i) => {
    const esito = esitoDi(v)
    const prima = i > 0 ? Date.parse(fatte[i - 1].occurred_at) : null
    const dopoGiorni = prima == null ? null : Math.max(0, Math.round((Date.parse(v.occurred_at) - prima) / DAY))
    let perche: string | null = null
    if (i === 0) perche = 'Primo contatto'
    else if (v.type === 'meeting' && v.outcome === 'fatto') perche = 'Incontro fatto'
    else if (v.type === 'preventivo') perche = 'Proposta inviata'
    else if (v.type === 'contratto') perche = 'Contratto inviato'
    else if (esito === 'risposta' && !primaRisposta) perche = 'Prima risposta del cliente'
    else if (esito === 'risposta' && persiDiFila >= 2) perche = `Ha risposto dopo ${persiDiFila} tentativi`
    else if (v.outcome === 'richiamare') perche = 'Ha chiesto di essere richiamato'
    else if (dopoGiorni != null && dopoGiorni >= GIORNI_RIPRESA && esito !== 'senza_risposta') perche = `Ripresa dopo ${dopoGiorni} giorni`
    else if (v.type === 'nota' && (v.content ?? '').trim().length >= NOTA_LUNGA) perche = 'Nota con dettagli'
    if (esito === 'risposta') { primaRisposta = true; persiDiFila = 0 } else if (esito === 'senza_risposta') persiDiFila++
    nodi.push({ voce: v, esito, importante: perche != null, perche, dopoGiorni })
  })
  if (nodi.length > 1 && !nodi[nodi.length - 1].importante) {
    const u = nodi[nodi.length - 1]; u.importante = true; u.perche = 'Ultima interazione'
  }

  const conteggi = CONTA.map(tipo => {
    const dellTipo = nodi.filter(n => n.voce.type === tipo)
    return { tipo, totale: dellTipo.length, risposte: dellTipo.filter(n => n.esito === 'risposta').length }
  }).filter(c => c.totale > 0)

  let seriePersa = 0
  for (let i = nodi.length - 1; i >= 0 && nodi[i].esito === 'senza_risposta'; i--) seriePersa++
  const ultimo = nodi.at(-1)
  return {
    nodi, conteggi, totale: nodi.length, risposte: nodi.filter(n => n.esito === 'risposta').length, seriePersa,
    silenzioGiorni: ultimo ? Math.max(0, Math.floor((adessoMs - Date.parse(ultimo.voce.occurred_at)) / DAY)) : null,
    importanti: nodi.filter(n => n.importante).length,
  }
}
