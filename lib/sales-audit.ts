/**
 * L'audit gratuito: la prima call con un lead, tenuta da due persone (gli «ospiti»: i soci che lo conducono).
 * Il commerciale lo fissa guardando **quando sono liberi tutti e due** — non la propria agenda — e
 * l'appuntamento finisce sul Google Calendar di ciascuno.
 *
 * Questo file è la parte pura: dato l'elenco degli impegni di ogni ospite, dice quali fasce sono libere per
 * tutti, quali per qualcuno solo, e chi è occupato. Le regole di orario (9–18, festivi, ferie) sono quelle del
 * follow-up (`lib/sales-agenda.ts`): una regola, un posto.
 *
 * Gate: `npx tsx lib/sales-audit.check.ts`.
 */
import { giornataLavorativa, prossimoLavorativo, type Impegno } from './sales-agenda'
import { giornoEOraRoma } from './sales-timeline'

export const DURATE_AUDIT = [30, 45, 60] as const
export const DURATA_AUDIT_STANDARD = 45
/** non si fissa a meno di un'ora da adesso: l'ospite deve avere il tempo di vederlo */
export const PREAVVISO_MIN = 60
/** le fasce partono ogni mezz'ora */
const PASSO = 30
const MIN = 60_000

export type Ospite = { id: string; nome: string }

export type Fascia = {
  inizio: number
  /** liberi per l'audit */
  liberi: string[]
  /** occupati: chi, e il motivo in parole (mai il titolo dell'impegno: il commerciale vede solo «Occupato») */
  occupati: { id: string; nome: string; perche: string }[]
  /** libera per tutti gli ospiti */
  tutti: boolean
}

const occupa = (i: Impegno, da: number, a: number) =>
  i.occupa && !i.daConfermare && Date.parse(i.inizio) < a && Date.parse(i.fine) > da

/** le fasce di un giorno, per tutti gli ospiti; vuoto se non si lavora */
export function fasceAudit(giorno: string, durataMin: number, ospiti: Ospite[], impegni: Map<string, Impegno[]>, adessoMs: number): Fascia[] {
  const g = giornataLavorativa(giorno)
  if (!g || !ospiti.length) return []
  const out: Fascia[] = []
  for (let t = g.da; t + durataMin * MIN <= g.a; t += PASSO * MIN) {
    if (t < adessoMs + PREAVVISO_MIN * MIN) continue
    const fine = t + durataMin * MIN
    const liberi: string[] = [], occupati: Fascia['occupati'] = []
    for (const o of ospiti) {
      const blocco = (impegni.get(o.id) ?? []).find(i => occupa(i, t, fine))
      if (!blocco) liberi.push(o.id)
      else occupati.push({ id: o.id, nome: o.nome, perche: blocco.tipo === 'ferie' ? 'in ferie o permesso' : 'ha un altro impegno' })
    }
    out.push({ inizio: t, liberi, occupati, tutti: occupati.length === 0 })
  }
  return out
}

/** i prossimi giorni di lavoro da oggi (compreso, se lavorativo), per la barra dei giorni */
export function giorniAudit(oggi: string, quanti = 10): string[] {
  const out: string[] = []
  let g = giornataLavorativa(oggi) ? oggi : prossimoLavorativo(oggi)
  while (out.length < quanti) { out.push(g); g = prossimoLavorativo(g) }
  return out
}

/** l'orario di un istante, in ora di Roma, per i bottoni */
export const oraFascia = (ms: number) => giornoEOraRoma(ms).ora

/** un audit fissato nello stesso momento da due commerciali: stessa fascia, secondo non passa */
export function conflittoOspiti(inizioMs: number, durataMin: number, ospiti: Ospite[], impegni: Map<string, Impegno[]>, adessoMs: number): string | null {
  const g = giornataLavorativa(giornoEOraRoma(inizioMs).giorno)
  if (!g) return 'Quel giorno non si lavora'
  if (inizioMs < adessoMs + PREAVVISO_MIN * MIN) return 'Troppo vicino: serve almeno un’ora di preavviso'
  if (inizioMs < g.da || inizioMs + durataMin * MIN > g.a) return 'Fuori dall’orario di lavoro'
  const occupati = ospiti.filter(o => (impegni.get(o.id) ?? []).some(i => occupa(i, inizioMs, inizioMs + durataMin * MIN)))
  if (occupati.length) return `${occupati.map(o => o.nome).join(' e ')} ${occupati.length > 1 ? 'sono occupati' : 'è occupato'} in quella fascia`
  return null
}

/** i due che tengono l'audit: i loro Google Calendar sono quelli che si guardano e si riempiono */
export const OSPITI_AUDIT_EMAIL = ['m.lucci@twobee.it', 's.piacente@twobee.it'] as const
