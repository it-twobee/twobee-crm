import { NextResponse } from 'next/server'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { readLabRows } from '@/lib/lab-read'
import { romeToday } from '@/lib/lab-bank'
import { EXPORT_NOTES, buildCommercialistaExport } from '@/lib/lab-export-commercialista'
import { xlsxBytes } from '@/lib/xlsx-min'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* GET /api/lab/raccordi/export — i raccordi come .xlsx per il commercialista.
   Solo lettura. Contiene nomi e importi di persone: stesso permesso del Lab. */
export async function GET() {
  try { await requireEconomicsAdmin(); await requireLabAdmin() } catch { return NextResponse.json({ message: 'Accesso non consentito.' }, { status: 403 }) }
  const today = romeToday()
  try {
    const [accounts, transactions, invoices, heads, items, marks, payslipLinks, payslips, allocations, f24Docs] = await Promise.all([
      readLabRows('bank_accounts', 'id,label', today),
      readLabRows('bank_transactions', 'id,account_id,booked_on,amount,source,kind,description,counterparty,note,no_match_needed,hidden_reason', today),
      readLabRows('invoices', 'id,direction,doc_type,number,issued_on,counterparty_name,taxable,vat_amount,withholding,total,sign,paid_on,source_file,sdi_progressive,sdi_recipient,excluded_reason,rectifies_id', today),
      readLabRows('bank_invoice_reconciliations', 'id,status', today),
      readLabRows('bank_invoice_reconciliation_items', 'reconciliation_id,tx_id,invoice_id,amount', today),
      readLabRows('invoice_bank_marks', 'invoice_id,source,note', today),
      readLabRows('bank_tx_payslips', 'tx_id,payslip_id,amount', today),
      readLabRows('payslips', 'id,year,month,file_name', today),
      readLabRows('payment_allocations', 'id,tx_id,f24_id,payout_id,amount,note', today),
      readLabRows('f24_documents', 'id,doc_ref,due_date,total', today),
    ])
    const { sheets } = buildCommercialistaExport({ accounts, transactions, invoices, heads, items, marks, payslipLinks, payslips, allocations, f24Docs })
    const bytes = await xlsxBytes(EXPORT_NOTES, sheets)
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="raccordi-twobee-${today}.xlsx"`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch { return NextResponse.json({ message: 'Fonti non disponibili: nessun file generato. Ricarica e riprova.' }, { status: 503 }) }
}
