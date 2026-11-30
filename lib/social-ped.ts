/**
 * §508 — Social: il **PED del mese** per cliente, in PDF o con un link Canva.
 * Una scheda per cliente e mese, versioni che si aggiungono e non si
 * sovrascrivono, decisioni sempre su una versione precisa.
 *
 * Qui le regole pure. Le stesse le ripete il database (migration social_ped),
 * che è la porta da cui passano tutti: queste servono a dirlo prima.
 * Gate: `npx tsx lib/social-ped.check.ts`.
 */
import { isAdminRole, isSuperAdminRaw, canGovernProjects } from './permissions'

export const PED_STATI = ['da_caricare', 'bozza', 'in_revisione', 'modifiche', 'approvato', 'cliente', 'approvato_cliente'] as const
export type PedStato = typeof PED_STATI[number]
export const PED_ETICHETTA: Record<PedStato, string> = {
  da_caricare: 'Da caricare', bozza: 'Bozza salvata', in_revisione: 'In verifica', modifiche: 'Modifiche richieste',
  approvato: 'Approvato TwoBee', cliente: 'Attesa cliente', approvato_cliente: 'Approvato cliente',
}
export const PED_TONO: Record<PedStato, 'attesa' | 'rosso' | 'blu' | 'verde'> = {
  da_caricare: 'attesa', bozza: 'attesa', in_revisione: 'blu', modifiche: 'rosso', approvato: 'verde', cliente: 'blu', approvato_cliente: 'verde',
}
export const PED_GRUPPI: { chiave: string; etichetta: string; stati: readonly PedStato[] | null }[] = [
  { chiave: 'tutti', etichetta: 'Tutti', stati: null },
  { chiave: 'consegnare', etichetta: 'Da consegnare', stati: ['da_caricare', 'bozza'] },
  { chiave: 'revisione', etichetta: 'In verifica', stati: ['in_revisione'] },
  { chiave: 'aggiornare', etichetta: 'Da aggiornare', stati: ['modifiche'] },
  { chiave: 'cliente', etichetta: 'Attesa cliente', stati: ['cliente'] },
  { chiave: 'approvati', etichetta: 'Approvati', stati: ['approvato', 'approvato_cliente'] },
]
export const PED_DA_FARE: readonly PedStato[] = ['da_caricare', 'bozza', 'modifiche']

export const PDF_MAX_BYTES = 25 * 1024 * 1024
export const NOTE_MAX = 2000

/** solo il progetto su canva.com: un dominio che gli somiglia è il trucco più vecchio */
export function linkCanva(valore: unknown): string {
  let u: URL
  try { u = new URL(String(valore ?? '').trim()) } catch { throw new Error('Inserisci il link HTTPS del PED su Canva.') }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !['canva.com', 'www.canva.com'].includes(u.hostname)
    || !/^\/design\/[^/]+/.test(u.pathname) || u.href.length > 2000) {
    throw new Error('Usa un link al progetto su https://www.canva.com/design/…')
  }
  return u.href
}

/** il motivo per cui un PDF non si accetta, o `null`. `testa` sono i primi byte veri */
export function rifiutaPdf(f: { name: string; size: number; testa?: string }): string | null {
  if (!/\.pdf$/i.test(f.name)) return 'Il file deve essere un PDF.'
  if (!Number.isFinite(f.size) || f.size <= 0) return 'Il file è vuoto.'
  if (f.size > PDF_MAX_BYTES) return 'Il PDF supera 25 MB.'
  if (f.testa !== undefined && !f.testa.startsWith('%PDF-')) return 'Il file selezionato non contiene un PDF valido.'
  return null
}

export const meseValido = (m: unknown): m is string => typeof m === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(m)
export function giornoValido(g: unknown): g is string {
  return typeof g === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(g)
    && Number.isFinite(Date.parse(`${g}T12:00:00Z`)) && new Date(`${g}T12:00:00Z`).toISOString().slice(0, 10) === g
}
export const nomeMese = (m: string) =>
  new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-15T12:00:00Z`))
export const giornoBreve = (g: string | null) => g
  ? new Intl.DateTimeFormat('it-IT', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(new Date(`${g}T12:00:00Z`))
  : 'Da indicare'

/** Le capacità di chi guarda. Nessun nome: ruolo canonico e assegnazione. */
export type Capacita = { gestione: boolean; direzione: boolean; sola_lettura: boolean }
export function capacitaDi(p: { role?: string | null; app_role?: string | null; email?: string | null }): Capacita {
  return {
    gestione: canGovernProjects(p),
    direzione: isSuperAdminRaw(p.email, p.app_role) || isAdminRole(p.app_role),
    sola_lettura: p.app_role === 'viewer',
  }
}
export const puoVedere = (c: Capacita, io: string, smm: string | null | undefined) => c.gestione || smm === io
export const puoConsegnare = (c: Capacita, io: string, smm: string | null | undefined) => !c.sola_lettura && puoVedere(c, io, smm)

export type Azione = 'invia' | 'modifiche' | 'approva' | 'invio_cliente' | 'approva_cliente'

/** che cosa si può fare adesso su un PED, per chi guarda */
export function azioniDisponibili(stato: PedStato, c: Capacita, assegnata: boolean): Azione[] {
  if (c.sola_lettura || stato === 'da_caricare') return []
  const out: Azione[] = []
  if (stato === 'bozza' && (assegnata || c.gestione)) out.push('invia')
  if (!c.gestione) return out
  if (stato === 'in_revisione') out.push('approva')
  if (stato === 'approvato') out.push('invio_cliente')
  if (stato === 'cliente') out.push('approva_cliente')
  if (stato !== 'modifiche') out.push('modifiche')
  return out
}

export const CAMPI_BRIEF = [
  ['obiettivo', 'Obiettivo'], ['pubblico', 'Pubblico'], ['messaggio', 'Messaggio'], ['prove', 'Prove'],
  ['cta', 'Invito all’azione'], ['tono', 'Tono'], ['format', 'Format'],
] as const
export type Brief = Partial<Record<typeof CAMPI_BRIEF[number][0], string>>
const OBBLIGATORI = ['obiettivo', 'pubblico', 'messaggio', 'prove', 'cta'] as const
export const briefMancante = (b: Brief) => OBBLIGATORI.filter(k => (b[k] ?? '').trim().length <= 8)
  .map(k => CAMPI_BRIEF.find(c => c[0] === k)![1])

export const SCENARI_ADS = [0, 2, 3] as const
export type Ipotesi = { ore_organico: number | null; ore_ads_2: number | null; ore_ads_3: number | null }
/** stima, non consuntivo. `null` quando manca un dato: mai uno zero inventato */
export function carico(ipotesi: Ipotesi, brand: number, scenario: typeof SCENARI_ADS[number], disponibili: number | null) {
  const extra = scenario === 0 ? 0 : scenario === 2 ? ipotesi.ore_ads_2 : ipotesi.ore_ads_3
  const stima = ipotesi.ore_organico === null || extra === null ? null : brand * (ipotesi.ore_organico + extra)
  const budget = disponibili === null ? null : Math.round(disponibili * 80) / 100
  return { stima, budget, oltre: stima !== null && budget !== null ? stima > budget : null }
}

/** il brand di un progetto social: l'ultima parte del nome, quando ne dice una */
export function nomeBrand(progetto: string, cliente: string): string {
  const coda = progetto.split('·').map(s => s.trim()).pop() ?? ''
  const nome = !coda || /social media/i.test(coda) ? progetto.split('·')[0].trim() : coda
  return (nome || cliente).replace(/\s*\([^)]*\)\s*$/, '')
}
