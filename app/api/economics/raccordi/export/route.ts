import { NextResponse } from 'next/server'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { readLabRows } from '@/lib/lab-read'
import { romeToday } from '@/lib/lab-bank'
import { buildCommercialistaExport, exportNotes, resolveExportPeriod } from '@/lib/lab-export-commercialista'
import { xlsxBytes } from '@/lib/xlsx-min'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* GET /api/economics/raccordi/export?periodo=anno|t1..t4|personalizzato&anno=2026&da=…&al=… — i raccordi come .xlsx per il commercialista.
   Solo lettura. Contiene nomi e importi di persone: stesso permesso del Lab. */
export async function GET(request: Request) {
  try { await requireEconomicsAdmin(); await requireLabAdmin() } catch { return NextResponse.json({ message: 'Accesso non consentito.' }, { status: 403 }) }
  const today = romeToday()
  const q = new URL(request.url).searchParams
  const period = resolveExportPeriod({ periodo: q.get('periodo'), anno: q.get('anno'), da: q.get('da'), al: q.get('al') }, today)
  if (typeof period === 'string') return NextResponse.json({ message: period }, { status: 400 })
  try {
    const [accounts, transactions, invoices, heads, items, marks, payslipLinks, payslips, allocations, f24Docs] = await Promise.all([
      readLabRows('bank_accounts', 'id,label', today),
      readLabRows('bank_transactions', 'id,account_id,booked_on,amount,source,kind,description,counterparty,note,no_match_needed,hidden_reason', today),
      readLabRows('invoices', 'id,direction,doc_type,number,issued_on,counterparty_name,taxable,vat_amount,withholding,total,sign,paid_on,source_file,sdi_progressive,sdi_recipient,excluded_reason,rectifies_id', today),
      readLabRows('bank_invoice_reconciliations', 'id,status', today),
      readLabRows('bank_invoice_reconciliation_items', 'id,reconciliation_id,tx_id,invoice_id,amount', today),
      readLabRows('invoice_bank_marks', 'invoice_id,source,note', today),
      readLabRows('bank_tx_payslips', 'tx_id,payslip_id,amount', today),
      readLabRows('payslips', 'id,year,month,file_name', today),
      readLabRows('payment_allocations', 'id,tx_id,f24_id,payout_id,amount,note', today),
      readLabRows('f24_documents', 'id,doc_ref,due_date,total', today),
    ])
    const { sheets } = buildCommercialistaExport({ accounts, transactions, invoices, heads, items, marks, payslipLinks, payslips, allocations, f24Docs }, period)
    const bytes = await xlsxBytes(exportNotes(period), sheets)
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="raccordi-twobee-${period ? period.slug : today}.xlsx"`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (error) {
    console.error('Export raccordi', error instanceof Error ? error.message : error)
    return NextResponse.json({ message: 'Fonti non disponibili: nessun file generato. Ricarica e riprova.' }, { status: 503 })
  }
}
