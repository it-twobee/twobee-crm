import { NextResponse } from 'next/server'
import { requireCliente } from '@/lib/social-ped-server'
import { createAdminClient } from '@/lib/supabase/admin'
import { serveStoredFile } from '@/lib/portal/serve'
import { isStorageUuid } from '@/lib/storage/access'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* §508 — GET /api/social/ped/:versione — il PDF di una versione. Nessun URL
   firmato: passa sempre di qui, quindi una riassegnazione revoca subito. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const no = (error: string, status: number) => NextResponse.json({ error }, { status })
  if (!isStorageUuid(params.id)) return no('File non trovato', 404)
  const db = createAdminClient()
  const { data: v, error } = await db.from('social_ped_versions')
    .select('kind, storage_key, file_name, size, ped:social_peds!inner(client_id)').eq('id', params.id).maybeSingle()
  if (error) return no('File non disponibile', 503)
  const riga = v as unknown as { kind: string; storage_key: string | null; file_name: string | null; size: number | null; ped: { client_id: string } } | null
  if (!riga || riga.kind !== 'pdf' || !riga.storage_key) return no('File non trovato', 404)
  // fuori perimetro si risponde come se non ci fosse
  try { await requireCliente(riga.ped.client_id) } catch { return no('File non trovato', 404) }
  const risposta = await serveStoredFile(riga.storage_key, { name: riga.file_name ?? 'PED.pdf', mime: 'application/pdf', size: Number(riga.size) }, req.headers.get('range'))
  if (new URL(req.url).searchParams.has('scarica') && risposta.ok) {
    risposta.headers.set('Content-Disposition', `attachment; filename="${encodeURIComponent(riga.file_name ?? 'PED.pdf')}"`)
  }
  return risposta
}
