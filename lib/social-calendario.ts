/**
 * §516 — il flusso del mese, ribaltato su un calendario che va avanti da solo:
 *
 *   1ª settimana  pubblicazione dei PED del mese precedente, brainstorming interno (uno per SMM)
 *   2ª settimana  realizzazione dei PED
 *   3ª settimana  approvazione del cliente, revisioni e data dello shooting
 *   4ª settimana  shooting e inizio editing
 *
 * Le date si **generano** per qualunque mese; si salva solo ciò che qualcuno
 * sposta, spunta o annota. Le settimane si contano dal primo lunedì del mese,
 * e un giorno festivo scivola al lavorativo successivo.
 *
 * Gate: `npx tsx lib/social-calendario.check.ts`.
 */
import { nonLavorativo } from './calendario-lavorativo'

export const TAPPE = ['pubblicazione', 'brainstorming', 'realizzazione', 'approvazione', 'shooting', 'editing'] as const
export type Tappa = typeof TAPPE[number]
export const REGOLA: Record<Tappa, { settimana: 1 | 2 | 3 | 4; giorno: number; nome: string; spiega: string }> = {
  pubblicazione: { settimana: 1, giorno: 0, nome: 'Pubblicazione PED', spiega: 'Esce il PED del mese precedente' },
  brainstorming: { settimana: 1, giorno: 2, nome: 'Brainstorming interno', spiega: 'Call sui clienti, una per SMM' },
  realizzazione: { settimana: 2, giorno: 0, nome: 'Realizzazione PED', spiega: 'Il PED da presentare al cliente' },
  approvazione: { settimana: 3, giorno: 0, nome: 'Approvazione cliente', spiega: 'Contenuti, revisioni e data dello shooting' },
  shooting: { settimana: 4, giorno: 0, nome: 'Shooting', spiega: 'Riprese dal cliente' },
  editing: { settimana: 4, giorno: 2, nome: 'Inizio editing', spiega: 'Montaggio del materiale' },
}

const piu = (g: string, n: number) => new Date(Date.parse(`${g}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

export function giornoDi(mese: string, tappa: Tappa): string {
  const primo = `${mese}-01`
  const dow = (new Date(`${primo}T12:00:00Z`).getUTCDay() + 6) % 7 // 0 = lunedì
  const lunedi = piu(primo, (7 - dow) % 7)
  const r = REGOLA[tappa]
  let g = piu(lunedi, (r.settimana - 1) * 7 + r.giorno)
  for (let i = 0; i < 10 && nonLavorativo(g); i++) g = piu(g, 1)
  return g
}

export type Soggetto = { id: string; nome: string }
export type Modifica = { period: string; kind: string; subject_id: string; day: string; done: boolean; note: string }
export type Evento = { mese: string; tappa: Tappa; soggetto: Soggetto; giorno: string; fatto: boolean; nota: string; spostato: boolean }

/** il brainstorming è per SMM, tutto il resto per cliente */
export function eventiDelMese(mese: string, clienti: Soggetto[], smm: Soggetto[], modifiche: Modifica[]): Evento[] {
  return TAPPE.flatMap(tappa => (tappa === 'brainstorming' ? smm : clienti).map(soggetto => {
    const m = modifiche.find(x => x.period === mese && x.kind === tappa && x.subject_id === soggetto.id)
    const previsto = giornoDi(mese, tappa)
    return { mese, tappa, soggetto, giorno: m?.day ?? previsto, fatto: m?.done ?? false, nota: m?.note ?? '', spostato: !!m && m.day !== previsto }
  })).sort((a, b) => a.giorno.localeCompare(b.giorno) || a.soggetto.nome.localeCompare(b.soggetto.nome, 'it'))
}

export const meseAccanto = (mese: string, n: number) => {
  const [a, m] = mese.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1 + n, 15)).toISOString().slice(0, 7)
}
/** le caselle della griglia: da lunedì a domenica, settimane intere */
export function griglia(mese: string): string[] {
  const primo = `${mese}-01`
  const inizio = piu(primo, -((new Date(`${primo}T12:00:00Z`).getUTCDay() + 6) % 7))
  const out: string[] = []
  for (let g = inizio; out.length < 42; g = piu(g, 1)) {
    if (out.length % 7 === 0 && out.length && g.slice(0, 7) > mese) break
    out.push(g)
  }
  return out
}
