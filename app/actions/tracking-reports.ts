'use server'

import { randomUUID } from 'crypto'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireStaff } from '@/lib/tracking/guards'
import { run } from '@/lib/tracking/action-result'
import { TrackingError } from '@/lib/tracking/errors'
import { deleteObject, isStorageConfigured, putObject, sanitizeFilename } from '@/lib/storage/s3'
import {
  MAX_REPORT_BYTES, REPORT_PROMPT, compareReports, comparisonSummary, comparisonText, detectFileKind,
  extractReportData, monthLabel, parseMonth, previousMonth, resolveMonth,
  type ComparisonOutcome, type ComparisonText, type MetricComparison, type ReportData, type ReportFileKind,
} from '@/lib/tracking/monthly-report'
import type { TrackingMonthlyReport } from '@/lib/types/database'

/*
 * Report mensili caricati a mano. Il file (HTML o PDF, preparato con Claude
 * Code) va su MinIO; la riga tiene il blocco dati letto dall'HTML, da cui si
 * fa il confronto col mese precedente. Lettura del blocco, mese e confronto
 * stanno in `lib/tracking/monthly-report.ts`, condiviso col laboratorio.
 */

const COLUMNS = 'id, client_id, month, kind, filename, size, object_key, data, uploaded_at, uploaded_by'
const MIME: Record<ReportFileKind, string> = { html: 'text/html; charset=utf-8', pdf: 'application/pdf' }

export type MonthSummary = {
  month: string; label: string; kind: ReportFileKind; filename: string; size: number
  uploadedAt: string; hasData: boolean; metrics: number
}
export type ReportsState = { months: MonthSummary[]; prompt: string; maxBytes: number; storageConfigured: boolean }
export type ComparisonRow = MetricComparison & { testo: ComparisonText }
export type MonthView = MonthSummary & {
  data: ReportData | null
  previous: { month: string; label: string; available: boolean; hasData: boolean }
  comparison: ComparisonRow[] | null
  summary: Record<ComparisonOutcome, number> | null
}

/** Prima della migration la tabella non c'è: lo si dice, invece di un errore di Postgres. */
function dbError(error: { code?: string; message: string }): Error {
  if (error.code === '42P01' || error.code === 'PGRST205') {
    return new TrackingError(503, 'Report mensili non ancora attivi: manca la migration sul database')
  }
  return new Error(error.message)
}

function revalidate(clientId: string) {
  revalidatePath(`/clienti/${clientId}`)
  revalidatePath(`/workspace/clienti/${clientId}`)
}

function summaryOf(r: TrackingMonthlyReport): MonthSummary {
  return {
    month: r.month, label: monthLabel(r.month), kind: r.kind, filename: r.filename, size: r.size,
    uploadedAt: r.uploaded_at, hasData: !!r.data, metrics: r.data?.metriche.length ?? 0,
  }
}

async function loadRow(clientId: string, month: string): Promise<TrackingMonthlyReport | null> {
  const { data, error } = await createAdminClient().from('tracking_monthly_reports').select(COLUMNS)
    .eq('client_id', clientId).eq('month', month).maybeSingle()
  if (error) throw dbError(error)
  return (data ?? null) as TrackingMonthlyReport | null
}

/** Un mese con il confronto sul mese di calendario precedente. */
async function monthView(clientId: string, month: string): Promise<MonthView> {
  const prevMonth = previousMonth(month)
  const [row, prev] = await Promise.all([loadRow(clientId, month), loadRow(clientId, prevMonth)])
  if (!row) throw new TrackingError(404, `Nessun report per ${monthLabel(month)}`)
  const rows = row.data ? compareReports(row.data, prev?.data ?? null) : null
  return {
    ...summaryOf(row),
    data: row.data,
    previous: { month: prevMonth, label: monthLabel(prevMonth), available: !!prev, hasData: !!prev?.data },
    comparison: rows?.map(r => ({ ...r, testo: comparisonText(r) })) ?? null,
    summary: rows && prev?.data ? comparisonSummary(rows) : null,
  }
}

export async function getMonthlyReports(clientId: string) {
  return run(async (): Promise<ReportsState> => {
    await requireStaff()
    const { data, error } = await createAdminClient().from('tracking_monthly_reports').select(COLUMNS)
      .eq('client_id', clientId).order('month', { ascending: false })
    if (error) throw dbError(error)
    return {
      months: ((data ?? []) as TrackingMonthlyReport[]).map(summaryOf),
      prompt: REPORT_PROMPT, maxBytes: MAX_REPORT_BYTES, storageConfigured: isStorageConfigured(),
    }
  })
}

export async function getMonthlyReport(clientId: string, month: string) {
  return run(async (): Promise<MonthView> => {
    await requireStaff()
    return monthView(clientId, parseMonth(month))
  })
}

/**
 * Caricamento: `file`, `mese` (vuoto se lo dice il blocco dati) e `sostituisci`.
 * Un mese già presente si sostituisce solo con `sostituisci=1`, così un
 * caricamento distratto non cancella il report giusto: senza, risponde 409.
 */
export async function uploadMonthlyReport(clientId: string, form: FormData) {
  return run(async (): Promise<MonthView & { replaced: boolean }> => {
    const { uid } = await requireStaff()
    if (!isStorageConfigured()) throw new TrackingError(503, 'Archivio file non configurato sul server: il report non si può salvare')
    const file = form.get('file')
    if (!(file instanceof File)) throw new TrackingError(400, 'Nessun file ricevuto')
    const bytes = new Uint8Array(await file.arrayBuffer())

    const kind = detectFileKind(bytes)
    const data = kind === 'html' ? extractReportData(new TextDecoder().decode(bytes)) : null
    const month = resolveMonth(form.get('mese'), data)
    const existing = await loadRow(clientId, month)
    if (existing && form.get('sostituisci') !== '1') {
      throw new TrackingError(409, `Esiste già il report di ${monthLabel(month)} (${existing.filename}): vuoi sostituirlo?`)
    }

    const filename = sanitizeFilename(file.name || 'report')
    const objectKey = `tracking-report/${clientId}/${month}/${randomUUID()}-${filename}`
    await putObject(objectKey, bytes, MIME[kind])

    const { error } = await createAdminClient().from('tracking_monthly_reports').upsert({
      client_id: clientId, month, kind, filename, size: bytes.length, object_key: objectKey, data,
      uploaded_at: new Date().toISOString(), uploaded_by: uid,
    }, { onConflict: 'client_id,month' })
    if (error) {
      await deleteObject(objectKey).catch(() => undefined)
      throw dbError(error)
    }
    // il file vecchio si toglie solo a riga aggiornata: prima, un errore a DB
    // lascerebbe la riga a puntare su un oggetto già cancellato
    if (existing) await deleteObject(existing.object_key).catch(e => console.error('[tracking] report sostituito, oggetto vecchio non rimosso:', e))

    revalidate(clientId)
    return { ...(await monthView(clientId, month)), replaced: !!existing }
  })
}

export async function deleteMonthlyReport(clientId: string, month: string) {
  return run(async (): Promise<void> => {
    await requireStaff()
    const m = parseMonth(month)
    const row = await loadRow(clientId, m)
    if (!row) throw new TrackingError(404, `Nessun report per ${monthLabel(m)}`)
    const { error } = await createAdminClient().from('tracking_monthly_reports').delete().eq('id', row.id)
    if (error) throw dbError(error)
    await deleteObject(row.object_key).catch(e => console.error('[tracking] report eliminato, oggetto non rimosso:', e))
    revalidate(clientId)
  })
}
