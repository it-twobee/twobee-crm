import { resourceGroup, type ResourceRow } from '@/lib/lab-resources'
import { externalRows, internalRows, num, r2 } from '@/lib/lab-resources-analytics'
import type { LabInvoice } from '@/lib/lab-invoices'
import type { ExportSheet } from '@/lib/lab-export-commercialista'

/* §563 — i documenti di riferimento di Risorse & tasse, scelti con gli stessi filtri della pagina: lo stesso elenco
   che si vede è quello che si scarica (uno per uno o tutto insieme in uno zip con l'indice). Pura: dice **quali**
   documenti sono, la route li legge dall'archivio. Quello che non ha un file resta nell'indice, con il motivo. */
export type DocRef = { group: 'cedolino' | 'f24' | 'fattura'; table: 'economics_documents' | 'payslips' | 'invoices' | null; id: string | null
  person: string; period: string; filename: string; amount: number | null; has: boolean; note: string }
export type ArchiveFilter = { group: '' | 'dipendenti' | 'professionisti'; q: string; month: string | null; year: string | null
  sort: 'periodo' | 'persona' | 'importo'; desc: boolean; state: '' | 'pagato' | 'da_pagare' }
export type ArchiveInput = { people: ResourceRow[]; slips: ResourceRow[]; hrInvoices: ResourceRow[]; pdfs: ResourceRow[]; originals: ResourceRow[]
  f24: ResourceRow[]; f24Lines: ResourceRow[]; invoices: LabInvoice[]; paidByInvoice: Map<string, number> }

const ym = (v: unknown) => String(v ?? '').slice(0, 7)
const low = (s: unknown) => String(s ?? '').toLocaleLowerCase('it')
const inRange = (period: string, f: ArchiveFilter) => (!f.month || period.slice(0, 7) === f.month.slice(0, 7)) && (!f.year || period.startsWith(f.year))

export function parseArchiveFilter(q: URLSearchParams): ArchiveFilter {
  const month = /^\d{4}-\d{2}-01$/.test(q.get('m') ?? '') && q.get('mesi') !== 'tutti' ? q.get('m')! : null
  const year = /^\d{4}$/.test(q.get('anno') ?? '') ? q.get('anno')! : null
  const sort = (['periodo', 'persona', 'importo'] as const).find(s => s === q.get('ordina')) ?? 'periodo'
  return { group: q.get('tipo') === 'dipendenti' || q.get('tipo') === 'professionisti' ? q.get('tipo') as ArchiveFilter['group'] : '',
    q: (q.get('q') ?? '').trim().slice(0, 200), month, year: month ? null : year, sort, desc: q.get('ordine') === 'desc',
    state: q.get('stato') === 'pagato' || q.get('stato') === 'da_pagare' ? q.get('stato') as ArchiveFilter['state'] : '' }
}

export function payslipDocs(d: ArchiveInput, f: ArchiveFilter): DocRef[] {
  if (f.group === 'professionisti') return []
  const people = new Map(d.people.filter(p => resourceGroup(p.contract_kind) === 'dipendenti').map(p => [String(p.id), p]))
  return internalRows(d.people, d.slips).filter(r => (!f.q || low(r.person).includes(low(f.q))) && inRange(r.month, f) && (!f.state || (f.state === 'pagato') === (r.status === 'pagato'))).map(r => {
    const orig = d.originals.find(o => o.kind === 'cedolino' && o.person_id === r.personId && ym(o.period) === r.month && o.has_file)
    const prof = people.get(r.personId)?.profile_id
    const pdf = orig ? null : d.pdfs.find(p => p.profile_id && p.profile_id === prof && `${p.year}-${String(p.month).padStart(2, '0')}` === r.month && p.has_file)
    const base = { group: 'cedolino' as const, person: r.person, period: r.month, amount: r.net }
    if (orig) return { ...base, table: 'economics_documents' as const, id: String(orig.id), filename: String(orig.filename ?? 'cedolino.pdf'), has: true, note: '' }
    if (pdf) return { ...base, table: 'payslips' as const, id: String(pdf.id), filename: String(pdf.file_name ?? 'cedolino.pdf'), has: true, note: '' }
    return { ...base, table: null, id: null, filename: '', has: false, note: 'Documento originale da caricare' }
  })
}

export function f24Docs(d: ArchiveInput, f: ArchiveFilter, opts: { iva?: boolean } = {}): DocRef[] {
  if (f.group && f.group !== 'dipendenti') return []
  return d.f24.filter(head => !opts.iva || d.f24Lines.some(l => l.doc_id === head.id && String(l.kind) === 'iva')).map(head => {
    const lines = d.f24Lines.filter(l => l.doc_id === head.id), periods = lines.map(l => ym(l.period)).filter(Boolean).sort()
    const period = periods[0] ?? ym(head.due_date)
    const orig = d.originals.find(o => o.kind === 'f24' && o.f24_id === head.id && o.has_file)
    const paid = !!head.paid_on
    return { group: 'f24' as const, table: orig ? 'economics_documents' as const : null, id: orig ? String(orig.id) : null, person: lines.some(l => String(l.kind) === 'iva') ? 'F24 paghe + IVA' : 'F24 paghe',
      period, filename: orig ? String(orig.filename ?? 'f24.pdf') : '', amount: num(head.total), has: !!orig,
      note: `${paid ? 'Pagato il ' + String(head.paid_on) : 'Da pagare'} · scadenza ${String(head.due_date ?? 'n/d')}${orig ? '' : ' · documento originale da caricare'}`, _due: String(head.due_date ?? ''), _paid: paid } as DocRef & { _due: string; _paid: boolean }
  }).filter(x => inRange(x.period, f) && (!f.state || (f.state === 'pagato') === (x as unknown as { _paid: boolean })._paid) && (!f.q || low(`${x.person} ${x.note} ${x.period}`).includes(low(f.q))))
}

export function externalInvoiceDocs(d: ArchiveInput, f: ArchiveFilter): DocRef[] {
  if (f.group === 'dipendenti') return []
  const byId = new Map(d.invoices.map(i => [i.id, i]))
  return externalRows(d.people, d.invoices, d.hrInvoices, d.paidByInvoice).filter(e => (!f.q || low(`${e.person} ${e.number}`).includes(low(f.q))) && inRange(e.month, f)
    && (!f.state || (f.state === 'pagato') === (e.status === 'pagata'))).map(e => {
    const inv = byId.get(e.invoiceId)!
    const xml = inv.sourceFile ? d.originals.find(o => o.kind === 'fattura' && o.filename === inv.sourceFile && o.has_file) : undefined
    const base = { group: 'fattura' as const, person: e.person, period: e.month, amount: e.toPay }
    if (inv.pdfPath) return { ...base, table: 'invoices' as const, id: e.invoiceId, filename: `${e.number}.pdf`, has: true, note: e.status === 'pagata' ? 'Pagata' : 'Da pagare' }
    if (xml) return { ...base, table: 'economics_documents' as const, id: String(xml.id), filename: String(xml.filename), has: true, note: `${e.status === 'pagata' ? 'Pagata' : 'Da pagare'} · XML dello SdI` }
    return { ...base, table: null, id: null, filename: '', has: false, note: 'File della fattura da caricare' }
  })
}

export function sortDocs<T extends DocRef>(docs: T[], f: Pick<ArchiveFilter, 'sort' | 'desc'>): T[] {
  const by = { periodo: (a: T, b: T) => a.period.localeCompare(b.period) || a.person.localeCompare(b.person, 'it'), persona: (a: T, b: T) => a.person.localeCompare(b.person, 'it') || a.period.localeCompare(b.period),
    importo: (a: T, b: T) => (a.amount ?? -Infinity) - (b.amount ?? -Infinity) || a.period.localeCompare(b.period) }[f.sort]
  return [...docs].sort((a, b) => (f.desc ? -1 : 1) * by(a, b))
}

export const GROUP_LABEL = { cedolino: 'Cedolini', f24: 'F24', fattura: 'Fatture dei professionisti' } as const
export const zipName = (doc: DocRef, n: number) => `${doc.group}/${doc.period.slice(0, 7)}_${doc.person.replace(/[^\w]+/g, '_')}_${String(n).padStart(2, '0')}_${(doc.filename || 'documento').replace(/[^\w.\-]+/g, '_').slice(-80)}`

export function indexSheet(docs: DocRef[], included: Set<DocRef>): ExportSheet {
  return { name: 'Indice', columns: [{ title: 'Tipo' }, { title: 'Persona / modello' }, { title: 'Periodo' }, { title: 'Importo', kind: 'money' }, { title: 'Nel file zip' }, { title: 'Nome file' }, { title: 'Note' }],
    rows: docs.map(x => [GROUP_LABEL[x.group], x.person, x.period.slice(0, 7), x.amount == null ? null : r2(x.amount), included.has(x) ? 'sì' : 'no', x.filename || '—', x.note]) }
}
