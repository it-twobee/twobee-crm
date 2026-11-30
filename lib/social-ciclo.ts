/**
 * §515 — il ciclo del mese di un cliente: periodo «dal… al…», i passaggi
 * Script → Shooting → PED → Pubblicazione (uguali per tutti) e le richieste di
 * video ADV. Le conferme del cliente le registriamo noi.
 *
 * Il passaggio **PED non si scrive**: discende dallo stato del PED, o ci
 * sarebbero due risposte a «il cliente l'ha approvato?».
 *
 * Gate: `npx tsx lib/social-ciclo.check.ts`.
 */
import type { PedStato } from './social-ped'

export const PASSI_CICLO = ['script', 'shooting', 'ped', 'pubblicazione'] as const
export type PassoCiclo = typeof PASSI_CICLO[number]
export const NOME_PASSO: Record<PassoCiclo, string> = { script: 'Script', shooting: 'Shooting', ped: 'PED', pubblicazione: 'Pubblicazione' }
export const STATI_PASSO = ['da_fare', 'attesa', 'confermato'] as const
export type StatoPasso = typeof STATI_PASSO[number] | 'in_corso'
export const NOME_STATO_PASSO: Record<StatoPasso, string> = { da_fare: 'Da fare', in_corso: 'In corso', attesa: 'Attesa cliente', confermato: 'Confermato' }
/** la pubblicazione non aspetta una conferma: si avvia e basta */
export const nomeStato = (p: PassoCiclo, s: StatoPasso) => p === 'pubblicazione' && s === 'confermato' ? 'Avviata' : NOME_STATO_PASSO[s]
export const statiDi = (p: PassoCiclo) => p === 'pubblicazione' ? (['da_fare', 'confermato'] as const) : STATI_PASSO

/** dopo quanti giorni un'attesa si segnala come ferma */
export const ATTESA_FERMA_GIORNI = 3

export type Passo = { passo: PassoCiclo; stato: StatoPasso; data: string | null; nota: string; attesaDal: string | null }
export type PassoSalvato = { step: string; status: string; day: string | null; note: string; waiting_since: string | null }
export type PedDelMese = { status: PedStato; eventi: { kind: string; created_at: string }[]; due_date: string | null } | null

export function passiDelCiclo(salvati: PassoSalvato[], ped: PedDelMese): Passo[] {
  return PASSI_CICLO.map(passo => {
    if (passo === 'ped') {
      const stato: StatoPasso = !ped || ped.status === 'da_caricare' ? 'da_fare'
        : ped.status === 'cliente' ? 'attesa' : ped.status === 'approvato_cliente' ? 'confermato' : 'in_corso'
      const invio = ped?.eventi.filter(e => e.kind === 'invio_cliente').at(-1)?.created_at ?? null
      return { passo, stato, data: ped?.due_date ?? null, nota: '', attesaDal: stato === 'attesa' ? invio : null }
    }
    const s = salvati.find(x => x.step === passo)
    const stato = (s?.status ?? 'da_fare') as StatoPasso
    return { passo, stato, data: s?.day ?? null, nota: s?.note ?? '', attesaDal: stato === 'attesa' ? s?.waiting_since ?? null : null }
  })
}

export const giorniDiAttesa = (dal: string | null, adesso: number) =>
  dal && Number.isFinite(Date.parse(dal)) ? Math.max(0, Math.floor((adesso - Date.parse(dal)) / 86_400_000)) : null

/** il primo passaggio non confermato: è lì che si è */
export const dovSiamo = (passi: Passo[]) => passi.find(p => p.stato !== 'confermato') ?? null

export function periodoValido(dal: string | null, al: string | null): string | null {
  if (!dal !== !al) return 'Indica sia l’inizio sia la fine'
  if (dal && al && al < dal) return 'La fine viene dopo l’inizio'
  if (dal && al && (Date.parse(al) - Date.parse(dal)) / 86_400_000 > 92) return 'Un ciclo dura al massimo tre mesi'
  return null
}
export const meseIntero = (mese: string) => {
  const [a, m] = mese.split('-').map(Number)
  return { dal: `${mese}-01`, al: new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10) }
}

export const STATI_ADV = ['richiesta', 'in_lavorazione', 'consegnata', 'annullata'] as const
export const NOME_ADV: Record<typeof STATI_ADV[number], string> = { richiesta: 'Richiesta', in_lavorazione: 'In lavorazione', consegnata: 'Consegnata', annullata: 'Annullata' }
export type BriefAdv = { hook: string; promo: string; cta: string }
/** le tre cose senza cui chi va a girare non sa che cosa girare */
export function mancaAdv(b: BriefAdv): string[] {
  return ([['hook', 'Hook'], ['promo', 'Idea promo'], ['cta', 'CTA']] as const).filter(([k]) => (b[k] ?? '').trim().length < 3).map(([, n]) => n)
}

/** una reference è un link che si apre: solo http(s), senza credenziali */
export function linkReference(v: unknown): string {
  let u: URL
  try { u = new URL(String(v ?? '').trim()) } catch { throw new Error('Incolla un link completo, che inizia con https://') }
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || u.href.length > 2000) throw new Error('Incolla un link completo, che inizia con https://')
  return u.href
}
export const sitoDi = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url } }
