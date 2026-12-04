/**
 * Esportazione dei raccordi per il commercialista: tre fogli che rispondono alle
 * due domande che gli servono — «questa fattura è stata pagata, quando e da
 * dove?» e «questo movimento di banca a che cosa si riferisce?» — più le
 * eccezioni, cioè ciò che ha una spiegazione e non un movimento.
 *
 * Solo lettura e solo funzioni pure: le righe arrivano già lette dal database,
 * qui si decide cosa dire di ciascuna. Il registro vale solo con le testate
 * `active`: una testata annullata non è un raccordo.
 *
 * Gate: `npx tsx lib/lab-export-commercialista.check.ts`.
 */
type Row = Record<string, unknown>
export type ExportSource = {
  accounts: Row[]; transactions: Row[]; invoices: Row[]
  heads: Row[]; items: Row[]; marks: Row[]
  payslipLinks: Row[]; payslips: Row[]; allocations: Row[]; f24Docs: Row[]
}
/* Il periodo: un anno, un trimestre o due date. Senza periodo, tutto l'archivio. */
export type ExportPeriod = { from: string; to: string; label: string; slug: string }
const ISO = /^\d{4}-\d{2}-\d{2}$/
const validDay = (v: unknown): v is string => typeof v === 'string' && ISO.test(v) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v
const QUARTER_NAME = ['1° trimestre (gennaio–marzo)', '2° trimestre (aprile–giugno)', '3° trimestre (luglio–settembre)', '4° trimestre (ottobre–dicembre)']
const dmy = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

/** Legge `periodo` (`anno`, `t1`…`t4`, `personalizzato`), `anno`, `da`, `al`. Ritorna `null` se non c'è periodo, un testo se è sbagliato. */
export function resolveExportPeriod(q: { periodo?: string | null; anno?: string | null; da?: string | null; al?: string | null }, today: string): ExportPeriod | null | string {
  const kind = q.periodo || ''
  if (!kind || kind === 'tutto') return null
  if (kind === 'personalizzato') {
    if (!validDay(q.da) || !validDay(q.al)) return 'Indica la data di inizio e di fine.'
    if (q.da > q.al) return 'La data di inizio è dopo quella di fine.'
    if (q.al > today) return 'La data di fine è nel futuro.'
    if (Date.parse(q.al) - Date.parse(q.da) > 5 * 366 * 86_400_000) return 'Il periodo non può superare cinque anni.'
    return { from: q.da, to: q.al, label: `dal ${dmy(q.da)} al ${dmy(q.al)}`, slug: `${q.da}_${q.al}` }
  }
  const year = Number(q.anno)
  if (!Number.isInteger(year) || year < 2020 || year > Number(today.slice(0, 4))) return 'Anno non valido.'
  if (kind === 'anno') return { from: `${year}-01-01`, to: `${year}-12-31`, label: `anno ${year}`, slug: String(year) }
  const m = /^t([1-4])$/.exec(kind)
  if (!m) return 'Periodo non valido.'
  const n = Number(m[1]), start = (n - 1) * 3 + 1, end = start + 2
  const last = new Date(Date.UTC(year, end, 0)).getUTCDate()
  return { from: `${year}-${String(start).padStart(2, '0')}-01`, to: `${year}-${String(end).padStart(2, '0')}-${last}`, label: `${QUARTER_NAME[n - 1]} ${year}`, slug: `${year}-T${n}` }
}

export type CellKind = 'text' | 'money' | 'date'
export type ExportSheet = { name: string; columns: { title: string; kind?: CellKind }[]; rows: (string | number | null)[][] }

const str = (v: unknown) => (v == null ? '' : String(v)).replace(/\s+/g, ' ').trim()
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const cents = (v: unknown) => Math.round(num(v) * 100)
const FOREIGN = /meta platforms|openai|anthropic|slack|asana|canva|regus|vivid|amazon eu/i

export function sdiChannel(inv: Row): string {
  const file = str(inv.source_file)
  if (/\.(xml|p7m)$/i.test(file)) return 'SdI'
  if (inv.doc_type === 'RICEVUTA_OCCASIONALE') return 'Documento non SdI (ricevuta occasionale)'
  if (FOREIGN.test(str(inv.counterparty_name))) return 'Estera: nessun SdI (reverse charge)'
  return 'Da verificare (proforma o documento fuori SdI)'
}

export function invoiceState(inv: Row, ctx: { paid: boolean; mark: Row | undefined; cancelledBy: string[] }): { state: string; note: string } {
  if (str(inv.excluded_reason)) return { state: 'Esclusa dai conti', note: str(inv.excluded_reason) }
  if (ctx.cancelledBy.length) return { state: 'Annullata da nota di credito', note: ctx.cancelledBy.join(', ') }
  if (num(inv.sign) < 0) return { state: 'Nota di credito', note: '' }
  if (ctx.paid) return { state: 'Raccordata a banca', note: '' }
  if (cents(inv.total) === 0) return { state: 'Importo zero', note: 'Fattura a zero: nessun pagamento' }
  if (ctx.mark) return { state: 'Pagata fuori banca', note: [str(ctx.mark.source), str(ctx.mark.note)].filter(Boolean).join(' — ') }
  if (inv.direction === 'ricevuta' && inv.paid_on) return { state: 'Pagata (compenso socio / allocazione)', note: 'Il pagamento è registrato come compenso, non come raccordo di fattura' }
  return { state: inv.direction === 'emessa' ? 'Da incassare' : 'Da pagare', note: '' }
}

export function buildCommercialistaExport(src: ExportSource, period?: ExportPeriod | null): { sheets: ExportSheet[]; counts: Record<string, number> } {
  const active = new Set(src.heads.filter(h => h.status === 'active').map(h => String(h.id)))
  const items = src.items.filter(i => active.has(String(i.reconciliation_id)))
  const account = new Map(src.accounts.map(a => [String(a.id), str(a.label)]))
  const inv = new Map(src.invoices.map(i => [String(i.id), i]))
  const tx = new Map(src.transactions.map(t => [String(t.id), t]))
  const payslip = new Map(src.payslips.map(p => [String(p.id), p]))
  const f24 = new Map(src.f24Docs.map(f => [String(f.id), f]))
  const marks = new Map(src.marks.map(m => [String(m.invoice_id), m]))
  const group = (rows: Row[], key: string) => { const m = new Map<string, Row[]>(); for (const r of rows) { const k = String(r[key]); (m.get(k) ?? m.set(k, []).get(k)!).push(r) } return m }
  const byTx = group(items, 'tx_id'), byInv = group(items, 'invoice_id'), links = group(src.payslipLinks, 'tx_id'), allocs = group(src.allocations, 'tx_id')
  const cancelledBy = new Map<string, string[]>()
  for (const i of src.invoices) if (i.rectifies_id) { const k = String(i.rectifies_id); (cancelledBy.get(k) ?? cancelledBy.set(k, []).get(k)!).push(str(i.number)) }

  // 1 · movimenti → documenti
  const moves: ExportSheet['rows'] = []
  const inRange = (d: unknown) => !period || (str(d) >= period.from && str(d) <= period.to)
  const bank = src.transactions.filter(t => t.source === 'banca' && inRange(t.booked_on)).sort((a, b) => str(a.booked_on).localeCompare(str(b.booked_on)) || num(a.amount) - num(b.amount))
  for (const t of bank) {
    const head = [str(t.booked_on), account.get(String(t.account_id)) ?? '', num(t.amount), str(t.counterparty), str(t.description).slice(0, 140), str(t.kind)]
    const out: ExportSheet['rows'] = []
    let linked = 0
    for (const i of byTx.get(String(t.id)) ?? []) {
      const v = inv.get(String(i.invoice_id)); if (!v) continue
      out.push([...head, 'Fattura', str(v.number), str(v.issued_on), str(v.counterparty_name), num(v.total), num(i.amount), '']); linked += cents(i.amount)
    }
    for (const b of links.get(String(t.id)) ?? []) {
      const p = payslip.get(String(b.payslip_id))
      out.push([...head, 'Busta paga', p ? str(p.file_name) : String(b.payslip_id).slice(0, 8), p ? `${p.year}-${String(p.month).padStart(2, '0')}` : '', '', null, num(b.amount), 'Distinta stipendi']); linked += cents(b.amount)
    }
    for (const a of allocs.get(String(t.id)) ?? []) {
      if (a.f24_id) { const f = f24.get(String(a.f24_id)); out.push([...head, 'F24', f ? str(f.doc_ref) : '', f ? str(f.due_date) : '', 'Erario / INPS', f ? num(f.total) : null, num(a.amount), '']); linked += cents(a.amount) }
      else if (a.payout_id) { out.push([...head, 'Compenso socio', '', '', '', null, num(a.amount), str(a.note).slice(0, 80)]); linked += cents(a.amount) }
    }
    if (!out.length) {
      const note = str(t.hidden_reason) || str(t.note) || (t.kind === 'commissione' ? 'Commissione bancaria: non ha un documento' : t.no_match_needed ? 'Senza riscontro necessario' : 'DA RACCORDARE')
      out.push([...head, '—', '', '', '', null, null, note])
    } else if (Math.abs(cents(t.amount)) - linked > 0) {
      out.push([...head, 'Quota non attribuita', '', '', '', null, (Math.abs(cents(t.amount)) - linked) / 100, 'Parte del movimento senza documento (ad esempio rimborso, o persona non ancora in elenco)'])
    }
    moves.push(...out)
  }

  // 2 · fatture → pagamenti
  const counts: Record<string, number> = {}
  const invoices: ExportSheet['rows'] = []
  const paidInRange = new Set(items.filter(i => inRange(tx.get(String(i.tx_id))?.booked_on)).map(i => String(i.invoice_id)))
  const shown = src.invoices.filter(v => inRange(v.issued_on) || paidInRange.has(String(v.id)))
    for (const v of [...shown].sort((a, b) => str(a.direction).localeCompare(str(b.direction)) || str(a.issued_on).localeCompare(str(b.issued_on)))) {
    const pays = byInv.get(String(v.id)) ?? []
    const { state, note } = invoiceState(v, { paid: pays.length > 0, mark: marks.get(String(v.id)), cancelledBy: cancelledBy.get(String(v.id)) ?? [] })
    const channel = sdiChannel(v); counts[channel] = (counts[channel] ?? 0) + 1
    invoices.push([v.direction === 'emessa' ? 'Emessa' : 'Ricevuta', str(v.doc_type), str(v.number), str(v.issued_on), str(v.counterparty_name), num(v.taxable), num(v.vat_amount), num(v.withholding),
      num(v.total) * (num(v.sign) || 1), state, pays.map(p => `${str(tx.get(String(p.tx_id))?.booked_on)} ${num(p.amount).toFixed(2)}`).join('; '), note,
      channel, channel === 'SdI' ? str(v.source_file) : '', str(v.sdi_progressive), str(v.sdi_recipient)])
  }

  // 3 · eccezioni
  const exceptions: ExportSheet['rows'] = []
  for (const v of shown) {
    const m = marks.get(String(v.id)), who = str(v.counterparty_name)
    if (m) exceptions.push(['Pagata fuori banca', str(v.number), who, num(v.total), str(m.source), str(m.note)])
    if (str(v.excluded_reason)) exceptions.push(['Esclusa dai conti', str(v.number), who, num(v.total), str(v.excluded_reason), ''])
    if (cancelledBy.get(String(v.id))?.length) exceptions.push(['Annullata da nota di credito', str(v.number), who, num(v.total), cancelledBy.get(String(v.id))!.join(', '), ''])
  }
  for (const t of src.transactions.filter(t => inRange(t.booked_on))) {
    if (str(t.hidden_reason)) exceptions.push(['Movimento nascosto', str(t.booked_on), str(t.counterparty), num(t.amount), str(t.hidden_reason), ''])
    else if (t.source === 'banca' && t.no_match_needed && !byTx.has(String(t.id)) && !links.has(String(t.id)) && !allocs.has(String(t.id))) {
      exceptions.push(['Movimento senza riscontro necessario', str(t.booked_on), str(t.counterparty), num(t.amount), str(t.kind), str(t.note).slice(0, 100)])
    }
  }

  return {
    counts,
    sheets: [
      { name: 'Movimenti → documenti', columns: [{ title: 'Data', kind: 'date' }, { title: 'Conto' }, { title: 'Importo', kind: 'money' }, { title: 'Controparte' }, { title: 'Causale' }, { title: 'Tipo' }, { title: 'Collegato a' }, { title: 'Documento' }, { title: 'Data doc.', kind: 'date' }, { title: 'Intestatario' }, { title: 'Totale doc.', kind: 'money' }, { title: 'Quota imputata', kind: 'money' }, { title: 'Nota' }], rows: moves },
      { name: 'Fatture → pagamenti', columns: [{ title: 'Direzione' }, { title: 'Tipo' }, { title: 'Numero' }, { title: 'Data', kind: 'date' }, { title: 'Controparte' }, { title: 'Imponibile', kind: 'money' }, { title: 'IVA', kind: 'money' }, { title: 'Ritenuta', kind: 'money' }, { title: 'Totale', kind: 'money' }, { title: 'Stato' }, { title: 'Pagamenti (data e importo)' }, { title: 'Nota' }, { title: 'Canale' }, { title: 'Nome file SdI' }, { title: 'Progressivo invio' }, { title: 'Cod. destinatario' }], rows: invoices },
      { name: 'Eccezioni', columns: [{ title: 'Tipo' }, { title: 'Riferimento' }, { title: 'Controparte' }, { title: 'Importo', kind: 'money' }, { title: 'Motivo' }, { title: 'Dettaglio' }], rows: exceptions },
    ],
  }
}

export const exportNotes = (period?: ExportPeriod | null) => [
  'Raccordi bancari TWO BEE — esportazione per il commercialista',
  period ? `Periodo: ${period.label}. Movimenti: quelli con data contabile nel periodo. Fatture: quelle emesse nel periodo, più quelle con almeno un pagamento nel periodo (la colonna dei pagamenti riporta tutti i pagamenti, anche fuori periodo).` : 'Periodo: tutto l’archivio.',
  'Movimenti → documenti: ogni movimento di banca con le fatture, le buste paga, gli F24 o i compensi a cui è collegato. Una distinta o un bonifico con più documenti ha più righe; la parte senza documento è «Quota non attribuita».',
  'Fatture → pagamenti: ogni fattura con lo stato (raccordata, pagata fuori banca, annullata, da incassare o da pagare) e le date degli incassi o dei pagamenti.',
  'Eccezioni: ciò che ha una spiegazione e non un movimento (pagate fuori banca, annullate, nascoste), con il motivo.',
  'Limiti: l’«Identificativo SdI» numerico assegnato dallo SdI non sta nei file XML: si legge nel portale «Fatture e Corrispettivi». Qui ci sono il nome file SdI, il progressivo di invio e il codice destinatario dove li abbiamo. Le fatture estere non passano dallo SdI. Non c’è il periodo di competenza né il costo del personale a persona.',
  'Importi in euro. Per le ricevute con ritenuta il pagamento è al netto. Il file contiene nomi e importi di persone: condividilo solo con chi deve vederlo.',
]
