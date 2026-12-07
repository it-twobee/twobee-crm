'use server'

import { revalidatePath } from 'next/cache'
import { createActorClient } from '@/lib/supabase/admin'
import { requireBrand, requireSocial, requireSocialGestione, requireSocialSperimentale } from '@/lib/social-ped-server'
import { CAMPI_BRIEF, STATI_FEEDBACK, giornoValido, isRisorsaSocial, meseValido, problemiPunti, type Azione, type Brief, type Punto, type StatoFeedback } from '@/lib/social-ped'
import { TAPPE } from '@/lib/social-calendario'
import { isStorageUuid } from '@/lib/storage/access'

/* §508 — le scritture di Social. Il permesso lo controlla l'azione e lo
   ricontrolla il database, che blocca la riga e confronta la versione attesa.
   Il risultato torna come valore: in produzione il testo di un errore lanciato
   da un'azione non arriva al browser, e «ricarica, è cambiato» deve arrivare. */
export type Esito = { ok: true } | { ok: false; errore: string }

async function prova(fn: () => Promise<{ error: { code?: string; message: string } | null } | void>): Promise<Esito> {
  try {
    const r = await fn()
    if (r?.error) {
      if (r.error.code === 'P0001') return { ok: false, errore: r.error.message }
      console.error('Social', r.error.code, r.error.message)
      return { ok: false, errore: 'Operazione non riuscita. Niente è stato cambiato: riprova.' }
    }
    revalidatePath('/social')
    revalidatePath('/workspace/social')
    return { ok: true }
  } catch (e) { return { ok: false, errore: (e as Error).message } }
}

function uuid(v: unknown): string {
  if (!isStorageUuid(v)) throw new Error('Richiesta non valida')
  return v as string
}
const mese = (m: unknown) => { if (!meseValido(m)) throw new Error('Seleziona un mese valido'); return `${m}-01` }
const testo = (v: unknown, max: number, nome: string) => {
  const t = typeof v === 'string' ? v.trim() : ''
  if (t.length > max) throw new Error(`${nome}: al massimo ${max} caratteri`)
  return t
}

export type CambioAssegnazione = { clientId: string; smmId: string | null; attuale: string | null }

/**
 * §511 — più assegnazioni in un salvataggio. Ognuna è atomica per conto suo e
 * confronta chi c'era prima: una riga cambiata nel frattempo si ferma e si
 * dice quale, le altre si salvano.
 */
export async function assegnaClienti(cambi: CambioAssegnazione[]): Promise<{ salvati: string[]; falliti: { clientId: string; errore: string }[] }> {
  const chi = await requireSocialGestione()
  if (!Array.isArray(cambi) || !cambi.length || cambi.length > 200) return { salvati: [], falliti: [] }
  const db = createActorClient(chi.userId)
  const salvati: string[] = []
  const falliti: { clientId: string; errore: string }[] = []
  for (const c of cambi) {
    if (c?.smmId) {
      const { data: p } = await db.from('profiles').select('role, app_role, job_title, is_active').eq('id', uuid(c.smmId)).maybeSingle()
      if (!p || p.is_active === false || !isRisorsaSocial(p)) { falliti.push({ clientId: String(c.clientId ?? ''), errore: 'Si assegna solo a una risorsa Social attiva' }); continue }
    }
    const r = await prova(async () => db.rpc('social_assegna', {
      p_actor: chi.userId, p_client: uuid(c?.clientId), p_smm: c.smmId ? uuid(c.smmId) : null, p_attuale: c.attuale ? uuid(c.attuale) : null,
    }))
    if (r.ok) salvati.push(c.clientId); else falliti.push({ clientId: String(c?.clientId ?? ''), errore: r.errore })
  }
  return { salvati, falliti }
}

export async function chiudiBrainstorming(clientId: string, periodo: string, scadenza: string) {
  return prova(async () => {
    const chi = await requireSocialGestione()
    if (!giornoValido(scadenza)) throw new Error('La scadenza di consegna è obbligatoria')
    return createActorClient(chi.userId).rpc('social_ped_brainstorming', { p_actor: chi.userId, p_client: uuid(clientId), p_period: mese(periodo), p_due: scadenza })
  })
}

export async function chiediModifiche(pedId: string, versioneAttesa: number, punti: Punto[]) {
  return prova(async () => {
    const chi = await requireSocialGestione()
    const puliti = (Array.isArray(punti) ? punti : []).map(p => ({ numero: String(p?.numero ?? '').trim(), titolo: String(p?.titolo ?? '').trim(), testo: String(p?.testo ?? '').trim() }))
    const no = problemiPunti(puliti)
    if (no) throw new Error(no)
    return createActorClient(chi.userId).rpc('social_feedback_chiedi', { p_actor: chi.userId, p_ped: uuid(pedId), p_attesa: versioneAttesa, p_punti: puliti })
  })
}

export async function rispondiFeedback(id: string, stato: StatoFeedback, risposta: string) {
  return prova(async () => {
    const chi = await requireSocial()
    if (chi.capacita.sola_lettura) throw new Error('Accesso in sola lettura')
    if (!(STATI_FEEDBACK as readonly string[]).includes(stato)) throw new Error('Stato non valido')
    const t = testo(risposta, 2000, 'Risposta')
    if (stato === 'rigettato' && t.length < 3) throw new Error('Per rigettare un feedback spiega il motivo')
    return createActorClient(chi.userId).rpc('social_feedback_rispondi', { p_actor: chi.userId, p_id: uuid(id), p_stato: stato, p_risposta: t || null })
  })
}

/* §530 — il rigetto di un feedback non lo chiude: lo decide chi aveva chiesto la modifica */
export async function decidiRigetto(id: string, accetta: boolean) {
  return prova(async () => {
    const chi = await requireSocialGestione()
    return createActorClient(chi.userId).rpc('social_feedback_decidi_rigetto', { p_actor: chi.userId, p_id: uuid(id), p_accetta: accetta === true })
  })
}

export async function salvaTappa(periodo: string, tappa: string, soggetto: string, v: { giorno: string; fatto: boolean; nota: string }) {
  return prova(async () => {
    const chi = await requireSocialSperimentale()
    if (!(TAPPE as readonly string[]).includes(tappa) || !giornoValido(v?.giorno)) throw new Error('Richiesta non valida')
    return createActorClient(chi.userId).from('social_calendar').upsert({
      period: mese(periodo), kind: tappa, subject_id: uuid(soggetto), day: v.giorno, done: v.fatto === true, note: testo(v.nota, 1000, 'Nota'),
      updated_by: chi.userId, updated_at: new Date().toISOString(),
    })
  })
}

export async function decidiPed(pedId: string, azione: Azione, versioneAttesa: number, nota?: string) {
  return prova(async () => {
    const chi = await requireSocial()
    if (!['invia', 'modifiche', 'approva', 'invio_cliente', 'approva_cliente', 'pubblica'].includes(azione)) throw new Error('Azione non prevista')
    if (!Number.isInteger(versioneAttesa)) throw new Error('Richiesta non valida')
    return createActorClient(chi.userId).rpc('social_ped_decidi', {
      p_actor: chi.userId, p_ped: uuid(pedId), p_azione: azione, p_attesa: versioneAttesa, p_nota: testo(nota, 2000, 'Testo') || null,
    })
  })
}

export async function fissaScadenza(clientId: string, periodo: string, scadenza: string) {
  return prova(async () => {
    const chi = await requireSocialGestione()
    if (!giornoValido(scadenza)) throw new Error('Indica una data valida')
    return createActorClient(chi.userId).rpc('social_ped_scadenza', {
      p_actor: chi.userId, p_client: uuid(clientId), p_period: mese(periodo), p_due: scadenza,
    })
  })
}

export async function salvaBrief(projectId: string, versioneAttesa: number, campi: Brief) {
  return prova(async () => {
    const chi = await requireSocialGestione()
    const puliti = Object.fromEntries(CAMPI_BRIEF.map(([k, nome]) => [k, testo(campi?.[k], 4000, nome)]))
    return createActorClient(chi.userId).rpc('social_brief_salva', {
      p_actor: chi.userId, p_project: uuid(projectId), p_attesa: versioneAttesa, p_fields: puliti,
    })
  })
}

export async function approvaBrief(projectId: string, versioneAttesa: number) {
  return prova(async () => {
    const chi = await requireSocial()
    if (!chi.capacita.direzione) throw new Error('La direzione strategica la approvano gli admin')
    return createActorClient(chi.userId).rpc('social_brief_approva', { p_actor: chi.userId, p_project: uuid(projectId), p_attesa: versioneAttesa })
  })
}

export async function aggiungiSegnale(projectId: string, contenuto: string, fonte: string) {
  return prova(async () => {
    const chi = await requireBrand(uuid(projectId))
    if (chi.capacita.sola_lettura) throw new Error('Accesso in sola lettura')
    const t = testo(contenuto, 2000, 'Contributo'), f = testo(fonte, 500, 'Fonte')
    if (!t || !f) throw new Error('Servono il contributo e la sua fonte')
    return createActorClient(chi.userId).from('social_signals').insert({ project_id: projectId, text: t, source: f, author_id: chi.userId })
  })
}

export async function verificaSegnale(id: string) {
  return prova(async () => {
    const chi = await requireSocialGestione()
    return createActorClient(chi.userId).from('social_signals')
      .update({ verified_by: chi.userId, verified_at: new Date().toISOString() }).eq('id', uuid(id)).is('verified_at', null)
  })
}
