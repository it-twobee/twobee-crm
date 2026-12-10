import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSalesAccess, leadDi, vedeTutto } from '@/lib/sales-guard'
import { getObject } from '@/lib/storage/s3'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** §581 — apre una proposta PDF: stessa regola delle azioni (chi non vede il lead non vede il file) */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const contesto = await getSalesAccess()
  if (!contesto) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.json({ error: 'Non trovata' }, { status: 404 })
  const { data: riga } = await createAdminClient().from('sales_proposals').select('deal_id,file_key,file_name').eq('id', params.id).maybeSingle()
  if (!riga) return NextResponse.json({ error: 'Non trovata' }, { status: 404 })
  if (!vedeTutto(contesto.access) && !(await leadDi(contesto.actor)).has(riga.deal_id as string)) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 })
  }
  let obj
  try { obj = await getObject(riga.file_key as string) } catch { return NextResponse.json({ error: 'Archivio non disponibile' }, { status: 502 }) }
  const headers = new Headers({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(riga.file_name as string)}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  if (obj.contentLength) headers.set('Content-Length', String(obj.contentLength))
  return new Response(obj.body, { headers })
}
