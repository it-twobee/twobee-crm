import { isExternalResource } from '@/lib/permissions'
import type { Priority, Visibility, ProjectArea } from '@/lib/types/database'

export type Person = { id: string; full_name: string; app_role: string | null; avatar_url?: string | null }
export type ClientOpt = { id: string; name: string }

/** Cliente scelto allo step 1: un'anagrafica oppure progetto interno. */
export type ClientChoice = { kind: 'client'; id: string; name: string } | { kind: 'internal' }

/**
 * Il modello intermedio del wizard. Tabelle e `create_project_from_template`
 * reggono descrizione, priorità e consegnabile: se non passano da
 * qui, un template ricco arriva al progetto ridotto a un elenco di titoli.
 *
 * `rel_days` = giorni dall'avvio progetto. Lo portiamo dietro dal template così
 * spostare la data di inizio ricalcola l'intero piano invece di lasciare date
 * ferme a un avvio che non esiste più.
 */
export type WTask = {
  key: string; title: string; assignee_id: string | null
  due_date: string | null; visibility: Visibility
  description: string | null; priority: Priority
  owner_role: string | null; rel_days: number | null
}
export type WMilestone = {
  key: string; title: string; milestone_type: 'delivery' | 'system'
  due_date: string | null; owner_id: string | null; visibility: Visibility
  description: string | null; deliverable: string | null
  owner_role: string | null; rel_days: number | null
  tasks: WTask[]
}
export type WRecurring = {
  key: string; title: string; frequency: string; owner_role: string | null
  owner_id: string | null; priority: Priority; visibility: Visibility
  description: string | null
}
export type WWorkstream = {
  key: string; name: string; workstream_type: 'project' | 'recurring'
  owner_id: string | null; visibility: Visibility; description: string | null
  milestones: WMilestone[]; recurring: WRecurring[]
  collapsed?: boolean
  /**
   * §393 — le date **sue**, quando non sono quelle del progetto. Una corsia
   * di ricorrenza commerciale vive fra l'inizio del lavoro e il giorno
   * dell'evento: prendere le date del progetto le farebbe durare un anno, e
   * il Black Friday in Gantt coprirebbe tutto.
   */
  start_date?: string | null
  end_date?: string | null
}

/** Costruttori: i default stanno in un posto solo, non sparsi in ogni «Aggiungi». */
export const newTask = (title: string, visibility: Visibility): WTask => ({
  key: nk(), title, assignee_id: null, due_date: null, visibility,
  description: null, priority: 'media', owner_role: null, rel_days: null,
})
export const newMilestone = (title: string, visibility: Visibility, ownerId: string | null): WMilestone => ({
  key: nk(), title, milestone_type: 'delivery', due_date: null, owner_id: ownerId, visibility,
  description: null, deliverable: null, owner_role: null, rel_days: null, tasks: [],
})
export const newRecurring = (title: string, visibility: Visibility, ownerId: string | null): WRecurring => ({
  key: nk(), title, frequency: 'weekly', owner_role: null, owner_id: ownerId,
  priority: 'media', visibility, description: null,
})
export const newWorkstream = (name: string, ownerId: string | null): WWorkstream => ({
  key: nk(), name, workstream_type: 'project', owner_id: ownerId, visibility: 'internal',
  description: null, milestones: [], recurring: [],
})

const isoPlus = (start: string, days: number) =>
  new Date(new Date(start + 'T00:00:00').getTime() + days * 86400000).toISOString().slice(0, 10)

/** Ridatta le righe che hanno un'ancora relativa. Le date messe a mano non si toccano. */
export function applyRelativeDates(structure: WWorkstream[], start: string): WWorkstream[] {
  if (!start) return structure
  return structure.map(w => ({
    ...w,
    milestones: w.milestones.map(m => ({
      ...m,
      due_date: m.rel_days === null ? m.due_date : isoPlus(start, m.rel_days),
      tasks: m.tasks.map(t => ({
        ...t,
        due_date: t.rel_days === null ? t.due_date : isoPlus(start, t.rel_days),
      })),
    })),
  }))
}

/**
 * §400 — una corsia scelta allo step 3, fra quelle che il servizio ha di
 * solito. Non è un servizio: non entra nel nome del progetto né nel suo
 * `service_type`, diventa solo una riga dell'albero.
 */
export type CorsiaScelta = {
  key: string
  nome: string
  tipo: 'project' | 'recurring'
  /** §402 — il nodo del modello da cui arriva, con dentro tappe e task */
  nodeId?: string
}

/**
 * §404 — una ricorrenza commerciale scelta al passo 3. Porta **due date**: il
 * giorno dell'evento e da quando si comincia, che è la data meno l'anticipo.
 * La corsia vive fra le due e non per tutto il progetto, o il Black Friday in
 * Gantt coprirebbe l'anno (§393).
 */
export type EventoScelto = {
  key: string
  nome: string
  dal: string | null
  al: string | null
  descrizione: string | null
}

/** Workstream selezionato allo step 3: voce di catalogo o creato su misura. */
export type WsPick = {
  key: string
  label: string
  service_type: string
  service_subtype: string | null
  custom: boolean
}

export const AREAS: { key: ProjectArea; label: string; hint: string }[] = [
  { key: 'marketing', label: 'Marketing', hint: 'Branding · Social · Audit · Design · Eventi' },
  { key: 'growth', label: 'Growth', hint: 'Lead Generation · SaaS · E-commerce' },
  { key: 'digital', label: 'Digital', hint: 'AI Project · Digitalizzazione' },
]

/**
 * §404 — sette passi, otto con l'economics. Il passo «Template» non c'è più:
 * era la stessa domanda del passo 3 fatta tre schermate dopo, e sceglierlo lì
 * buttava via quello che avevi composto. Il modello si sceglie dove si sceglie
 * il servizio, e la Struttura è dove si guarda cosa ne è uscito.
 *
 * Gli step si richiamano **per chiave**, mai per indice: `goTo(6)` sparso nella
 * Conferma puntava al passo sbagliato al primo riordino, e in silenzio.
 */
/* §529 — quattro passaggi: Identità (cliente, titolo, area, tipologia, responsabile),
   Modalità (una tantum o continuativo, avvio e termine), Piano (milestone,
   attività, date e assegnazioni), Riepilogo (controlli, bozza o attivazione).
   L'economia non sta più fra i passi: è un riquadro facoltativo del riepilogo,
   perché compilarla non deve impedire di creare un progetto operativo. */
export const STEPS = [
  { key: 'identita', label: 'Identità', hint: 'Cliente, titolo, area, tipologia' },
  { key: 'modalita', label: 'Modalità', hint: 'Una tantum o continuativo, date' },
  { key: 'piano', label: 'Piano', hint: 'Milestone, attività, assegnazioni' },
  { key: 'riepilogo', label: 'Riepilogo', hint: 'Controlli e attivazione' },
] as const

/** i punti del wizard a cui il riepilogo rimanda: restano i nomi di prima, e portano al passaggio che li contiene */
export type StepKey = 'cliente' | 'area' | 'workstream' | 'info' | 'team' | 'struttura' | 'economics' | 'conferma'
export const FASE_DI: Record<StepKey, (typeof STEPS)[number]['key']> = {
  cliente: 'identita', area: 'identita', workstream: 'identita', info: 'modalita',
  team: 'piano', struttura: 'piano', economics: 'riepilogo', conferma: 'riepilogo',
}

export const FREQUENCIES = ['daily', 'weekly', 'biweekly', 'monthly', 'quarterly'] as const
export const FREQ_LABEL: Record<string, string> = {
  daily: 'Ogni giorno', weekly: 'Ogni settimana', biweekly: 'Ogni 2 settimane',
  monthly: 'Ogni mese', quarterly: 'Ogni trimestre', custom: 'Personalizzata',
}

/** i gruppi di ruolo vivono in lib/permissions.ts: qui si legge, non si riscrive */
export const isExternal = (p: Person) => !p.app_role || isExternalResource(p.app_role)

let _k = 0
export const nk = () => `k${_k++}`

/**
 * §346 — chi riceverà le occorrenze: la riga, poi il workstream, poi il PM.
 *
 * Il motore copia `owner_id` del template in `assignee_id` della task, e senza
 * responsabile **non genera**: la regola resta ferma, che è come stavano tutte
 * quelle trovate in archivio. La catena sta qui perché la chiedono in tre — la
 * select che la mostra, il payload che la scrive e il controllo finale che
 * conta quante restano scoperte — e tre risposte diverse alla stessa domanda
 * sono il modo di far comparire un nome che nessuno aveva visto.
 */
export const recOwner = (r: WRecurring, w: WWorkstream, managerId: string | null) =>
  r.owner_id ?? w.owner_id ?? managerId ?? null

export function countTree(structure: WWorkstream[], managerId: string | null = null) {
  let ms = 0, tk = 0, rc = 0, rcOwned = 0, dated = 0, assigned = 0
  structure.forEach(w => {
    ms += w.milestones.length
    rc += w.recurring.length
    w.recurring.forEach(r => { if (recOwner(r, w, managerId)) rcOwned++ })
    w.milestones.forEach(m => {
      if (m.due_date) dated++
      tk += m.tasks.length
      m.tasks.forEach(t => { if (t.assignee_id) assigned++ })
    })
  })
  return { ws: structure.length, ms, tk, rc, rcOwned, dated, assigned }
}

export const PRIORITIES: Priority[] = ['alta', 'media', 'bassa']
export type { Priority, Visibility, ProjectArea }
