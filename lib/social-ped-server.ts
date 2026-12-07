import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { INTERNAL_COARSE_ROLES, isSocialOnly } from '@/lib/permissions'
import { SOCIAL_SERVICE_TYPE } from '@/lib/social'
import { oggiLocale } from '@/lib/calendario-lavorativo'
import { capacitaDi, isRisorsaSocial, nomeBrand, puoVedere, type Capacita } from './social-ped'
import { caricaLavori } from './social-lavori-server'
import type { DatiSocial, Evento, Ped, Versione } from './social-ped-types'

/* §508 — la porta di Social. Le tabelle sono chiuse al browser: si legge col
   service role **dopo** aver stabilito chi è, e si taglia il perimetro qui, sul
   server. Ruolo e assegnazione si rileggono a ogni richiesta. */

export type ChiSocial = { userId: string; nome: string; capacita: Capacita; soloSocial: boolean }

export async function chiSocial(): Promise<ChiSocial | null> {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return null
  const { data: p, error } = await sb.from('profiles').select('full_name, email, role, app_role, is_active').eq('id', user.id).single()
  if (error || !p || p.is_active === false || !((INTERNAL_COARSE_ROLES as readonly string[]).includes(p.role) || isSocialOnly(p.app_role))) return null
  return { userId: user.id, nome: p.full_name ?? 'Senza nome', capacita: capacitaDi(p), soloSocial: isSocialOnly(p.app_role) }
}

export async function requireSocial() {
  const chi = await chiSocial()
  if (!chi) throw new Error('Accesso a Social non consentito')
  return chi
}

export async function requireSocialGestione() {
  const chi = await requireSocial()
  if (!chi.capacita.gestione || chi.capacita.sola_lettura) throw new Error('Riservato ad admin e manager')
  return chi
}

/** §509 — aprire il gestionale a un indirizzo di fuori: super admin, founder, admin */
export async function requireSocialDirezione() {
  const chi = await requireSocial()
  if (!chi.capacita.direzione) throw new Error('Gli accessi li gestiscono gli admin')
  return chi
}

/** §516 — ciò che è ancora in prova lo usa solo il super admin */
export async function requireSocialSperimentale() {
  const chi = await requireSocial()
  if (!chi.capacita.sperimentale) throw new Error('Riservato: sezione sperimentale')
  return chi
}

/** l'SMM del cliente, letta adesso; `undefined` se la tabella non c'è */
export async function smmDi(clientId: string): Promise<string | null> {
  const { data, error } = await createAdminClient().from('social_assignments').select('smm_id').eq('client_id', clientId).maybeSingle()
  if (error) throw new Error('Assegnazione non leggibile')
  return (data?.smm_id as string | null) ?? null
}

export async function requireCliente(clientId: string) {
  const chi = await requireSocial()
  if (!puoVedere(chi.capacita, chi.userId, await smmDi(clientId))) throw new Error('Il cliente non è assegnato a te')
  return chi
}

export async function requireBrand(projectId: string) {
  const { data } = await createAdminClient().from('projects').select('client_id')
    .eq('id', projectId).eq('service_type', SOCIAL_SERVICE_TYPE).is('deleted_at', null).maybeSingle()
  if (!data) throw new Error('Brand non disponibile')
  return requireCliente(data.client_id as string)
}

const PAGINA = 1000
const SENZA_SCHEMA = ['42P01', 'PGRST205', '42703', 'PGRST204']

/** tutte le righe, a pagine: un elenco tagliato a mille farebbe sparire consegne in silenzio */
async function tutte<T>(tabella: string, colonne: string, ordine: string[], filtro?: { colonna: string; valori: string[] }): Promise<T[]> {
  if (filtro && !filtro.valori.length) return []
  const db = createAdminClient()
  const out: T[] = []
  for (let da = 0; ; da += PAGINA) {
    let q = db.from(tabella).select(colonne)
    if (filtro) q = q.in(filtro.colonna, filtro.valori)
    for (const o of ordine) q = q.order(o)
    const { data, error } = await q.range(da, da + PAGINA - 1)
    if (error) throw Object.assign(new Error(`${tabella}: ${error.message}`), { code: error.code })
    out.push(...((data ?? []) as unknown as T[]))
    if ((data ?? []).length < PAGINA) return out
  }
}

/** §515 — in disparte: finché manca la sua migration, il resto di Social vive */
async function caricaCiclo(clienti: string[], brand: string[]): Promise<DatiSocial['ciclo']> {
  try {
    const [reference, periodi, passi, adv] = await Promise.all([
      tutte<NonNullable<DatiSocial['ciclo']>['reference'][number]>('social_references', 'id, project_id, url, title, note, author_id, created_at', ['created_at', 'id'], { colonna: 'project_id', valori: brand }),
      tutte<NonNullable<DatiSocial['ciclo']>['periodi'][number]>('social_cycles', 'client_id, period, start_date, end_date', ['client_id', 'period'], { colonna: 'client_id', valori: clienti }),
      tutte<NonNullable<DatiSocial['ciclo']>['passi'][number]>('social_cycle_checks', 'client_id, period, step, status, day, note, waiting_since', ['client_id', 'period', 'step'], { colonna: 'client_id', valori: clienti }),
      tutte<NonNullable<DatiSocial['ciclo']>['adv'][number]>('social_adv', 'id, client_id, period, hook, promo, cta, note, due_date, status, requested_by, created_at', ['created_at', 'id'], { colonna: 'client_id', valori: clienti }),
    ])
    const mese = <T extends { period: string }>(r: T[]) => r.map(x => ({ ...x, period: x.period.slice(0, 7) }))
    return { reference, periodi: mese(periodi), passi: mese(passi), adv: mese(adv) }
  } catch (e) {
    if (SENZA_SCHEMA.includes((e as { code?: string }).code ?? '')) return null
    throw e
  }
}

/** §516 — in disparte come il ciclo: senza la migration il resto vive */
async function caricaFlusso(chi: ChiSocial, ped: string[]): Promise<DatiSocial['flusso']> {
  try {
    const [feedback, calendario] = await Promise.all([
      tutte<NonNullable<DatiSocial['flusso']>['feedback'][number]>('social_ped_feedback', 'id, ped_id, version, post_number, post_title, body, status, reply, replied_by, replied_at, created_by, created_at', ['created_at', 'id'], { colonna: 'ped_id', valori: ped }),
      // il calendario è sperimentale: non esce dal server per chi non lo vede
      chi.capacita.sperimentale ? tutte<NonNullable<DatiSocial['flusso']>['calendario'][number]>('social_calendar', 'period, kind, subject_id, day, done, note', ['period', 'kind', 'subject_id']) : Promise.resolve([]),
    ])
    return { feedback, calendario: calendario.map(c => ({ ...c, period: c.period.slice(0, 7) })) }
  } catch (e) {
    if (SENZA_SCHEMA.includes((e as { code?: string }).code ?? '')) return null
    throw e
  }
}

export type EsitoSocial = { ok: true; dati: DatiSocial } | { ok: false; errore: string; daAttivare: boolean }

export async function caricaSocial(chi: ChiSocial, soloCliente?: string): Promise<EsitoSocial> {
  try {
    const progetti = await tutte<{ id: string; client_id: string; name: string; status: string }>(
      'projects', 'id, client_id, name, status, service_type, deleted_at', ['name'], { colonna: 'service_type', valori: [SOCIAL_SERVICE_TYPE] })
      .then(r => (r as unknown as { id: string; client_id: string; name: string; status: string; deleted_at: string | null }[])
        .filter(p => !p.deleted_at && p.status === 'active' && p.client_id))
    const assegnazioni = await tutte<{ client_id: string; smm_id: string | null }>('social_assignments', 'client_id, smm_id', ['client_id'])
    const smm = new Map(assegnazioni.map(a => [a.client_id, a.smm_id]))
    const testate = await tutte<Omit<Ped, 'versioni' | 'eventi'>>('social_peds', 'id, client_id, period, due_date, status, current_version', ['period', 'id'])
    // il perimetro: i soli clienti con un progetto social media attivo. Senza, non compaiono
    const ids = Array.from(new Set(progetti.map(p => p.client_id)))
      .filter(id => (!soloCliente || id === soloCliente) && puoVedere(chi.capacita, chi.userId, smm.get(id)))
    const visibili = new Set(ids)
    const miei = testate.filter(p => visibili.has(p.client_id))
    const mieiProgetti = progetti.filter(p => visibili.has(p.client_id))
    const idPed = miei.map(p => p.id)
    const idBrand = mieiProgetti.map(p => p.id)
    const db = createAdminClient()

    const [anagrafiche, versioni, eventi, brief, segnali, passaggi, cambi, profili, archivio] = await Promise.all([
      // solo i nomi: niente economics nel payload (§211)
      tutte<{ id: string; company_name: string; display_name: string | null; is_internal: boolean | null }>(
        'clients', 'id, company_name, display_name, is_internal', ['company_name'], { colonna: 'id', valori: ids }),
      tutte<Versione>('social_ped_versions', '*', ['ped_id', 'number'], { colonna: 'ped_id', valori: idPed })
        // la chiave dello storage e l'impronta non escono dal server
        .then(r => r.map(({ storage_key: _k, sha256: _s, idempotency_key: _i, ...v }: Versione & { storage_key?: string; sha256?: string; idempotency_key?: string }) => v as Versione)),
      tutte<Evento>('social_ped_events', 'id, ped_id, version, kind, note, actor_id, created_at', ['created_at', 'id'], { colonna: 'ped_id', valori: idPed }),
      tutte<DatiSocial['brief'][number]>('social_briefs', 'project_id, version, fields, author_id, created_at, approved_by, approved_at', ['project_id', 'version'], { colonna: 'project_id', valori: idBrand }),
      tutte<DatiSocial['segnali'][number]>('social_signals', 'id, project_id, text, source, author_id, created_at, verified_by, verified_at', ['created_at'], { colonna: 'project_id', valori: idBrand }),
      tutte<DatiSocial['passaggi'][number]>('social_cycle_steps', 'id, period, day, title, detail, owner', ['day', 'id']),
      tutte<DatiSocial['cambi'][number]>('social_assignment_history', 'id, client_id, from_id, to_id, changed_by, changed_at', ['changed_at'], { colonna: 'client_id', valori: ids }),
      db.from('profiles').select('id, full_name, email, role, app_role, job_title, is_active').or(`role.in.(${INTERNAL_COARSE_ROLES.join(',')}),app_role.eq.smm`).order('full_name'),
      idBrand.length ? db.from('social_contents').select('id', { count: 'exact', head: true }).in('project_id', idBrand) : Promise.resolve({ count: 0 }),
    ])
    if (profili.error) throw new Error(profili.error.message)
    const persone = (profili.data ?? []) as { id: string; full_name: string | null; email: string | null; role: string | null; app_role: string | null; job_title: string | null; is_active: boolean | null }[]
    // l'elenco di chi può ricevere clienti e task social: le sole risorse Social
    const team = persone.filter(p => p.is_active !== false && isRisorsaSocial(p))
      .map(p => ({ id: p.id, nome: `${p.full_name ?? 'Senza nome'}${isSocialOnly(p.app_role) ? ' (solo Social)' : ''}` }))
    // §509 — gli accessi «solo Social» li governa chi invita: la direzione
    const accessi = chi.capacita.direzione ? {
      persone: persone.filter(p => isSocialOnly(p.app_role)).map(p => ({ id: p.id, nome: p.full_name ?? 'Senza nome', email: p.email ?? '', attiva: p.is_active !== false })),
      inviti: ((await db.from('invitations').select('id, email, token, expires_at').eq('app_role', 'smm').is('accepted_at', null)
        .order('created_at', { ascending: false })).data ?? []) as { id: string; email: string; token: string; expires_at: string }[],
    } : null
    const nomi = Object.fromEntries(persone.map(p => [p.id, p.full_name ?? 'Senza nome']))
    const nomeCliente = new Map(anagrafiche.map(c => [c.id, c.display_name || c.company_name]))

    return { ok: true, dati: {
      io: { id: chi.userId, nome: chi.nome }, capacita: chi.capacita, oggi: oggiLocale(),
      clienti: anagrafiche.map(c => {
        const nome = nomeCliente.get(c.id)!
        return { id: c.id, nome, interno: !!c.is_internal, smm: smm.get(c.id) ?? null,
          brand: mieiProgetti.filter(p => p.client_id === c.id).map(p => ({ id: p.id, nome: nomeBrand(p.name, nome), stato: p.status })) }
      }).sort((a, b) => a.nome.localeCompare(b.nome, 'it')),
      ped: miei.map(p => ({ ...p, period: p.period.slice(0, 7),
        versioni: versioni.filter(v => v.ped_id === p.id), eventi: eventi.filter(e => e.ped_id === p.id) })),
      brief, segnali,
      ciclo: await caricaCiclo(ids, mieiProgetti.map(p => p.id)),
      flusso: await caricaFlusso(chi, idPed),
      lavori: await caricaLavori(chi.userId, mieiProgetti, nomeCliente),
      passaggi: passaggi.map(p => ({ ...p, period: p.period.slice(0, 7) })),
      cambi,
      team, nomi, accessi, archivio: chi.soloSocial ? 0 : archivio.count ?? 0,
    } }
  } catch (e) {
    const codice = (e as { code?: string }).code ?? ''
    console.error('Social', codice, (e as Error).message)
    return SENZA_SCHEMA.includes(codice)
      ? { ok: false, daAttivare: true, errore: 'Social è da attivare: manca la migration sul database.' }
      : { ok: false, daAttivare: false, errore: 'Social non si legge in questo momento. Riprova.' }
  }
}
