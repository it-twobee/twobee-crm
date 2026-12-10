/**
 * §582 — Growth: i numeri dei lead per chi **non** lavora la pipeline.
 *
 * Dipendenti e interni vedono quanti lead arrivano, da quale campagna, che aziende sono e quanto
 * fatturano; **non** vedono dove sta la trattativa. Per questo la fase si riduce a quattro
 * sezioni — nuovi, in contatto, acquisiti, persi — e il resto (fase, contatti, note, valori,
 * proprietari) non arriva nemmeno al browser: lo taglia `lib/growth-load.ts` sul server.
 *
 * La sezione si ricava dal **ruolo** della fase (§424), mai dalla chiave: rinominare una fase non
 * deve far sparire un lead da un conteggio. Una fase «sospesa» (Pending) è un lead ancora vivo e
 * sta in «In contatto»: non è né nuovo né perso, e contarlo perso direbbe di aver perso chi non è
 * ancora perso (§176).
 *
 * Gate: `npx tsx lib/growth.check.ts`.
 */
import { ruoloDi, type Fase } from './sales-stages'

export const SEZIONI = ['nuovi', 'contatto', 'acquisiti', 'persi'] as const
export type Sezione = (typeof SEZIONI)[number]
export const ETICHETTA_SEZIONE: Record<Sezione, string> = {
  nuovi: 'Nuovi lead', contatto: 'In contatto', acquisiti: 'Clienti acquisiti', persi: 'Clienti persi',
}
export const SENZA_CAMPAGNA = 'Senza campagna'

export function sezioneDi(fasi: Fase[], stage: string | null | undefined): Sezione | null {
  const r = ruoloDi(fasi, stage)
  if (r === 'nuovo') return 'nuovi'
  if (r === 'in_corso' || r === 'sospeso') return 'contatto'
  if (r === 'vinto') return 'acquisiti'
  if (r === 'perso') return 'persi'
  return null
}

/** l'unica forma che attraversa il confine col browser */
export type RigaGrowth = {
  id: string
  azienda: string
  sezione: Sezione
  /** giorno di arrivo (Roma), `YYYY-MM-DD`; null se non si sa */
  arrivo: string | null
  campagna: string
  piattaforma: string | null
  fatturato: string | null
  fatturatoRango: number | null
  /** il motivo con cui un lead è stato perso: il feedback che torna al marketing */
  motivo: string | null
}

export const PERIODI_GROWTH = [
  { chiave: 'tutto', etichetta: 'Da sempre' },
  { chiave: 'oggi', etichetta: 'Oggi' },
  { chiave: '7', etichetta: 'Ultimi 7 giorni' },
  { chiave: '30', etichetta: 'Ultimi 30 giorni' },
  { chiave: 'mese', etichetta: 'Questo mese' },
  { chiave: 'mese_scorso', etichetta: 'Mese scorso' },
  { chiave: '90', etichetta: 'Ultimi 3 mesi' },
  { chiave: 'anno', etichetta: 'Quest’anno' },
  { chiave: 'custom', etichetta: 'Personalizzato' },
] as const
export type PeriodoGrowth = (typeof PERIODI_GROWTH)[number]['chiave']

const giornoOk = (g: unknown): g is string => typeof g === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(g) && Number.isFinite(Date.parse(g))
const aggiungi = (g: string, n: number) => new Date(Date.parse(`${g}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** l'intervallo [dal, al] in giorni, estremi inclusi; null = senza limite da quel lato. `oggi` è il giorno di Roma. */
export function intervallo(p: PeriodoGrowth, oggi: string, dal?: string | null, al?: string | null): { dal: string | null; al: string | null } {
  switch (p) {
    case 'tutto': return { dal: null, al: null }
    case 'oggi': return { dal: oggi, al: oggi }
    case '7': return { dal: aggiungi(oggi, -6), al: oggi }
    case '30': return { dal: aggiungi(oggi, -29), al: oggi }
    case '90': return { dal: aggiungi(oggi, -89), al: oggi }
    case 'mese': return { dal: `${oggi.slice(0, 7)}-01`, al: oggi }
    case 'mese_scorso': {
      const primo = `${oggi.slice(0, 7)}-01`
      const fine = aggiungi(primo, -1)
      return { dal: `${fine.slice(0, 7)}-01`, al: fine }
    }
    case 'anno': return { dal: `${oggi.slice(0, 4)}-01-01`, al: oggi }
    case 'custom': {
      const a = giornoOk(dal) ? dal : null, b = giornoOk(al) ? al : null
      return a && b && b < a ? { dal: b, al: a } : { dal: a, al: b }
    }
  }
}

export type FiltriGrowth = {
  q: string
  periodo: PeriodoGrowth
  dal?: string | null
  al?: string | null
  sezione: Sezione | null
  campagne: string[]
}
export const FILTRI_VUOTI: FiltriGrowth = { q: '', periodo: 'tutto', dal: null, al: null, sezione: null, campagne: [] }

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Il periodo e la ricerca valgono sempre; sezione e campagna si escludono a richiesta, perché i
 * numeri sulle quattro sezioni non devono azzerarsi quando se ne sceglie una (cliccando
 * «Clienti persi» gli altri tre direbbero 0, e il confronto è il motivo per cui ci sono).
 * Un lead senza data sta fuori da ogni periodo e dentro «Da sempre»: metterlo negli ultimi
 * trenta giorni sarebbe inventare quando è arrivato.
 */
export function filtra(righe: RigaGrowth[], f: FiltriGrowth, oggi: string, escludi: { sezione?: boolean; campagne?: boolean } = {}): RigaGrowth[] {
  const { dal, al } = intervallo(f.periodo, oggi, f.dal, f.al)
  const t = norm(f.q.trim())
  return righe.filter(r => {
    if (dal || al) {
      if (!r.arrivo) return false
      if (dal && r.arrivo < dal) return false
      if (al && r.arrivo > al) return false
    }
    if (t && !norm([r.azienda, r.campagna, r.piattaforma ?? '', r.fatturato ?? '', r.motivo ?? ''].join(' ')).includes(t)) return false
    if (!escludi.sezione && f.sezione && r.sezione !== f.sezione) return false
    if (!escludi.campagne && f.campagne.length && !f.campagne.includes(r.campagna)) return false
    return true
  })
}

export const CRITERI_GROWTH = [
  { campo: 'arrivo', etichetta: 'Data di arrivo' },
  { campo: 'azienda', etichetta: 'Azienda' },
  { campo: 'campagna', etichetta: 'Campagna' },
  { campo: 'fatturato', etichetta: 'Fatturato dichiarato' },
] as const
export type CriterioGrowth = (typeof CRITERI_GROWTH)[number]['campo']

/** il vuoto sta sempre in fondo, qualunque sia il verso: un fatturato non dichiarato non è «il più basso» */
export function ordina(righe: RigaGrowth[], campo: CriterioGrowth, verso: 'asc' | 'desc'): RigaGrowth[] {
  const dir = verso === 'asc' ? 1 : -1
  const chiave = (r: RigaGrowth): string | number | null =>
    campo === 'arrivo' ? r.arrivo : campo === 'azienda' ? norm(r.azienda) : campo === 'campagna' ? norm(r.campagna) : r.fatturatoRango
  return [...righe].sort((a, b) => {
    const x = chiave(a), y = chiave(b)
    if (x === null && y === null) return a.azienda.localeCompare(b.azienda, 'it')
    if (x === null) return 1
    if (y === null) return -1
    if (x < y) return -dir
    if (x > y) return dir
    return a.azienda.localeCompare(b.azienda, 'it')
  })
}

export type Conteggi = Record<Sezione, number> & { totale: number }
export function conta(righe: RigaGrowth[]): Conteggi {
  const c: Conteggi = { nuovi: 0, contatto: 0, acquisiti: 0, persi: 0, totale: 0 }
  for (const r of righe) { c[r.sezione]++; c.totale++ }
  return c
}

export type RigaCampagna = Conteggi & { campagna: string }
/** per campagna, dalla più ricca di lead; a parità, per nome */
export function perCampagna(righe: RigaGrowth[]): RigaCampagna[] {
  const m = new Map<string, RigaGrowth[]>()
  for (const r of righe) m.set(r.campagna, [...(m.get(r.campagna) ?? []), r])
  return Array.from(m, ([campagna, rs]) => ({ campagna, ...conta(rs) }))
    .sort((a, b) => b.totale - a.totale || a.campagna.localeCompare(b.campagna, 'it'))
}

/** i motivi di chi si è perso, dal più frequente. Solo sulle righe perse e con un motivo scritto */
export function perMotivo(righe: RigaGrowth[]): { motivo: string; quanti: number }[] {
  const m = new Map<string, number>()
  for (const r of righe) if (r.sezione === 'persi' && r.motivo) m.set(r.motivo, (m.get(r.motivo) ?? 0) + 1)
  return Array.from(m, ([motivo, quanti]) => ({ motivo, quanti })).sort((a, b) => b.quanti - a.quanti || a.motivo.localeCompare(b.motivo, 'it'))
}

/** quanti lead per fascia di fatturato dichiarato, dalla più alta; «non dichiarato» in fondo */
export function perFatturato(righe: RigaGrowth[]): { fascia: string; quanti: number }[] {
  const m = new Map<string, { rango: number; quanti: number }>()
  for (const r of righe) {
    const k = r.fatturato ?? 'Non dichiarato'
    const e = m.get(k) ?? { rango: r.fatturatoRango ?? -1, quanti: 0 }
    e.quanti++; m.set(k, e)
  }
  return Array.from(m, ([fascia, v]) => ({ fascia, ...v })).sort((a, b) => b.rango - a.rango).map(({ fascia, quanti }) => ({ fascia, quanti }))
}
