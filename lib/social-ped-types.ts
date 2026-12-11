import type { Brief, Capacita, PedStato } from './social-ped'
import type { PassoSalvato } from './social-ciclo'
import type { Modifica } from './social-calendario'

export type Persona = { id: string; nome: string }
export type Brand = { id: string; nome: string; stato: string }
export type ClienteSocial = { id: string; nome: string; interno: boolean; smm: string | null; brand: Brand[] }
export type Versione = {
  id: string; ped_id: string; number: number; kind: 'pdf' | 'canva'; canva_url: string | null; file_name: string | null
  size: number | null; brands: string[]; notes: string; author_id: string | null; created_at: string
  /** §516 — il file è stato tolto perché superato */
  removed_at?: string | null
}
export type Feedback = {
  id: string; ped_id: string; version: number; post_number: string; post_title: string; body: string
  status: 'aperto' | 'in_carico' | 'risolto' | 'rigettato' | 'chiuso'; reply: string | null; replied_by: string | null; replied_at: string | null
  created_by: string | null; created_at: string
}
export type Evento = { id: string; ped_id: string; version: number; kind: string; note: string | null; actor_id: string | null; created_at: string }
export type Ped = { id: string; client_id: string; period: string; due_date: string | null; status: PedStato; current_version: number; versioni: Versione[]; eventi: Evento[] }
export type BriefVersione = { project_id: string; version: number; fields: Brief; author_id: string | null; created_at: string; approved_by: string | null; approved_at: string | null }
export type Segnale = { id: string; project_id: string; text: string; source: string; author_id: string | null; created_at: string; verified_by: string | null; verified_at: string | null }
export type Passaggio = { id: string; period: string; day: string; title: string; detail: string; owner: string }
export type CambioSmm = { id: string; client_id: string; from_id: string | null; to_id: string | null; changed_by: string | null; changed_at: string }
export type TaskLavoro = {
  id: string; title: string; status: string; due_date: string | null; project_id: string | null; milestone_id: string | null
  assignee_id: string | null; assegnatari: string[]; client_id: string | null
  /** di un progetto social; le altre sono «altre mie task» */
  social: boolean
}
export type MilestoneLavoro = { id: string; project_id: string; title: string; status: string; due_date: string | null; owner_id: string | null; approval_required: boolean; milestone_type?: string }
export type Lavori = {
  progetti: { id: string; client_id: string; nome: string; cliente: string }[]
  milestone: MilestoneLavoro[]
  task: TaskLavoro[]
  /** nomi dei clienti e dei progetti delle proprie task fuori dai progetti assegnati */
  contesti: Record<string, string>
}

export type Reference = { id: string; project_id: string; url: string; title: string; note: string; author_id: string | null; created_at: string }
export type RichiestaAdv = {
  id: string; client_id: string; period: string; hook: string; promo: string; cta: string; note: string; due_date: string | null
  status: 'richiesta' | 'in_lavorazione' | 'consegnata' | 'annullata'; requested_by: string | null; created_at: string
}
/** §515 — reference, ciclo del mese e ADV; `null` finché la migration non c'è */
export type Ciclo = {
  reference: Reference[]
  periodi: { client_id: string; period: string; start_date: string | null; end_date: string | null }[]
  passi: (PassoSalvato & { client_id: string; period: string })[]
  adv: RichiestaAdv[]
}

export type DatiSocial = {
  io: Persona
  capacita: Capacita
  oggi: string
  clienti: ClienteSocial[]
  ped: Ped[]
  brief: BriefVersione[]
  segnali: Segnale[]
  passaggi: Passaggio[]
  cambi: CambioSmm[]
  /** chi si può assegnare */
  team: Persona[]
  /** id → nome, anche di chi non è più nel team: lo storico resta leggibile */
  nomi: Record<string, string>
  archivio: number
  /** §514 — progetti social, milestone e task del proprio perimetro */
  lavori: Lavori
  ciclo: Ciclo | null
  /** §516 — feedback a punti e modifiche al calendario; `null` senza la migration */
  flusso: { feedback: Feedback[]; calendario: Modifica[] } | null
  /** §509 — account «solo Social» e inviti aperti; `null` a chi non li governa */
  accessi: {
    persone: { id: string; nome: string; email: string; attiva: boolean }[]
    inviti: { id: string; email: string; token: string; expires_at: string }[]
  } | null
}
