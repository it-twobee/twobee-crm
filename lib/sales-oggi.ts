/**
 * §505 — la giornata di chi vende: cosa fare adesso e cosa si è mosso.
 * Pura: la pagina legge le righe (già ristrette a ciò che chi guarda può
 * vedere) e questa le ordina in code.
 *
 * Un lead sta in **una coda sola**, la prima che lo riguarda: un follow-up
 * preso con una persona viene prima del flusso, il flusso prima del «fermo».
 *
 * Gate: `npx tsx lib/sales-flusso.check.ts`.
 */
import { inFlusso, statoFlusso, PASSI, type Passo, type VoceFlusso } from './sales-flusso'
import { ruoloDi, type Fase } from './sales-stages'
import { salesToday } from './sales'

export type LeadOggi = {
  id: string
  company_name: string | null
  contact_name: string | null
  contact_phone: string | null
  stage: string | null
  created_at: string | null
  last_interaction_at: string | null
  next_followup_at: string | null
}

export const FERMO_DOPO_GIORNI = 7

export function codeOggi(fasi: Fase[], lead: LeadOggi[], voci: Map<string, VoceFlusso[]>, adesso: Date) {
  const oggi = salesToday(adesso)
  const limite = adesso.getTime() - FERMO_DOPO_GIORNI * 86_400_000
  const followup: LeadOggi[] = []
  const flusso = Object.fromEntries(PASSI.map(p => [p, [] as LeadOggi[]])) as Record<Passo, LeadOggi[]>
  const fermi: LeadOggi[] = []

  for (const l of lead) {
    const ruolo = ruoloDi(fasi, l.stage)
    if (ruolo === 'vinto' || ruolo === 'perso') continue
    if (l.next_followup_at && salesToday(new Date(l.next_followup_at)) <= oggi) { followup.push(l); continue }
    if (inFlusso(ruolo, l.created_at)) {
      const { prossimo } = statoFlusso(voci.get(l.id) ?? [])
      if (prossimo) { flusso[prossimo].push(l); continue }
    }
    // sospesi e lead con un appuntamento futuro non sono «fermi»: qualcuno ha già deciso quando
    if (ruolo === 'sospeso' || l.next_followup_at) continue
    const ultimo = Date.parse(l.last_interaction_at ?? l.created_at ?? '')
    if (Number.isFinite(ultimo) && ultimo < limite) fermi.push(l)
  }

  followup.sort((a, b) => a.next_followup_at!.localeCompare(b.next_followup_at!))
  // i più recenti in cima: un lead appena arrivato si chiama subito
  for (const p of PASSI) flusso[p].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
  fermi.sort((a, b) => (a.last_interaction_at ?? a.created_at ?? '').localeCompare(b.last_interaction_at ?? b.created_at ?? ''))
  return { followup, flusso, fermi }
}
