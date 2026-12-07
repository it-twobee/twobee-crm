import 'server-only'
import { requireLabAdmin } from '@/lib/lab-guard'
import { createAdminClient } from '@/lib/supabase/admin'
import type { InvoiceBankMark } from '@/lib/lab-invoice-bank'

/** §538 — gli stati scelti a mano. Se la tabella non c'è ancora la lista è vuota: il Laboratorio resta quello di prima. */
export async function loadInvoiceMarks(): Promise<InvoiceBankMark[]> {
  await requireLabAdmin()
  const { data, error } = await createAdminClient().from('invoice_bank_marks').select('invoice_id, status, source, note, marked_at').limit(20000)
  if (error || !data) return []
  return data.filter(r => r.status === 'pagata_esterna' || r.status === 'in_attesa') as InvoiceBankMark[]
}
