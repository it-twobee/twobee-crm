import { ZipFile } from 'yazl'
import { requireLabAdmin } from '@/lib/lab-guard'
import { romeToday } from '@/lib/lab-bank'
import { loadLabResources } from '@/lib/lab-resources-load'
import { createAdminClient } from '@/lib/supabase/admin'
import { getObject } from '@/lib/storage/s3'
import { privateResourceKey } from '@/lib/lab-resources'
import { externalInvoiceDocs, f24Docs, indexSheet, parseArchiveFilter, payslipDocs, sortDocs, zipName, type DocRef } from '@/lib/lab-resources-archive'
import { labTable } from '@/lib/lab-resources-tables'
import { xlsxBytes } from '@/lib/xlsx-min'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* §563 — GET /api/economics/risorse/archivio
   `formato=zip`  → i documenti della selezione (stessi filtri della pagina) con l'indice in xlsx;
   `formato=xlsx` → la tabella che si sta guardando (`tabella=`) o l'elenco dei documenti (`ambito=`).
   Stesso permesso del Lab, nessuna scrittura; un file che non c'è resta nell'indice con il motivo. */
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const MAX_FILES = 150, MAX_BYTES = 120 * 1024 * 1024
const json = (message: string, status: number) => Response.json({ message }, { status, headers })
const safeKey = (k: unknown): k is string => typeof k === 'string' && k.length > 0 && !k.startsWith('/') && !/(?:^|\/)\.\.?(?:\/|$)/.test(k) && !/[\\\x00-\x1f]/.test(k)

export async function GET(request: Request) {
  try { await requireLabAdmin() } catch { return json('Permesso negato', 403) }
  const q = new URL(request.url).searchParams, today = romeToday()
  const filter = parseArchiveFilter(q)
  const data = await loadLabResources(today)
  if (!data.ok) return json(data.message, 503)
  const input = { people: data.people, slips: data.slips, hrInvoices: data.collab, pdfs: data.pdfs, originals: data.originals, f24: data.f24, f24Lines: data.f24Lines, invoices: data.invoices, paidByInvoice: data.paidByInvoice }

  if (q.get('formato') === 'xlsx' && q.get('tabella')) {
    const sheet = labTable(q.get('tabella')!, { ...input, hrF24: data.hrF24, params: data.params, allocations: data.allocations, txs: data.txs, today, year: q.get('anno') ?? today.slice(0, 4) }, filter)
    if (!sheet) return json('Tabella non valida', 400)
    const bytes = await xlsxBytes([`Tabella: ${sheet.name}. Letta il ${today} dal Laboratorio, dai registri e dai documenti collegati. Cella vuota = fonte mancante, non zero.`], [sheet])
    return new Response(new Uint8Array(bytes), { headers: { ...headers, 'Content-Type': XLSX, 'Content-Disposition': `attachment; filename="risorse-${q.get('tabella')!.replace(/[^\w-]/g, '')}-${today}.xlsx"` } })
  }

  const ambito = ['cedolini', 'f24', 'fatture', 'iva', 'tutto'].includes(q.get('ambito') ?? '') ? q.get('ambito')! : 'tutto'
  const docs: DocRef[] = sortDocs([
    ...(ambito === 'cedolini' || ambito === 'tutto' ? payslipDocs(input, filter) : []),
    ...(ambito === 'f24' || ambito === 'tutto' ? f24Docs(input, filter) : []),
    ...(ambito === 'iva' ? f24Docs(input, filter, { iva: true }) : []),
    ...(ambito === 'fatture' || ambito === 'tutto' ? externalInvoiceDocs(input, filter) : []),
  ], filter)
  if (!docs.length) return json('Nessun documento per questa selezione.', 404)

  if (q.get('formato') === 'xlsx') {
    const bytes = await xlsxBytes([`Elenco dei documenti della selezione, letto il ${today}.`], [indexSheet(docs, new Set(docs.filter(d => d.has)))])
    return new Response(new Uint8Array(bytes), { headers: { ...headers, 'Content-Type': XLSX, 'Content-Disposition': `attachment; filename="risorse-documenti-${today}.xlsx"` } })
  }

  const sb = createAdminClient(), withFile = docs.filter(d => d.has && d.id && d.table)
  if (withFile.length > MAX_FILES) return json(`La selezione ha ${withFile.length} file: restringila (al massimo ${MAX_FILES} per volta).`, 413)
  const zip = new ZipFile(), included = new Set<DocRef>(), failed = new Map<DocRef, string>()
  let total = 0, n = 0
  for (const doc of withFile) {
    const col = doc.table === 'economics_documents' ? 'storage_key' : doc.table === 'payslips' ? 'file_path' : 'pdf_path'
    const { data: row } = await sb.from(doc.table!).select(col).eq('id', doc.id!).maybeSingle()
    const key = (row as unknown as Record<string, unknown> | null)?.[col]
    const ok = doc.table === 'economics_documents' ? privateResourceKey('economico', key) : doc.table === 'payslips' ? privateResourceKey('cedolino', key) : safeKey(key)
    if (!ok) { failed.set(doc, 'percorso del file non valido'); continue }
    try {
      const body = Buffer.from(await new Response((await getObject(key as string)).body).arrayBuffer())
      total += body.length
      if (total > MAX_BYTES) return json('La selezione supera 120 MB: restringila.', 413)
      zip.addBuffer(body, zipName(doc, ++n)); included.add(doc)
    } catch { failed.set(doc, 'file non raggiungibile nell’archivio') }
  }
  if (!included.size) return json('Nessun file disponibile nell’archivio per questa selezione: i documenti sono registrati ma i file non sono stati caricati.', 404)
  const annotated = docs.map(d => failed.has(d) ? { ...d, note: [d.note, failed.get(d)].filter(Boolean).join(' · ') } : d)
  const inZip = new Set(annotated.filter((_, i) => included.has(docs[i])))
  zip.addBuffer(Buffer.from(await xlsxBytes([`Indice dei documenti della selezione, letto il ${today}. «Nel file zip: no» = documento registrato ma file mancante.`], [indexSheet(annotated, inZip)])), 'indice.xlsx')
  zip.end()
  const out = Buffer.from(await new Response(zip.outputStream as unknown as ReadableStream).arrayBuffer())
  return new Response(new Uint8Array(out), { headers: { ...headers, 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="risorse-${ambito}-${today}.zip"` } })
}
