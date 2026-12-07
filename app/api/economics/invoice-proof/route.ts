import { NextResponse } from 'next/server'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { leggiProveFattura } from '@/lib/prove-documento-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v)

/* §540 — GET /api/economics/invoice-proof?id=… — cosa dicono l'XML e il PDF della fattura sul pagamento. Solo lettura. */
export async function GET(request: Request) {
  try { await requireEconomicsAdmin(); await requireLabAdmin() } catch { return NextResponse.json({ message: 'Accesso non consentito.' }, { status: 403 }) }
  const id = new URL(request.url).searchParams.get('id')
  if (!uuid(id)) return NextResponse.json({ message: 'Fattura non valida.' }, { status: 400 })
  const esito = await leggiProveFattura(id)
  return NextResponse.json(esito, { headers: { 'Cache-Control': 'private, no-store' } })
}
