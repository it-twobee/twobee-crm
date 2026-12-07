import { dueFromIssue } from '@/lib/cash-calendar'
import { linesForMonth, type Coverage, type Installment, type RevenueStream } from '@/lib/revenue'

/* La catena cliente → accordo → progetti → economics → fattura → banca, letta per un cliente.
   Pura: niente I/O, la data di oggi arriva da fuori. Un valore che manca è n/d, mai zero. */

const cents = (n: number) => Math.round(n * 100)
const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const IGNORED = new Set(['srl', 'srls', 'spa', 'sas', 'snc', 'ltd', 'limited', 'inc', 'llc', 'societa', 'company', 'the', 'di', 'del', 'della', 'and', 'group', 'gruppo', 'italia', 'italy'])
const words = (s: string) => Array.from(new Set(normalize(s).split(' ').filter(w => w.length >= 3 && /[a-z]/.test(w) && !IGNORED.has(w))))

export type ChainClient = { id: string; company_name?: string | null; display_name?: string | null; legal_name?: string | null; bank_aliases?: string[] | null }

/** Le diciture con cui il cliente può comparire in banca: nome, ragione sociale e nomi in banca. */
export function clientNames(c: ChainClient): string[] {
  return Array.from(new Set([c.display_name, c.company_name, c.legal_name, ...(c.bank_aliases ?? [])].map(s => (s ?? '').trim()).filter(Boolean)))
}

/** Il testo del movimento contiene tutte le parole significative di almeno una dicitura (e non solo una parola comune). */
export function textMatchesClient(text: string, names: string[]): boolean {
  const hay = normalize(text), compact = hay.replaceAll(' ', '')
  return names.some(name => {
    const w = words(name)
    if (!w.length) return false
    if (w.every(x => hay.split(' ').includes(x))) return w.join('').length >= 5 || w.length >= 2
    const joined = w.join('')
    return joined.length >= 7 && compact.includes(joined)
  })
}

export type ChainInvoice = { id: string; number: string; issuedOn: string; dueDate: string | null; total: number; clientId: string | null; direction: 'emessa' | 'ricevuta'; sign: number }
export type ChainProof = { state: string; residual: number | null; expected: number | null; paidKnown: number | null; entries: { txId: string; date: string; amount: number }[] }
export type ChainState = 'pagata' | 'in_ritardo' | 'in_attesa' | 'verifica'

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export const dueDateOf = (i: Pick<ChainInvoice, 'issuedOn' | 'dueDate'>) => i.dueDate ?? dueFromIssue(i.issuedOn, 'giorni_15')
export const daysLate = (due: string, today: string) => Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86400000))

/** Stato di una fattura emessa: pagata solo se la banca la copre; in ritardo se la scadenza è passata e non è coperta. */
export function invoiceState(i: ChainInvoice, proof: ChainProof | undefined, today: string): { state: ChainState; days: number; due: string; open: number | null } {
  const due = dueDateOf(i)
  if (!proof || proof.state === 'da_verificare' || proof.state === 'eccedente') return { state: 'verifica', days: 0, due, open: null }
  if (['coperta', 'pagata_esterna', 'importo_zero'].includes(proof.state)) return { state: 'pagata', days: 0, due, open: 0 }
  const open = proof.state === 'parziale' ? proof.residual : proof.expected
  const late = due < today
  return { state: late ? 'in_ritardo' : 'in_attesa', days: late ? daysLate(due, today) : 0, due, open: open ?? null }
}

export type ChainStream = { id: string; client_id: string | null; status: string; billing: string; amount: number | null; label?: string | null }
export type ChainLine = { id: string; stream_id: string | null; invoice_id: string | null; month: string; amount_net: number | null }

export type AccordoConfirmation = { state: 'concordato' | 'fatturato' | 'confermato'; due: number; invoiced: number; paid: number; late: number; maxDays: number; withoutInvoice: number }

/** Accordo: concordato (nessuna fattura sulle righe dovute) → fatturato → confermato (tutte le fatture dovute incassate). */
export function accordoConfirmation(lines: ChainLine[], states: Map<string, ReturnType<typeof invoiceState>>, today: string): AccordoConfirmation {
  const due = lines.filter(l => l.month.slice(0, 10) <= today)
  const withInvoice = due.filter(l => l.invoice_id && states.has(l.invoice_id))
  const invoiceIds = Array.from(new Set(withInvoice.map(l => l.invoice_id!)))
  const st = invoiceIds.map(id => states.get(id)!)
  const paid = st.filter(s => s.state === 'pagata').length, late = st.filter(s => s.state === 'in_ritardo')
  const withoutInvoice = due.length - withInvoice.length
  const confirmed = due.length > 0 && withoutInvoice === 0 && paid === st.length && st.length > 0
  return { state: confirmed ? 'confermato' : st.length ? 'fatturato' : 'concordato', due: due.length, invoiced: st.length, paid, late: late.length, maxDays: Math.max(0, ...late.map(s => s.days)), withoutInvoice }
}

export type ChainTx = { id: string; booked_on: string; amount: number; counterparty: string | null; description: string; kind: string; source: string; transfer_pair_id?: string | null }

/** Movimenti del cliente: quelli raccordati alle sue fatture, più quelli il cui testo riconduce al suo nome. */
export function clientTxs(names: string[], txs: ChainTx[], reconciledTx: Set<string>, mine: Set<string>) {
  return txs.filter(t => t.source === 'banca' && t.kind !== 'giroconto' && !t.transfer_pair_id)
    .map(t => ({ tx: t, linked: mine.has(t.id), byName: textMatchesClient(`${t.counterparty ?? ''} ${t.description}`, names) }))
    .filter(x => x.linked || x.byName)
    .map(x => ({ ...x, reconciled: reconciledTx.has(x.tx.id) }))
    .sort((a, b) => b.tx.booked_on.localeCompare(a.tx.booked_on))
}

export type Candidate = { txId: string; invoiceId: string; amount: number }
/** Entrata e fattura che si corrispondono senza alternative: stesso importo, il nome riconduce al cliente, nessun'altra scelta. */
export function certainCandidates(names: string[], txs: ChainTx[], reconciledTx: Set<string>, open: { id: string; open: number | null; issuedOn: string }[]): Candidate[] {
  const free = txs.filter(t => t.amount > 0 && !reconciledTx.has(t.id) && textMatchesClient(`${t.counterparty ?? ''} ${t.description}`, names))
  const out: Candidate[] = []
  for (const t of free) {
    const same = open.filter(o => o.open != null && cents(o.open) === cents(t.amount) && o.issuedOn <= t.booked_on)
    const rivals = free.filter(x => cents(x.amount) === cents(t.amount))
    if (same.length === 1 && rivals.length === 1) out.push({ txId: t.id, invoiceId: same[0].id, amount: t.amount })
  }
  return out
}

export type Scadenza = { month: string; amount: number; label: string; /** scadenza di una rata (non di un canone): la fattura esce nel corso del mese */ rata?: boolean }

/**
 * Le scadenze degli accordi già maturate (canone attivo o rata in scadenza, fino al mese in corso) e quali
 * restano **senza fattura**. Non passa dal conto economico: le scadenze nascono dagli accordi, le fatture
 * le coprono nell'ordine di emissione — una fattura copre le scadenze del suo mese e dei mesi prima, così
 * un recupero (due quote in un mese) non lascia scoperto il mese precedente.
 * Dove l'archivio delle fatture comincia dopo l'accordo, le scadenze precedenti al primo documento non si
 * giudicano: non è un errore, è un archivio che parte più tardi. Senza fatture si giudicano tutte.
 */
export function scadenzeMaturate(streams: RevenueStream[], installments: Installment[], invoices: { issuedOn: string; taxable: number }[], today: string, coverage?: Coverage): { maturate: Scadenza[]; inArrivo: Scadenza[]; senzaFattura: Scadenza[] } {
  const venduti = streams.filter(s => s.status === 'attivo' || s.status === 'concluso')
  const ids = new Set(venduti.map(s => s.id))
  const rate = installments.filter(i => ids.has(i.stream_id))
  const idx = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
  const key = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`
  const corrente = idx(today)
  const inizi = [...venduti.filter(s => s.start_date).map(s => idx(s.start_date!)), ...rate.map(r => idx(r.due_month))].filter(i => i <= corrente)
  if (!inizi.length) return { maturate: [], senzaFattura: [], inArrivo: [] }
  const maturate: Scadenza[] = []
  for (let i = Math.min(...inizi); i <= corrente; i++)
    for (const l of linesForMonth(venduti, rate, key(i), coverage)) maturate.push({ month: key(i), amount: Math.round(l.amount_net * 100) / 100, label: l.label, rata: l.installment_id !== null })
  const ordinate = invoices.slice().sort((a, b) => a.issuedOn.localeCompare(b.issuedOn))
  const primo = ordinate.length ? idx(ordinate[0].issuedOn) : null
  // prima del primo documento l'archivio non c'è: quelle scadenze non si giudicano e non assorbono le fatture
  const residuo = maturate.filter(m => primo == null || idx(m.month) >= primo).map(m => ({ ...m, left: m.amount }))
  for (const inv of ordinate) {
    let disponibile = inv.taxable
    for (const m of residuo) { if (disponibile <= 0.005) break; if (m.left <= 0.005 || idx(m.month) > idx(inv.issuedOn)) continue; const q = Math.min(m.left, disponibile); m.left -= q; disponibile -= q }
  }
  const aperte = residuo.filter(m => m.left > 0.5).map(m => ({ month: m.month, amount: Math.round(m.left * 100) / 100, label: m.label, rata: m.rata }))
  /* la rata del mese in corso può uscire fino a fine mese (Seven fattura il 30): non è ancora un ritardo, è una fattura in arrivo.
     Un canone no: si fattura al primo giorno utile, quindi resta da emettere. */
  const inArrivo = aperte.filter(m => m.rata && idx(m.month) === corrente)
  const senzaFattura = aperte.filter(m => !inArrivo.includes(m))
  return { maturate, senzaFattura, inArrivo }
}

export type StepStatus = { key: 'anagrafica' | 'accordo' | 'progetti' | 'economics' | 'fatture' | 'banca'; label: string; ok: boolean | null; detail: string }

export function chainSteps(i: { names: string[]; hasBankName: boolean; streams: number; projects: number; uncoveredProjects: number; streamsWithoutProjects: number; dueLines: number; dueLinesWithoutInvoice: number; invoices: number; invoicesWithoutAgreement: number; invoicesUnreconciled: number; late: number; maxDays: number }): StepStatus[] {
  const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`
  return [
    { key: 'anagrafica', label: 'Cliente', ok: i.names.length > 0, detail: i.hasBankName ? `${i.names.length} diciture riconosciute` : 'Nessun movimento riconosciuto per nome: aggiungi i nomi in banca' },
    { key: 'accordo', label: 'Accordo', ok: i.streams > 0, detail: i.streams ? plural(i.streams, 'accordo attivo', 'accordi attivi') : 'Nessun accordo: il lavoro non ha un valore concordato' },
    { key: 'progetti', label: 'Progetti', ok: i.projects === 0 ? null : i.uncoveredProjects === 0 && i.streamsWithoutProjects === 0, detail: i.projects === 0 ? 'Nessun progetto' : i.uncoveredProjects || i.streamsWithoutProjects ? `${plural(i.uncoveredProjects, 'progetto fuori da un accordo', 'progetti fuori da un accordo')} · ${plural(i.streamsWithoutProjects, 'accordo senza progetto', 'accordi senza progetto')}` : 'Ogni progetto è in un accordo' },
    { key: 'economics', label: 'Economics', ok: i.streams === 0 || i.dueLines === 0 ? null : i.dueLinesWithoutInvoice === 0, detail: i.streams === 0 ? 'n/d senza accordo' : i.dueLines === 0 ? 'Nessuna scadenza ancora maturata: gli accordi partono dopo oggi' : i.dueLinesWithoutInvoice ? `${plural(i.dueLinesWithoutInvoice, 'scadenza maturata senza fattura', 'scadenze maturate senza fattura')}` : 'Ogni scadenza maturata ha la sua fattura' },
    { key: 'fatture', label: 'Fatture', ok: i.invoices === 0 ? null : i.invoicesWithoutAgreement === 0, detail: i.invoices === 0 ? 'Nessuna fattura emessa' : i.invoicesWithoutAgreement ? `${plural(i.invoicesWithoutAgreement, 'fattura senza accordo nel mese', 'fatture senza accordo nel mese')}` : `${plural(i.invoices, 'fattura emessa', 'fatture emesse')}, tutte in un accordo` },
    { key: 'banca', label: 'Banca', ok: i.invoices === 0 ? null : i.invoicesUnreconciled === 0 && i.late === 0, detail: i.invoices === 0 ? 'n/d senza fatture' : i.late ? `${plural(i.late, 'pagamento in ritardo', 'pagamenti in ritardo')}, fino a ${i.maxDays} giorni` : i.invoicesUnreconciled ? `${plural(i.invoicesUnreconciled, 'fattura da raccordare con la banca', 'fatture da raccordare con la banca')}` : 'Fatture raccordate con la banca' },
  ]
}
