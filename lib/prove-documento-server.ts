import 'server-only'
import { requireLabAdmin } from '@/lib/lab-guard'
import { createAdminClient } from '@/lib/supabase/admin'
import { getObject, isStorageConfigured } from '@/lib/storage/s3'
import { readAll } from '@/lib/storage/thumb'
import { parseFattura } from '@/lib/fattura-xml'
import { leggiProveTesto, leggiProveXml, unisciProve, type ProveDocumento } from '@/lib/prove-documento'

const MAX_PDF = 25 * 1024 * 1024
export type EsitoProve = { ok: true; prove: ProveDocumento; fonti: string[] } | { ok: false; motivo: string }

/** §540 — legge i documenti che stanno dietro una fattura (XML di SDI, PDF) e ne ricava le prove di pagamento. Solo lettura: non scrive niente. */
export async function leggiProveFattura(invoiceId: string): Promise<EsitoProve> {
  await requireLabAdmin()
  const { data, error } = await createAdminClient().from('invoices').select('id, pdf_path, raw_xml, notes').eq('id', invoiceId).maybeSingle()
  if (error) return { ok: false, motivo: 'Archivio fatture non disponibile.' }
  if (!data) return { ok: false, motivo: 'Fattura non trovata.' }
  const prove: ProveDocumento[] = [], fonti: string[] = []
  if (typeof data.raw_xml === 'string' && data.raw_xml) {
    try {
      const parsed = parseFattura(data.raw_xml, '')[0]
      if (parsed) { prove.push(leggiProveXml(parsed)); fonti.push('XML di SDI') }
    } catch { /* l'XML non si legge: si prova col PDF */ }
  }
  if (typeof data.pdf_path === 'string' && data.pdf_path) {
    if (!isStorageConfigured()) return { ok: false, motivo: 'Archivio dei file non configurato.' }
    try {
      const file = await getObject(data.pdf_path)
      if ((file.totalLength ?? file.contentLength ?? 0) > MAX_PDF) return { ok: false, motivo: 'Il PDF supera 25 MB.' }
      const bytes = await readAll(file.body as ReadableStream<Uint8Array>)
      const { PDFParse } = await import('pdf-parse')
      const parser = new PDFParse({ data: new Uint8Array(bytes) })
      try { const text = (await parser.getText()).text; if (text.trim().length > 20) { prove.push(leggiProveTesto(text)); fonti.push('PDF') } else fonti.push('PDF senza testo leggibile (scansione)') }
      finally { await parser.destroy() }
    } catch { return { ok: false, motivo: 'Il PDF non si è potuto leggere.' } }
  }
  if (typeof data.notes === 'string' && data.notes) { prove.push(leggiProveTesto(data.notes)); fonti.push('Note della fattura') }
  if (!prove.length) return { ok: false, motivo: 'Nessun documento collegato a questa fattura: carica l’originale nel registro fatture.' }
  return { ok: true, prove: unisciProve(prove), fonti }
}
