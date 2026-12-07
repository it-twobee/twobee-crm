'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin as requireAdmin } from '@/lib/economics-guard'
import { plannedForMonth, isPayrollCenter, type CostItem } from '@/lib/costs'
import { buildSchedule, type ScheduleSpec } from '@/lib/revenue'
import { moveOneShotCostLine, dropCostItemLines } from '@/lib/pl-realign'

/** «2026-08-01» → «agosto 2026»: un messaggio d'errore si legge, non si decodifica. */
const monthName = (iso: string) =>
  new Date(`${iso.slice(0, 7)}-01T00:00:00`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })

const PATH = '/economics/progetti'


function rev() {
  revalidatePath(PATH)
  revalidatePath('/economics')
}

/**
 * L'area «Personale» da qui si legge e non si scrive.
 *
 * Quelle righe le calcola l'organico in `/economics/risorse`: retribuzioni,
 * contributi, TFR, esoneri. Se si potessero correggere anche qui, la stessa
 * persona avrebbe due costi diversi e vincerebbe quello scritto per ultimo.
 * L'interfaccia non mostra i pulsanti; questo controllo serve perché nascondere
 * un pulsante non è una barriera.
 */
async function refusePayrollCenter(centerId: string | null | undefined) {
  if (!centerId) return
  const { data } = await createAdminClient()
    .from('cost_centers').select('name').eq('id', centerId).maybeSingle()
  if (isPayrollCenter((data as { name?: string } | null)?.name)) {
    throw new Error('Le voci del personale si modificano dalla sezione Personale, non dal piano dei costi')
  }
}

/** Come sopra, partendo dalla voce: serve a update e delete, che l'area non la passano. */
async function refusePayrollItem(itemId: string) {
  const { data } = await createAdminClient()
    .from('cost_items').select('center_id').eq('id', itemId).maybeSingle()
  await refusePayrollCenter((data as { center_id?: string | null } | null)?.center_id ?? null)
}

// ── Aree ─────────────────────────────────────────────────────────────────────

export type CenterInput = Partial<{
  name: string; description: string | null; monthly_budget: number
  sort_order: number; is_active: boolean
}>

export async function addCenter(input: CenterInput = {}) {
  await requireAdmin()
  const admin = createAdminClient()
  const { count } = await admin.from('cost_centers').select('id', { count: 'exact', head: true })
  const { data, error } = await admin.from('cost_centers')
    .insert({ name: 'Nuova area', sort_order: (count ?? 0) * 10, ...input })
    .select('*').single()
  if (error) throw new Error(error.message)
  rev()
  return data
}

export async function updateCenter(id: string, patch: CenterInput) {
  await requireAdmin()
  await refusePayrollCenter(id)
  const { error } = await createAdminClient().from('cost_centers')
    .update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
  rev()
}

/**
 * Eliminare un'area non deve far sparire la storia: le voci di piano e le
 * uscite già registrate restano, senza area (ON DELETE SET NULL). Se ci sono
 * ancora voci attive lo si dice, invece di lasciarle orfane in silenzio.
 */
export async function deleteCenter(id: string) {
  await requireAdmin()
  await refusePayrollCenter(id)
  const admin = createAdminClient()
  const { count } = await admin.from('cost_items')
    .select('id', { count: 'exact', head: true }).eq('center_id', id).eq('is_active', true)
  const { error } = await admin.from('cost_centers').delete().eq('id', id)
  if (error) throw new Error(error.message)
  rev()
  return { orphaned: count ?? 0 }
}

// ── Voci di piano ────────────────────────────────────────────────────────────

export type ItemInput = Partial<{
  center_id: string | null; project_id: string | null; category: string; label: string
  cost_type: 'F' | 'V'; amount: number
  frequency: 'mensile' | 'bimestrale' | 'trimestrale' | 'semestrale' | 'annuale' | 'una_tantum'
  vat_applied: boolean; vat_rate: number; supplier: string | null; payment_terms: string | null
  start_month: string | null; end_month: string | null
  is_active: boolean; note: string | null; sort_order: number
}>

export async function addCostItem(input: ItemInput = {}) {
  await requireAdmin()
  await refusePayrollCenter(input.center_id)
  const admin = createAdminClient()
  const { count } = await admin.from('cost_items').select('id', { count: 'exact', head: true })
  const { data, error } = await admin.from('cost_items')
    .insert({ category: 'Generale', label: 'Nuova voce', sort_order: (count ?? 0) * 10, ...input })
    .select('*').single()
  if (error) throw new Error(error.message)
  rev()
  return data
}


/**
 * Il patto cambia: le occorrenze non ancora pagate lo seguono.
 *
 * §201 — Un subappalto quotato 2.100 e poi corretto a 2.450 lasciava nel mese la
 * riga vecchia, e il margine del progetto continuava a sottrarre l'importo di
 * prima: la scheda del progetto diceva una cosa e il conto economico un'altra. Il
 * preventivato viene sempre dal patto, e **l'effettivo finché nessuno l'ha
 * pagato**: una riga non pagata non ha una verità sua, la prende dal patto.
 *
 * Una riga **pagata** non si tocca mai: quello è un fatto, l'importo l'ha visto
 * qualcuno su una fattura. Resta segnalata come «scostata», che è l'informazione
 * giusta — il fornitore ha chiesto un altro numero.
 */
async function propagateAmount(itemId: string, amount: number | undefined) {
  if (amount === undefined || !Number.isFinite(amount)) return
  const admin = createAdminClient()
  const { error } = await admin.from('pl_cost_lines')
    .update({ budget: amount, actual: amount })
    .eq('cost_item_id', itemId).eq('paid', false)
  if (error) throw new Error(error.message)
  // il preventivato segue il patto anche dove la spesa è già uscita
  const { error: e2 } = await admin.from('pl_cost_lines')
    .update({ budget: amount }).eq('cost_item_id', itemId).eq('paid', true)
  if (e2) throw new Error(e2.message)
}

/**
 * §209 — spostare la scadenza sposta il mese.
 *
 * Una «una tantum» vive in un mese solo: se il piano la sposta ad agosto e la
 * riga resta a luglio, luglio continua a togliere quel costo dal margine e
 * agosto non lo toglie. Sul digital significa due margini falsi e due
 * ripartizioni sbagliate, e ogni mese preso da solo torna lo stesso.
 */
async function propagateMonth(itemId: string, patch: ItemInput) {
  if (patch.start_month === undefined && patch.frequency === undefined) return
  await moveOneShotCostLine(itemId)
}

export async function updateCostItem(id: string, patch: ItemInput) {
  await requireAdmin()
  await refusePayrollItem(id)
  await refusePayrollCenter(patch.center_id)
  const { error } = await createAdminClient().from('cost_items')
    .update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
  await propagateAmount(id, patch.amount)
  await propagateMonth(id, patch)
  rev()
}

/**
 * Un subappaltatore nuovo, senza passare da un progetto.
 *
 * I subappalti nascono di norma dall'economics del progetto, che li quota e li
 * rateizza. Ma non tutti i costi esterni hanno un lavoro venduto dietro — uno
 * studio legale, un consulente, un'agenzia che lavora per noi — e prima
 * l'unico modo di registrarli era creare una voce anonima e ricordarsi di
 * compilare il fornitore. Qui il nome viene prima, che è l'ordine giusto:
 * l'importo si può ancora scoprire, il nome no.
 */
export async function addExternalSupplier(name: string) {
  await requireAdmin()
  const supplier = name.trim()
  if (!supplier) throw new Error('Serve il nome del subappaltatore')

  const admin = createAdminClient()
  const { count } = await admin.from('cost_items').select('id', { count: 'exact', head: true })
  const { data, error } = await admin.from('cost_items').insert({
    // nessuna area: i costi esterni non pesano sul budget di struttura (§173)
    center_id: null,
    category: 'Delivery & Fornitori',
    label: `Costo esterno — ${supplier}`,
    supplier,
    cost_type: 'V',
    frequency: 'mensile',
    amount: 0,
    sort_order: (count ?? 0) * 10,
  }).select('*').single()

  if (error) throw new Error(error.message)
  rev()
  return data
}

/**
 * Il nome di un fornitore si corregge una volta, non voce per voce.
 *
 * Un subappalto rateizzato sono otto righe: rinominare a mano significa
 * sbagliarne una e ritrovarsi due gruppi con lo stesso fornitore scritto in due
 * modi. Le voci dell'area Personale restano fuori per la regola di §184.
 */
export async function renameSupplier(from: string, to: string) {
  await requireAdmin()
  const before = from.trim()
  const after = to.trim()
  if (!before) throw new Error('Il gruppo senza fornitore si compila voce per voce')
  if (!after) throw new Error('Serve un nome')
  if (before === after) return 0

  const admin = createAdminClient()
  const { data: rows, error } = await admin.from('cost_items')
    .select('id, center_id').eq('supplier', before)
  if (error) throw new Error(error.message)

  const { data: centers } = await admin.from('cost_centers').select('id, name')
  const payroll = new Set((centers ?? [])
    .filter((c: { name: string }) => isPayrollCenter(c.name))
    .map((c: { id: string }) => c.id))

  const ids = (rows ?? [])
    .filter((r: { center_id: string | null }) => !r.center_id || !payroll.has(r.center_id))
    .map((r: { id: string }) => r.id)
  if (!ids.length) return 0

  const { error: e2 } = await admin.from('cost_items')
    .update({ supplier: after, updated_at: new Date().toISOString() }).in('id', ids)
  if (e2) throw new Error(e2.message)
  rev()
  return ids.length
}

export async function deleteCostItem(id: string) {
  await requireAdmin()
  await refusePayrollItem(id)
  const { error } = await createAdminClient().from('cost_items').delete().eq('id', id)
  if (error) throw new Error(error.message)
  rev()
}

// ── Budget per mese ──────────────────────────────────────────────────────────

/** Il tetto di un'area per un mese preciso. Importo a zero = si torna all'ordinario. */
/** @deprecated §180: il tetto d'area è la somma delle sue voci; nessuna UI lo chiama più. */
export async function setMonthBudget(centerId: string, month: string, amount: number | null) {
  await requireAdmin()
  const admin = createAdminClient()

  if (amount === null) {
    const { error } = await admin.from('cost_budgets').delete()
      .eq('center_id', centerId).eq('month', month)
    if (error) throw new Error(error.message)
  } else {
    const { error } = await admin.from('cost_budgets')
      .upsert({ center_id: centerId, month, amount }, { onConflict: 'center_id,month' })
    if (error) throw new Error(error.message)
  }
  rev()
}

// ── Dal piano al conto economico ─────────────────────────────────────────────

/**
 * Porta nel mese le voci di piano che ci cadono.
 *
 * Il preventivato lo scrive il piano; l'effettivo **nasce uguale** e si corregge
 * dove differisce. Un effettivo a zero non vuol dire «non speso», vuol dire
 * «nessuno l'ha ancora guardato» — e a fine mese si legge come un costo che non
 * c'è stato, che è il modo più semplice di credersi più ricchi. Idempotente per
 * costruzione —
 * l'indice unico su (mese, voce di piano) impedisce il doppione, e qui si
 * saltano a monte quelle già presenti, così rilanciarlo aggiunge soltanto ciò
 * che manca (una spesa nuova aggiunta a metà mese).
 */
export async function applyPlanToMonth(month: string) {
  await requireAdmin()
  const admin = createAdminClient()

  const { data: monthRow } = await admin.from('pl_months').select('id, status').eq('month', month).maybeSingle()
  if (!monthRow) throw new Error('Il mese non esiste ancora: aprilo dal conto economico')
  if (monthRow.status === 'chiuso') throw new Error('Il mese è chiuso: riaprilo prima di toccarne le uscite')

  const [{ data: items, error }, { data: centers }] = await Promise.all([
    admin.from('cost_items').select('*').eq('is_active', true).order('sort_order'),
    admin.from('cost_centers').select('id, name'),
  ])
  if (error) throw new Error(error.message)

  /* Il personale non entra da qui. Lo porta nel mese la sezione Personale,
     leggendo cedolini e contratti: se lo scrivesse anche il piano, ogni persona
     comparirebbe due volte e il costo del lavoro risulterebbe doppio. */
  const payroll = new Set((centers ?? [])
    .filter((c: { name: string }) => isPayrollCenter(c.name))
    .map((c: { id: string }) => c.id))

  const due = plannedForMonth((items ?? []) as CostItem[], month)
    .filter(i => !i.center_id || !payroll.has(i.center_id))
  if (!due.length) return 0

  const { data: existing } = await admin.from('pl_cost_lines')
    .select('cost_item_id').eq('month_id', monthRow.id).not('cost_item_id', 'is', null)
  const already = new Set((existing ?? []).map((r: { cost_item_id: string }) => r.cost_item_id))

  const { count } = await admin.from('pl_cost_lines')
    .select('id', { count: 'exact', head: true }).eq('month_id', monthRow.id)
  const base = count ?? 0

  /* §193 — una lavorazione «una tantum» atterra in un mese solo. Senza questo, il
     subappalto di un acconto ricompariva ogni volta che si preparava un mese
     diverso, e il margine di quel progetto lo pagava due volte. */
  const { data: taken } = await admin.from('pl_cost_lines')
    .select('cost_item_id').not('cost_item_id', 'is', null)
  const giàAltrove = new Set((taken ?? [])
    .map((r: { cost_item_id: string }) => r.cost_item_id))

  /* Un subappalto senza area finiva «senza area» nel conto economico, in giallo:
     l'area delivery non esisteva quando quelle voci sono nate. Qui si ripara a
     valle, così una voce vecchia non trascina il difetto in ogni mese nuovo. */
  const { data: delivery } = await admin.from('cost_centers')
    .select('id').eq('name', DELIVERY_AREA).maybeSingle()
  const deliveryId = (delivery as { id: string } | null)?.id ?? null

  const rows = due
    .filter(i => !already.has(i.id))
    .filter(i => !(i.frequency === 'una_tantum' && giàAltrove.has(i.id)))
    .map((i, n) => ({
    month_id: monthRow.id,
    center_id: i.center_id ?? (i.project_id ? deliveryId : null),
    // il subappalto porta con sé il progetto: è così che la marginalità resta
    // leggibile anche a mese chiuso
    project_id: i.project_id ?? null,
    /* §285 — e la rata che finanzia, quando la voce la dichiara: il margine
       digital toglie il subappalto **dalla riga di quella rata**, non alle
       righe del progetto in proporzione. Perderlo qui vorrebbe dire avere il
       legame nel piano e non nel mese, che è l'unico posto dove serve. */
    installment_id: (i as CostItem & { installment_id?: string | null }).installment_id ?? null,
    cost_item_id: i.id,
    category: i.category,
    label: i.label,
    cost_type: i.cost_type,
    budget: Number(i.amount),
    /* L'effettivo nasce uguale al preventivato: una voce a piano si paga quasi
       sempre per quanto dice il piano, e uno zero non significa «non speso» —
       significa «nessuno l'ha ancora toccata», che a fine mese si legge come un
       costo che non c'è stato e gonfia il margine. Si corregge dove differisce,
       che sono poche righe. */
    actual: Number(i.amount),
    paid: false,
    vat_applied: i.vat_applied,
    vat_rate: Number(i.vat_rate),
    note: i.supplier,
    sort_order: (base + n) * 10,
  }))
  if (!rows.length) return 0

  const { error: e2 } = await admin.from('pl_cost_lines').insert(rows)
  if (e2) throw new Error(e2.message)
  rev()
  return rows.length
}

/**
 * L'opposto: una riga di uscita nata a mano diventa una voce ricorrente.
 * Le spese vere si scoprono quasi sempre così — pagando, non pianificando.
 */
export async function promoteLineToPlan(lineId: string, frequency: ItemInput['frequency'] = 'mensile') {
  await requireAdmin()
  const admin = createAdminClient()

  const { data: line, error } = await admin.from('pl_cost_lines')
    .select('*, pl_months!inner(month)').eq('id', lineId).single()
  if (error) throw new Error(error.message)
  if (line.cost_item_id) throw new Error('Questa uscita viene già dal piano')
  /* §184: una riga del personale non si promuove a spesa ricorrente. Quelle le
     scrive l'organico ogni mese leggendo cedolini e contratti; una voce di piano
     con lo stesso nome resterebbe ferma all'importo di oggi e verrebbe contata
     insieme a quella derivata. */
  if (isPayrollCenter(line.category)) {
    throw new Error('Il costo del personale lo genera la sezione Personale: non si mette in piano a mano')
  }
  await refusePayrollCenter(line.center_id)

  const month = (line.pl_months as { month: string }).month
  const { data: item, error: e2 } = await admin.from('cost_items').insert({
    center_id: line.center_id,
    category: line.category,
    label: line.label,
    cost_type: line.cost_type,
    // il preventivato se c'è, altrimenti quanto è uscito davvero
    amount: Number(line.budget) || Number(line.actual),
    frequency,
    vat_applied: line.vat_applied,
    vat_rate: line.vat_rate,
    start_month: month,
  }).select('id').single()
  if (e2) throw new Error(e2.message)

  const { error: e3 } = await admin.from('pl_cost_lines')
    .update({ cost_item_id: item.id }).eq('id', lineId)
  if (e3) throw new Error(e3.message)
  rev()
  return item.id as string
}

// ── Subappalti: il costo che appartiene a un progetto ────────────────────────

const DELIVERY_AREA = 'Delivery & Fornitori'

/**
 * Una lavorazione affidata fuori. È una voce di piano come le altre — cade nei
 * mesi giusti, entra nel conto economico, pesa sul budget — con in più il
 * progetto a cui appartiene, che è quello che serve per la marginalità.
 *
 * Nasce **variabile**: un subappalto si paga perché c'è un lavoro venduto da
 * consegnare, non perché esiste l'azienda. E finisce da sé nell'area delivery,
 * senza che nessuno debba ricordarselo.
 */
export async function addProjectCost(projectId: string, input: ItemInput = {}) {
  await requireAdmin()
  const admin = createAdminClient()

  let centerId = input.center_id ?? null
  if (!centerId) {
    const { data: c } = await admin.from('cost_centers').select('id').eq('name', DELIVERY_AREA).maybeSingle()
    centerId = c?.id ?? null
  }

  const { data, error } = await admin.from('cost_items').insert({
    project_id: projectId,
    center_id: centerId,
    category: 'Subappalto',
    label: 'Nuovo fornitore',
    cost_type: 'V',
    frequency: 'una_tantum',
    amount: 0,
    // fattura di un fornitore: l'IVA c'è ed è detraibile. L'importo che si
    // scrive resta imponibile, come tutti gli accordi
    vat_applied: true,
    ...input,
  }).select('*').single()
  if (error) throw new Error(error.message)

  revalidatePath(`/progetti/${projectId}`)
  rev()
  return data
}

/**
 * Il subappalto ricalcato sull'accordo col cliente.
 *
 * Quando affidi fuori una lavorazione, il patto con chi la esegue parte quasi
 * sempre da quello che hai col cliente: stessa struttura (canone o a corpo),
 * stesse date, stesso metodo di pagamento. Non è una regola, è il punto di
 * partenza — l'importo lo fa il fornitore e tutto il resto si può cambiare.
 */
export async function addProjectCostFromContract(projectId: string, streamId: string) {
  await requireAdmin()
  const admin = createAdminClient()

  // `select('*')`: il metodo di pagamento arriva con la 174 e prima non c'è.
  // Chiederlo per nome faceva fallire tutto il ricalco per una colonna che è
  // un di più — la struttura dell'accordo si copia comunque.
  const { data: s, error } = await admin.from('revenue_streams')
    .select('*').eq('id', streamId).single()
  if (error) throw new Error(error.message)

  const terms = (s as { payment_terms?: string | null }).payment_terms

  return addProjectCost(projectId, {
    label: `Subappalto — ${s.label}`,
    // canone del cliente → canone al fornitore; lavoro a corpo → una tantum
    frequency: s.billing === 'recurring' ? 'mensile' : 'una_tantum',
    start_month: s.start_date ? s.start_date.slice(0, 8) + '01' : null,
    end_month: s.billing === 'recurring' && s.end_date ? s.end_date.slice(0, 8) + '01' : null,
    ...(terms !== undefined ? { payment_terms: terms } : {}),
    category: 'Subappalto',
  })
}

/**
 * Le rate del fornitore ricalcate su quelle del cliente.
 *
 * Le stesse percentuali negli stessi mesi: se il cliente paga 40/30/30, il
 * fornitore incassa 40/30/30 e la cassa non va sotto in mezzo. Ogni rata
 * diventa una voce una tantum sul suo mese — è il modo in cui il motore dei
 * costi sa già far cadere una spesa in un mese preciso.
 *
 * La voce di partenza sparisce: al suo posto ci sono le sue rate.
 */
export async function splitCostLikeClient(itemId: string, streamId: string, projectId: string) {
  await requireAdmin()
  const admin = createAdminClient()

  const [{ data: item, error: e1 }, { data: stream, error: e2 }] = await Promise.all([
    admin.from('cost_items').select('*').eq('id', itemId).single(),
    admin.from('revenue_streams').select('amount').eq('id', streamId).single(),
  ])
  if (e1) throw new Error(e1.message)
  if (e2) throw new Error(e2.message)
  if (Number(item.amount) <= 0) throw new Error('Metti prima l\'importo concordato col fornitore')

  const { data: inst } = await admin.from('revenue_installments')
    .select('id, due_month, label, amount').eq('stream_id', streamId).order('due_month')
  if (!inst?.length) throw new Error('Il contratto col cliente non ha un piano di rate da ricalcare')

  const clientTotal = Number(stream.amount) || inst.reduce((s, i) => s + Number(i.amount), 0)
  const total = Number(item.amount)

  let used = 0
  const rate = inst.map((i, n) => {
    const share = clientTotal > 0 ? Number(i.amount) / clientTotal : 1 / inst.length
    // l'ultima assorbe l'arrotondamento: la somma deve fare il totale, sempre
    const amount = n === inst.length - 1
      ? Math.round((total - used) * 100) / 100
      : Math.round(total * share * 100) / 100
    used += amount
    /* §285 — la tranche **dichiara la rata che finanzia**. Prima il legame
       restava nel nome («— Rata 1 di 6»), che è una stringa: due rate dello
       stesso progetto nello stesso mese si dividevano i subappalti in
       proporzione all'imponibile invece di prendersi il proprio, e una tranche
       datata altrove usciva dal margine di un mese in cui il suo ricavo non
       c'è. */
    return { month: i.due_month, label: i.label ?? `Rata ${n + 1}`, amount, installmentId: i.id as string }
  })

  return materializeCostPlan(admin, item, projectId, rate)
}

/**
 * Il piano di pagamento del fornitore costruito a mano: acconto, rate, tranche.
 * Stesso costruttore del lato cliente — un accordo è un accordo, cambia solo
 * chi paga chi.
 */
export async function splitCostCustom(itemId: string, projectId: string, spec: ScheduleSpec) {
  await requireAdmin()
  const admin = createAdminClient()

  const { data: item, error } = await admin.from('cost_items').select('*').eq('id', itemId).single()
  if (error) throw new Error(error.message)
  if (Number(item.amount) <= 0) throw new Error('Metti prima l\'importo concordato col fornitore')

  const drafts = buildSchedule(Number(item.amount), spec)
  if (!drafts.length) throw new Error('Piano vuoto: controlla le percentuali')

  return materializeCostPlan(admin, item, projectId,
    drafts.map(d => ({ month: d.due_month, label: d.label, amount: d.amount })))
}

/**
 * Da una voce sola alle sue rate: ognuna diventa una voce una tantum sul mese
 * in cui si paga, perché è così che il motore dei costi sa farla cadere in un
 * mese preciso. La voce di partenza sparisce: al suo posto ci sono le sue rate.
 */
async function materializeCostPlan(
  admin: ReturnType<typeof createAdminClient>,
  item: Record<string, unknown>,
  projectId: string,
  rate: { month: string; label: string; amount: number; installmentId?: string | null }[],
) {
  const rows = rate.map((r, n) => ({
    project_id: projectId,
    ...(r.installmentId ? { installment_id: r.installmentId } : {}),
    center_id: item.center_id,
    category: item.category,
    label: `${item.label} — ${r.label}`,
    cost_type: item.cost_type,
    amount: r.amount,
    frequency: 'una_tantum',
    vat_applied: item.vat_applied,
    vat_rate: item.vat_rate,
    supplier: item.supplier,
    ...(item.payment_terms !== undefined ? { payment_terms: item.payment_terms } : {}),
    start_month: r.month,
    is_active: item.is_active,
    sort_order: (Number(item.sort_order) || 0) + n,
  }))

  /* §209 — la voce sparisce, e con lei le occorrenze che aveva già nel conto
     economico: il vincolo è SET NULL, quindi resterebbero come costo intero
     accanto alle tranche appena create. Se una è già **pagata** non si cancella
     — quel denaro è uscito — e allora non si rateizza affatto: si direbbe al
     mese che il costo è ancora da sostenere. */
  const { paid } = await dropCostItemLines(item.id as string)
  if (paid.length) {
    const dove = paid.map(p => monthName(p.month)).join(', ')
    throw new Error(
      `Questa lavorazione è già uscita in ${dove}: rateizzarla adesso creerebbe un secondo costo. `
      + 'Correggi la riga del mese, oppure crea le tranche che restano come voce nuova.')
  }

  const { error: e1 } = await admin.from('cost_items').insert(rows)
  if (e1) throw new Error(e1.message)
  const { error: e2 } = await admin.from('cost_items').delete().eq('id', item.id as string)
  if (e2) throw new Error(e2.message)

  revalidatePath(`/progetti/${projectId}`)
  rev()
  return rows.length
}

/** Come sopra ma dal lato progetto: revalida anche la sua scheda. */
export async function updateProjectCost(id: string, projectId: string, patch: ItemInput) {
  await requireAdmin()
  const { error } = await createAdminClient().from('cost_items')
    .update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
  /* §201 — il conto economico segue il patto: senza questo, correggere l'importo
     qui lasciava nel mese la riga vecchia e il margine del progetto sottraeva
     ancora la cifra di prima. §209: e lo stesso vale per **quando**. */
  await propagateAmount(id, patch.amount)
  await propagateMonth(id, patch)
  revalidatePath(`/progetti/${projectId}`)
  revalidatePath('/economics')
  rev()
}

export async function deleteProjectCost(id: string, projectId: string) {
  await requireAdmin()
  const { error } = await createAdminClient().from('cost_items').delete().eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath(`/progetti/${projectId}`)
  rev()
}

/** L'area di una singola uscita: si corregge dal conto economico, riga per riga. */
export async function setLineCenter(lineId: string, centerId: string | null) {
  await requireAdmin()
  const { error } = await createAdminClient().from('pl_cost_lines')
    .update({ center_id: centerId }).eq('id', lineId)
  if (error) throw new Error(error.message)
  rev()
}

/**
 * Riallinea i preventivati del mese al piano dei costi.
 *
 * Serve perché nel conto economico il preventivato di una voce a piano è in sola
 * lettura: se non ci fosse un modo di aggiornarlo, un canone che cambia — o un
 * abbonamento che diventa gratis — resterebbe sbagliato per sempre nei mesi già
 * aperti. Il lucchetto ha senso solo se la fonte può spingere le sue correzioni.
 *
 * Tocca **solo** il preventivato, e solo dove differisce. L'effettivo è un fatto
 * registrato da una persona e non si riscrive da un piano: chi ha visto la
 * fattura sa più del piano.
 */
export async function syncBudgetsFromPlan(month: string): Promise<{
  righe: number; variazione: number
  cambi: { label: string; da: number; a: number }[]
}> {
  await requireAdmin()
  const admin = createAdminClient()
  const first = `${month.slice(0, 7)}-01`

  const { data: monthRow } = await admin.from('pl_months').select('id').eq('month', first).maybeSingle()
  if (!monthRow) throw new Error(`Il mese ${first} non esiste`)

  const { data: lines } = await admin.from('pl_cost_lines')
    .select('id, label, budget, cost_item_id').eq('month_id', (monthRow as { id: string }).id)
    .not('cost_item_id', 'is', null)
  const rows = (lines ?? []) as { id: string; label: string; budget: number; cost_item_id: string }[]
  if (!rows.length) return { righe: 0, variazione: 0, cambi: [] }

  const { data: items } = await admin.from('cost_items')
    .select('id, amount, is_active').in('id', rows.map(r => r.cost_item_id))
  const amount = new Map(((items ?? []) as { id: string; amount: number; is_active: boolean }[])
    // una voce disattivata vale zero nel mese, non il suo vecchio importo
    .map(i => [i.id, i.is_active ? Number(i.amount) : 0]))

  const cambi: { label: string; da: number; a: number }[] = []
  let variazione = 0
  for (const r of rows) {
    const nuovo = amount.get(r.cost_item_id)
    if (nuovo === undefined || Math.abs(Number(r.budget) - nuovo) < 0.01) continue
    await admin.from('pl_cost_lines').update({ budget: nuovo }).eq('id', r.id)
    cambi.push({ label: r.label, da: Number(r.budget), a: nuovo })
    variazione += nuovo - Number(r.budget)
  }

  revalidatePath('/economics')
  rev()
  return {
    righe: cambi.length,
    variazione: Math.round(variazione * 100) / 100,
    cambi: cambi.sort((a, b) => Math.abs(b.a - b.da) - Math.abs(a.a - a.da)),
  }
}
