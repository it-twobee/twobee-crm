/**
 * §508 — Social: il **PED del mese** per cliente, in PDF o con un link Canva.
 * Una scheda per cliente e mese, versioni che si aggiungono e non si
 * sovrascrivono, decisioni sempre su una versione precisa.
 *
 * Qui le regole pure. Le stesse le ripete il database (migration social_ped),
 * che è la porta da cui passano tutti: queste servono a dirlo prima.
 * Gate: `npx tsx lib/social-ped.check.ts`.
 */
import { isAdminRole, isSuperAdminRaw, canGovernProjects, INTERNAL_COARSE_ROLES, isSocialOnly } from './permissions'

/* §516 — Brainstorming interno → Da consegnare → In verifica → Da revisionare →
   Approvato. «Approvato» è l'ok interno: l'invio e l'ok del cliente sono due
   registrazioni successive, dentro la stessa colonna. */
export const PED_STATI = ['brainstorming', 'da_caricare', 'bozza', 'in_revisione', 'modifiche', 'approvato', 'cliente', 'approvato_cliente', 'pubblicato'] as const
export type PedStato = typeof PED_STATI[number]
export const PED_ETICHETTA: Record<PedStato, string> = {
  brainstorming: 'Brainstorming interno', da_caricare: 'Da consegnare', bozza: 'Da consegnare · bozza', in_revisione: 'In verifica', modifiche: 'Da revisionare',
  approvato: 'Approvato', cliente: 'Approvato · attesa cliente', approvato_cliente: 'Approvato · dal cliente', pubblicato: 'Pubblicato',
}
export const PED_TONO: Record<PedStato, 'attesa' | 'rosso' | 'blu' | 'verde' | 'neutro'> = {
  brainstorming: 'neutro', da_caricare: 'attesa', bozza: 'attesa', in_revisione: 'blu', modifiche: 'rosso', approvato: 'verde', cliente: 'verde', approvato_cliente: 'verde', pubblicato: 'verde',
}
/** le cinque colonne del flusso, nell'ordine in cui un PED le attraversa */
export const PED_FLUSSO: { chiave: string; etichetta: string; stati: readonly PedStato[] }[] = [
  { chiave: 'brainstorming', etichetta: 'Brainstorming interno', stati: ['brainstorming'] },
  { chiave: 'consegnare', etichetta: 'Da consegnare', stati: ['da_caricare', 'bozza'] },
  { chiave: 'revisione', etichetta: 'In verifica', stati: ['in_revisione'] },
  { chiave: 'aggiornare', etichetta: 'Da revisionare', stati: ['modifiche'] },
  { chiave: 'approvati', etichetta: 'Approvato', stati: ['approvato', 'cliente', 'approvato_cliente', 'pubblicato'] },
]
export const PED_GRUPPI: { chiave: string; etichetta: string; stati: readonly PedStato[] | null }[] = [
  { chiave: 'tutti', etichetta: 'Tutti', stati: null }, ...PED_FLUSSO,
]
export const PED_DA_FARE: readonly PedStato[] = ['da_caricare', 'bozza', 'modifiche']

export const STATI_FEEDBACK = ['aperto', 'in_carico', 'risolto', 'rigettato', 'chiuso'] as const
export type StatoFeedback = typeof STATI_FEEDBACK[number]
export const NOME_FEEDBACK: Record<StatoFeedback, string> = { aperto: 'Da prendere in carico', in_carico: 'Preso in carico', risolto: 'Risolto', rigettato: 'Rigettato · da decidere', chiuso: 'Chiuso' }
export type Punto = { numero: string; titolo: string; testo: string }
export function problemiPunti(punti: Punto[]): string | null {
  if (!punti.length || punti.length > 50) return 'Scrivi da 1 a 50 punti da correggere'
  if (punti.some(p => !p.testo.trim())) return 'Ogni punto ha bisogno della sua indicazione'
  if (punti.some(p => p.testo.length > 2000 || p.numero.length > 40 || p.titolo.length > 200)) return 'Un punto è troppo lungo'
  return null
}

export const PDF_MAX_BYTES = 25 * 1024 * 1024
export const NOTE_MAX = 2000

/** solo il progetto su canva.com: un dominio che gli somiglia è il trucco più vecchio.
 *  Il prefisso di lingua (`/it_it/design/…`) si toglie: il database vuole `/design/…`. */
export function linkCanva(valore: unknown): string {
  let u: URL
  try { u = new URL(String(valore ?? '').trim()) } catch { throw new Error('Inserisci il link HTTPS del PED su Canva.') }
  const percorso = u.pathname.replace(/^\/[a-z]{2}_[a-z]{2}(?=\/)/i, '')
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !['canva.com', 'www.canva.com'].includes(u.hostname)
    || !/^\/design\/[^/]+/.test(percorso) || u.href.length > 2000) {
    throw new Error('Usa un link al progetto su https://www.canva.com/design/…')
  }
  u.pathname = percorso
  return u.href
}

/** i link brevi di Canva (`canva.link/…`, `canva.com/d/…`) rimandano al progetto: si seguono a mano, solo fra host di Canva */
const HOST_CANVA = ['canva.com', 'www.canva.com', 'canva.link']
export async function risolviCanva(valore: unknown): Promise<string> {
  let u: URL
  try { u = new URL(String(valore ?? '').trim()) } catch { return linkCanva(valore) }
  const breve = (x: URL) => x.hostname === 'canva.link' || /^\/d\//.test(x.pathname)
  for (let i = 0; i < 4 && u.protocol === 'https:' && !u.username && !u.password && !u.port && HOST_CANVA.includes(u.hostname) && breve(u); i++) {
    let r: Response
    try { r = await fetch(u.href, { redirect: 'manual', signal: AbortSignal.timeout(5000) }) } catch { throw new Error('Non riesco ad aprire il link Canva: incolla quello del progetto (…/design/…).') }
    const dove = r.headers.get('location')
    if (!dove) break
    try { u = new URL(dove, u) } catch { break }
  }
  return linkCanva(u.href)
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
/** `sperimentale`: ciò che si sta ancora provando, e vede solo il super admin */
export type Capacita = { gestione: boolean; direzione: boolean; sola_lettura: boolean; sperimentale: boolean }
export function capacitaDi(p: { role?: string | null; app_role?: string | null; email?: string | null }): Capacita {
  return {
    gestione: canGovernProjects(p),
    direzione: isSuperAdminRaw(p.email, p.app_role) || isAdminRole(p.app_role),
    sola_lettura: p.app_role === 'viewer',
    sperimentale: isSuperAdminRaw(p.email, p.app_role),
  }
}
/** a chi si dà lavoro social: gli account «solo Social», e gli interni con «social» nella qualifica */
export const isRisorsaSocial = (p: { role?: string | null; app_role?: string | null; job_title?: string | null }) =>
  p.app_role !== 'viewer' && (isSocialOnly(p.app_role)
    || ((INTERNAL_COARSE_ROLES as readonly string[]).includes(p.role ?? '') && /social/i.test(p.job_title ?? '')))
export const puoVedere = (c: Capacita, io: string, smm: string | null | undefined) => c.gestione || smm === io
export const puoConsegnare = (c: Capacita, io: string, smm: string | null | undefined) => !c.sola_lettura && puoVedere(c, io, smm)

export type Azione = 'brainstorming' | 'invia' | 'modifiche' | 'approva' | 'invio_cliente' | 'approva_cliente' | 'pubblica'

/** che cosa si può fare adesso su un PED, per chi guarda */
export function azioniDisponibili(stato: PedStato, c: Capacita, assegnata: boolean): Azione[] {
  if (c.sola_lettura || stato === 'da_caricare') return []
  if (stato === 'brainstorming') return c.gestione ? ['brainstorming'] : []
  const out: Azione[] = []
  if (stato === 'bozza' && (assegnata || c.gestione)) out.push('invia')
  if (!c.gestione) return out
  if (stato === 'in_revisione') out.push('approva')
  if (stato === 'approvato') out.push('invio_cliente')
  if (stato === 'cliente') out.push('approva_cliente')
  if (stato === 'approvato_cliente') out.push('pubblica')
  if (stato !== 'modifiche' && stato !== 'pubblicato') out.push('modifiche')
  return out
}

export const CAMPI_BRIEF = [
  ['contesto', 'Contesto'], ['obiettivo', 'Obiettivo'], ['pubblico', 'Pubblico'], ['messaggio', 'Messaggio'], ['prove', 'Prove'],
  ['cta', 'Invito all’azione'], ['tono', 'Tono'], ['format', 'Format'],
] as const
export type Brief = Partial<Record<typeof CAMPI_BRIEF[number][0], string>>
const OBBLIGATORI = ['obiettivo', 'pubblico', 'messaggio', 'prove', 'cta'] as const
export const briefMancante = (b: Brief) => OBBLIGATORI.filter(k => (b[k] ?? '').trim().length <= 8)
  .map(k => CAMPI_BRIEF.find(c => c[0] === k)![1])

/** il brand di un progetto social: l'ultima parte del nome, quando ne dice una */
export function nomeBrand(progetto: string, cliente: string): string {
  const coda = progetto.split('·').map(s => s.trim()).pop() ?? ''
  const nome = !coda || /social media/i.test(coda) ? progetto.split('·')[0].trim() : coda
  return (nome || cliente).replace(/\s*\([^)]*\)\s*$/, '')
}
